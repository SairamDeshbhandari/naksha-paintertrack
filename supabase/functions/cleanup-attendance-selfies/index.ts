import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin":
    Deno.env.get("APP_ORIGIN") ?? "https://YOUR-NETLIFY-SITE.netlify.app",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "attendance-selfies";
const SELFIE_RETENTION_DAYS = 14;
const PAGE_SIZE = 100;
const DELETE_BATCH_SIZE = 100;

type StorageEntry = {
  name: string;
  id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isFolder(entry: StorageEntry) {
  return entry.id == null && entry.metadata == null;
}

function isOlderThanCutoff(entry: StorageEntry, cutoff: number) {
  // If Storage has no timestamp for an object, preserve it rather than risk
  // deleting a current selfie.
  const timestamp = entry.created_at ?? entry.updated_at ?? null;
  if (!timestamp) return false;

  const time = new Date(timestamp).getTime();
  return Number.isFinite(time) && time < cutoff;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const expectedSecret = Deno.env.get("RETENTION_CRON_SECRET");
  const suppliedSecret = req.headers.get("x-cron-secret");

  if (!expectedSecret || !suppliedSecret || suppliedSecret !== expectedSecret) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Server configuration is incomplete" }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const cutoff =
    Date.now() - SELFIE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

  let foldersScanned = 0;
  let filesScanned = 0;
  let selfiesDeleted = 0;
  const deletionErrors: string[] = [];

  try {
    // IMPORTANT: Finish every listing pass before deleting anything.
    // This keeps offset pagination stable while the bucket is being scanned.
    const folders: string[] = [];
    const stalePaths: string[] = [];

    // Scan the bucket root, including every page.
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data: rootItems, error: rootError } = await admin.storage
        .from(BUCKET)
        .list("", {
          limit: PAGE_SIZE,
          offset,
          sortBy: { column: "name", order: "asc" },
        });

      if (rootError) throw rootError;
      if (!rootItems?.length) break;

      for (const rawItem of rootItems) {
        const item = rawItem as StorageEntry;

        if (isFolder(item)) {
          folders.push(item.name);
          foldersScanned += 1;
          continue;
        }

        filesScanned += 1;
        if (isOlderThanCutoff(item, cutoff)) {
          stalePaths.push(item.name);
        }
      }

      if (rootItems.length < PAGE_SIZE) break;
    }

    // Scan each worker folder fully. Current upload paths are:
    // <worker-uuid>/<timestamp>-in.webp or <timestamp>-out.webp
    for (const folderName of folders) {
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data: entries, error: listError } = await admin.storage
          .from(BUCKET)
          .list(folderName, {
            limit: PAGE_SIZE,
            offset,
            sortBy: { column: "name", order: "asc" },
          });

        if (listError) throw listError;
        if (!entries?.length) break;

        for (const rawEntry of entries) {
          const entry = rawEntry as StorageEntry;

          // Nested folders are not part of the PainterTrack upload layout.
          if (isFolder(entry)) continue;

          filesScanned += 1;
          if (isOlderThanCutoff(entry, cutoff)) {
            stalePaths.push(`${folderName}/${entry.name}`);
          }
        }

        if (entries.length < PAGE_SIZE) break;
      }
    }

    // Only start deleting after the complete bucket scan has finished.
    for (let i = 0; i < stalePaths.length; i += DELETE_BATCH_SIZE) {
      const batch = stalePaths.slice(i, i + DELETE_BATCH_SIZE);
      const { error } = await admin.storage.from(BUCKET).remove(batch);

      if (error) {
        deletionErrors.push(`Storage batch ${Math.floor(i / DELETE_BATCH_SIZE) + 1}: ${error.message}`);
      } else {
        selfiesDeleted += batch.length;
      }
    }

    // Run database retention after the Storage scan and deletion pass.
    // The RPC is restricted to service_role in the database.
    const { data: retentionResult, error: retentionError } = await admin.rpc(
      "paintertrack_purge_expired_records",
    );

    if (retentionError) throw retentionError;

    return json(
      {
        success: deletionErrors.length === 0,
        selfie_retention_days: SELFIE_RETENTION_DAYS,
        folders_scanned: foldersScanned,
        files_scanned: filesScanned,
        stale_selfies_found: stalePaths.length,
        selfies_deleted: selfiesDeleted,
        database_retention: retentionResult,
        deletion_errors: deletionErrors,
      },
      deletionErrors.length ? 207 : 200,
    );
  } catch (error) {
    return json(
      {
        success: false,
        folders_scanned: foldersScanned,
        files_scanned: filesScanned,
        selfies_deleted: selfiesDeleted,
        error: error instanceof Error ? error.message : String(error),
        deletion_errors: deletionErrors,
      },
      500,
    );
  }
});
