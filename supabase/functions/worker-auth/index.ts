// Naksha Paintings — PainterTrack worker authentication
// Actions:
//   { action: "provision", worker_code: "NP001", pin: "123456" } (admin JWT required)
//   { action: "login", worker_code: "NP001", pin: "123456" } (public endpoint, rate limited)
//
// IMPORTANT: This function never returns the service-role key and never stores a PIN
// in the application database. Supabase Auth stores the password hash.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function getClientIp(req: Request): string {
  // Supabase's edge proxy supplies x-forwarded-for. Do not trust this value
  // for identity; it is only an additional abuse-throttling signal.
  const forwarded = req.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function validWorkerCode(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

function validPin(value: unknown): string {
  return String(value ?? "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  try {
    const supabaseUrl = requiredEnv("SUPABASE_URL");
    const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    if (!anonKey) throw new Error("Missing SUPABASE_ANON_KEY Edge Function secret.");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json();
    const action = String(body?.action ?? "");
    const workerCode = validWorkerCode(body?.worker_code);
    const pin = validPin(body?.pin);

    if (!workerCode || workerCode.length > 32 || !/^[A-Z0-9_-]+$/.test(workerCode)) {
      return reply({ error: "Enter a valid Worker ID." }, 400);
    }
    if (!/^\d{6}$/.test(pin)) {
      return reply({ error: "Enter a 6-digit PIN." }, 400);
    }

    if (action === "provision") {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer ")) {
        return reply({ error: "Administrator sign-in required." }, 401);
      }

      const callerToken = authHeader.slice(7);
      const { data: callerUser, error: callerUserError } = await admin.auth.getUser(callerToken);
      if (callerUserError || !callerUser.user) {
        return reply({ error: "Administrator session is invalid or expired." }, 401);
      }

      // is_admin() uses auth.uid(); call it with the caller's JWT, not service role.
      const caller = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${callerToken}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: isAdmin, error: adminCheckError } = await caller.rpc("is_admin");
      if (adminCheckError || isAdmin !== true) {
        return reply({ error: "Only an active administrator can create worker logins." }, 403);
      }

      const { data: worker, error: workerError } = await admin
        .from("workers")
        .select("id,worker_code,full_name,profile_id,is_active")
        .eq("worker_code", workerCode)
        .maybeSingle();

      if (workerError) throw workerError;
      if (!worker || !worker.is_active) return reply({ error: "Active worker not found." }, 404);
      if (worker.profile_id) {
        return reply({ error: "This worker already has a login. Use a secure PIN-reset workflow." }, 409);
      }

      // Internal alias only; the worker does not need an email inbox.
      const internalEmail = `worker.${workerCode.toLowerCase()}@login.naksha.internal`;
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: internalEmail,
        password: pin,
        email_confirm: true,
        user_metadata: { worker_code: workerCode, account_type: "worker" },
      });
      if (createError || !created.user) {
        if (createError?.message?.toLowerCase().includes("already")) {
          return reply({ error: "A login account for this Worker ID may already exist. Ask the administrator to review it." }, 409);
        }
        throw createError ?? new Error("Could not create worker login.");
      }

      const { error: profileError } = await admin.from("profiles").insert({
        id: created.user.id,
        full_name: worker.full_name,
        email: internalEmail,
        role: "worker",
        is_active: true,
      });

      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw profileError;
      }

      const { error: linkError } = await admin
        .from("workers")
        .update({ profile_id: created.user.id })
        .eq("id", worker.id);

      if (linkError) {
        await admin.from("profiles").delete().eq("id", created.user.id);
        await admin.auth.admin.deleteUser(created.user.id);
        throw linkError;
      }

      const { error: auditError } = await admin.from("audit_logs").insert({
        performed_by: callerUser.user.id,
        action: "worker_login_provisioned",
        entity_type: "worker",
        entity_id: worker.id,
        details: { worker_code: workerCode },
      });
      if (auditError) console.error("Could not write worker provisioning audit log:", auditError);

      return reply({
        success: true,
        worker_code: workerCode,
        message: "Worker login created. Share the PIN privately with the worker.",
      });
    }

    if (action === "reset_pin") {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer ")) return reply({ error: "Administrator sign-in required." }, 401);
      const callerToken = authHeader.slice(7);
      const { data: callerUser, error: callerUserError } = await admin.auth.getUser(callerToken);
      if (callerUserError || !callerUser.user) return reply({ error: "Administrator session is invalid or expired." }, 401);
      const caller = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${callerToken}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: isAdmin, error: adminCheckError } = await caller.rpc("is_admin");
      if (adminCheckError || isAdmin !== true) return reply({ error: "Only an active administrator can reset worker PINs." }, 403);

      const { data: worker, error: workerError } = await admin.from("workers")
        .select("id,worker_code,full_name,profile_id,is_active")
        .eq("worker_code", workerCode).maybeSingle();
      if (workerError) throw workerError;
      if (!worker || !worker.is_active || !worker.profile_id) return reply({ error: "Active worker login not found." }, 404);

      const { data: updatedUser, error: updateError } = await admin.auth.admin.updateUserById(worker.profile_id, { password: pin });
      if (updateError || !updatedUser.user) throw updateError ?? new Error("Could not reset worker PIN.");

      const { error: auditError } = await admin.from("audit_logs").insert({
        performed_by: callerUser.user.id,
        action: "worker_pin_reset",
        entity_type: "worker",
        entity_id: worker.id,
        details: { worker_code: workerCode },
      });
      if (auditError) console.error("Could not write worker PIN reset audit log:", auditError);
      return reply({ success: true, worker_code: workerCode, message: "Worker PIN reset successfully. Share the new PIN privately with the worker." });
    }

    if (action === "login") {
      const ip = getClientIp(req);
      const workerScope = await sha256(`worker:${workerCode}:${ip}`);
      const ipScope = await sha256(`ip:${ip}`);

      // Two independent buckets: five tries per worker+IP and twenty per IP
      // within the migration's 15-minute window.
      const [workerCheck, ipCheck] = await Promise.all([
        admin.rpc("worker_login_rate_limit", { p_scope_key: workerScope, p_action: "check", p_max_attempts: 5 }),
        admin.rpc("worker_login_rate_limit", { p_scope_key: ipScope, p_action: "check", p_max_attempts: 20 }),
      ]);

      if (workerCheck.error) throw workerCheck.error;
      if (ipCheck.error) throw ipCheck.error;

      const workerAllowed = workerCheck.data?.allowed === true;
      const ipAllowed = ipCheck.data?.allowed === true;
      if (!workerAllowed || !ipAllowed) {
        const retry = Math.max(
          Number(workerCheck.data?.retry_after_seconds ?? 0),
          Number(ipCheck.data?.retry_after_seconds ?? 0),
        );
        return reply({
          error: "Too many sign-in attempts. Wait before trying again.",
          retry_after_seconds: retry,
        }, 429);
      }

      const { data: worker, error: workerError } = await admin
        .from("workers")
        .select("id,worker_code,full_name,profile_id,is_active")
        .eq("worker_code", workerCode)
        .maybeSingle();

      if (workerError) throw workerError;

      if (!worker || !worker.is_active || !worker.profile_id) {
        await Promise.all([
          admin.rpc("worker_login_rate_limit", { p_scope_key: workerScope, p_action: "fail", p_max_attempts: 5 }),
          admin.rpc("worker_login_rate_limit", { p_scope_key: ipScope, p_action: "fail", p_max_attempts: 20 }),
        ]);
        return reply({ error: "Worker ID or PIN is incorrect, or login is not enabled." }, 401);
      }

      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("email,is_active,role")
        .eq("id", worker.profile_id)
        .maybeSingle();

      if (profileError) throw profileError;
      if (!profile || !profile.is_active || profile.role !== "worker" || !profile.email) {
        // Count inactive/misconfigured accounts as failed attempts too, so this
        // branch cannot be used to bypass the worker/IP rate limits.
        await Promise.all([
          admin.rpc("worker_login_rate_limit", {
            p_scope_key: workerScope,
            p_action: "fail",
            p_max_attempts: 5,
          }),
          admin.rpc("worker_login_rate_limit", {
            p_scope_key: ipScope,
            p_action: "fail",
            p_max_attempts: 20,
          }),
        ]);
        // Keep the response generic so callers cannot distinguish account states.
        return reply({ error: "Worker ID or PIN is incorrect, or login is not enabled." }, 401);
      }

      const workerClient = createClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: sessionData, error: signInError } = await workerClient.auth.signInWithPassword({
        email: profile.email,
        password: pin,
      });

      if (signInError || !sessionData.session) {
        await Promise.all([
          admin.rpc("worker_login_rate_limit", { p_scope_key: workerScope, p_action: "fail", p_max_attempts: 5 }),
          admin.rpc("worker_login_rate_limit", { p_scope_key: ipScope, p_action: "fail", p_max_attempts: 20 }),
        ]);
        return reply({ error: "Worker ID or PIN is incorrect." }, 401);
      }

      await admin.rpc("worker_login_rate_limit", { p_scope_key: workerScope, p_action: "success", p_max_attempts: 5 });

      return reply({
        success: true,
        access_token: sessionData.session.access_token,
        refresh_token: sessionData.session.refresh_token,
        expires_at: sessionData.session.expires_at,
        worker: {
          id: worker.id,
          worker_code: worker.worker_code,
          full_name: worker.full_name,
        },
      });
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("worker-auth error:", error);
    return reply({ error: "Authentication service failed. Check the Edge Function logs." }, 500);
  }
});
