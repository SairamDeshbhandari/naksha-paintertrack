# Naksha PainterTrack — Attendance & Leave Update

This update adds the first attendance and leave workflow while retaining the existing login and worker-management screens.

## Included
- Worker selfie punch-in and punch-out.
- WebP selfie processing: maximum dimension 1600px, starts at quality 84%, lowers quality only as needed toward 66%, and aims for 350 KB. Face clarity takes priority; a photo may remain larger than 350 KB.
- Optional site selection. No browser geolocation API is used and the updated site form no longer asks for coordinates.
- Admin leave entry and worker leave history. Leave is stored separately and does not create an attendance session.
- Admin attendance correction with a reason and an immutable correction-history row.
- Private `attendance-selfies` bucket and a cleanup Edge Function that removes selfies older than 14 days when invoked.

## Before installing
1. Back up your current `naksha-paintertrack` folder.
2. Do not share `.env.local`. It contains your Supabase project settings. This update ZIP intentionally excludes it.
3. This code assumes your existing `attendance` table has `punch_in_photo`, `punch_out_photo`, `punch_in`, `punch_out`, `total_minutes`, `attendance_status`, `worker_id`, and `site_id` columns, as in the current PainterTrack schema.

## Apply the update
1. Extract this ZIP over a copy of your project, allowing the included `src/` and `supabase/` files to replace the old ones.
2. In Supabase Dashboard → SQL Editor, run `supabase/migrations/202612190001_attendance_leave.sql` once.
3. From the project folder, run `npm install` and then `npm run build`.
4. Deploy the cleanup function from the project folder:
   `npx supabase functions deploy cleanup-attendance-selfies`
5. Set a strong private secret for the cleanup function (do not put it in frontend `.env`):
   `npx supabase secrets set RETENTION_CRON_SECRET="YOUR_LONG_RANDOM_SECRET"`
6. Configure a daily scheduler to POST to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/cleanup-attendance-selfies` with header `x-cron-secret: YOUR_LONG_RANDOM_SECRET` and JSON body `{}`. Until this scheduler is configured and tested, 14-day deletion is **not active**.

## Important implementation boundaries
- This update does not collect GPS, latitude/longitude, or device location. Existing legacy coordinate columns in the database are left untouched and unused.
- Leave records are stored separately from attendance. Your current project does not yet contain a payroll-generation workflow, so do not treat this update as a completed payroll calculation. When weekly payroll generation is implemented, it must exclude leave dates from worked shifts.
- The project ZIP does not include `node_modules`, `dist`, `.git`, `.env.local`, or Supabase CLI temporary files. `npm install` restores dependencies using the lockfile.
- Run the SQL migration before testing punch-in, punch-out, leave, or corrections.
- Test with a non-production painter account first. Do not deploy to all workers until the database migration, RLS policies, storage upload, correction audit, and scheduled cleanup have been verified in your Supabase project.
