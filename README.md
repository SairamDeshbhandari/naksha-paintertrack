# Naksha Paintings — PainterTrack

This is a React + TypeScript front-end starter with a premium responsive admin dashboard.

## Run on Windows
1. Extract this ZIP.
2. Open the extracted `naksha-paintertrack` folder in VS Code (File → Open Folder).
3. Open Terminal → New Terminal.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open the local URL shown (usually http://localhost:5173).

## Supabase connection (later)
Copy `.env.example` to `.env.local`, then add your Supabase Project URL and publishable/anon key. Restart the dev server. Never put the service-role/secret key in browser code.

## Important
The dashboard currently uses illustrative sample data. This starter is NOT production-ready and does not yet implement authentication, worker PIN login, database writes, camera/GPS attendance, payroll calculations, advance deductions, notifications, or 14-day photo deletion. Do not enter real worker or salary information until those features and security policies are implemented and tested.

Business rules to implement: Monday–Sunday payroll week; following Wednesday payment; 8 hours = 1 shift; admin corrections must be audited; workers can see only their own records; temporary photo/GPS evidence retained for 14 days; financial records retained separately.
