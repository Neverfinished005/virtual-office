# Turning on the shared office (Supabase)

Until this is done, the app runs in demo mode: everyone has their own office saved in their own browser.
These steps take about 10 minutes and are all free.

## 1. Create the project
1. Sign up at https://supabase.com (sign in with GitHub is fine).
2. **New project**: any name (e.g. `virtual-office`), pick a region close to the team, set a database password (keep it in your password manager; the app never needs it).

## 2. Create the tables
1. In the project: **SQL Editor → New query**.
2. Paste all of [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**. It is safe to re-run
   after pulling a newer version. People then create or join offices from the app; no SQL needed for invites.

## 3. Let people sign in with GitHub
1. On GitHub: **Settings → Developer settings → OAuth Apps → New OAuth App**
   (https://github.com/settings/applications/new).
   - Application name: `Virtual Office`
   - Homepage URL: `https://neverfinished005.github.io/virtual-office/`
   - Authorization callback URL: `https://<your-project-ref>.supabase.co/auth/v1/callback`
     (Supabase shows this exact URL on the GitHub provider page in the next step.)
2. Create it, then **Generate a new client secret**.
3. In Supabase: **Authentication → Sign In / Providers → GitHub**: turn it on, paste the
   **Client ID** and **Client secret**, save.

## 4. Allow the app's addresses
Supabase: **Authentication → URL Configuration**
- Site URL: `https://neverfinished005.github.io/virtual-office/`
- Redirect URLs (add each):
  - `https://neverfinished005.github.io/virtual-office/**`
  - `http://localhost:8000/**`
  - `tauri://localhost/**` and `http://tauri.localhost/**` (desktop app; not tested yet)
  - `vscode://neverfinished005.virtual-office/**` (VS Code extension; add `cursor://…` too if you use Cursor)

## 5. Connect the app
Supabase: **Project Settings → API** (or **Connect**). Copy the **Project URL** and the
**anon / publishable key** into `js/config.js`. Both are safe to publish: the database only answers
signed-in members, enforced by the rules in `schema.sql`. Never put the `service_role` / secret key there.

Push to `main` and the live site switches to the shared office.
