# Setup, Deployment and Infrastructure

Checked against commit `331bc10` and the live site on 3 December 2026.

## 1. Required software

| Tool | Version | Why |
|---|---|---|
| Node.js | **22.13 or later** (`engines` in both `package.json` files; checked locally with 24.15) | runs the API and the build; the backend uses `node --env-file-if-exists` |
| npm | comes with Node | installs use `npm ci` with the committed `package-lock.json` files |
| Git | any recent | |
| PostgreSQL | any recent (the code uses `gen_random_uuid` via `pgcrypto`, `jsonb`, partial unique indexes) | a **local or separate** database for development |
| Vercel CLI (optional) | latest (`npx vercel`) | used by `npm run vercel:db` / `vercel:ai` and for manual deploys |
| Chrome or another modern browser | | the build targets es2020 / Chrome 87 / Safari 14 |

## 2. Installation

```sh
git clone https://github.com/elevare-saas/elevarepropertypartners.git
cd elevarepropertypartners
npm run install:all        # = npm ci --prefix backend && npm ci --prefix elevare-frontend
```

## 3. Environment variables

### 3.1 Backend (`backend/.env`; on Vercel: Project → Settings → Environment Variables)

The complete, commented list is in [backend/.env.example](../../../backend/.env.example). `backend/src/config/env.ts`
validates all of them at start-up.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `NODE_ENV` | | `development` | `production` turns on Secure cookies and makes `SESSION_SECRET` mandatory |
| `PORT` | | `4000` | API port (not used on Vercel) |
| `TRUST_PROXY` | | `loopback` | Express "trust proxy"; **`1` on Vercel and behind nginx** (correct client IPs for rate limits) |
| `LOG_LEVEL` | | `debug` (dev) / `info` (prod) | |
| `DATABASE_URL` | **yes** | | Supabase **transaction pooler** address (port 6543). The direct `db.<ref>.supabase.co` address is rejected because it is IPv6-only |
| `DATABASE_POOL_MAX` | | 10 (3 on Vercel) | |
| `FRONTEND_URL` | | `http://localhost:3000` | allowed CORS origin; used in email links |
| `CORS_ORIGINS` | | | extra allowed origins, comma-separated |
| `SITE_URL` | | = `FRONTEND_URL` | canonical URLs, sitemap, JSON-LD (production: `https://www.elevarepropertypartners.com`) |
| `FRONTEND_DIST` | | `../elevare-frontend/dist` if built | `off` = don't serve the website from the API |
| `SESSION_SECRET` | **yes in production** | insecure dev value | at least 32 characters; signs the session cookie; changing it signs everyone out |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_DAYS`, `COOKIE_DOMAIN`, `COOKIE_SECURE`, `COOKIE_SAMESITE` | | `elevare_session`, 7, host only, true in prod, `lax` | |
| `BLOB_READ_WRITE_TOKEN` | **yes on Vercel** | | Vercel Blob token for listing photos (without it, uploads on Vercel answer 503) |
| `ANTHROPIC_API_KEY` | for Add with AI | | Claude API key |
| `AI_MODEL` | | `claude-opus-5-5` | |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | | email off | lead emails |
| `LEADS_NOTIFY_EMAIL` | | | comma-separated addresses that get an email for each new lead |
| `LEAD_WEBHOOK_URL`, `LEAD_WEBHOOK_SECRET` | | | lead webhook and its HMAC secret |
| `JSON_BODY_LIMIT`, `UPLOAD_DIR`, `UPLOAD_MAX_MB` | | `200kb`, `uploads`, 8 | |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_WINDOW_MINUTES`, `LEADS_PER_HOUR_PER_IP` | | 8, 15, 20 | rate limits |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | | `admin@elevarepropertypartners.com`, random | first Super Admin, created only when `admins` is empty (a random password is printed once in the log) |
| `NODEJS_HELPERS` | Vercel only | | set to `0` in Vercel so Vercel doesn't pre-parse cookies (`api/index.mjs` also guards against it) |

### 3.2 Frontend (build-time, `elevare-frontend/.env*`)

| Variable | Where | Purpose |
|---|---|---|
| `VITE_SITE_URL` | committed in `elevare-frontend/.env.production` = `https://www.elevarepropertypartners.com` | canonical and Open Graph URLs; replaces `%SITE_URL%` in `index.html` |
| `VITE_GA_MEASUREMENT_ID` | `.env.production` (currently **empty**: analytics off) | GA4 id `G-…` |
| `VITE_API_URL` | normally empty | only if the API is on another domain |

`elevare-frontend/.env.production` is committed **on purpose** because it holds only public values. Never put a
secret in a `VITE_*` variable: it ends up in the public JavaScript.

The WhatsApp number, email, areas and market figures are **not** environment variables. They live in the database
(`site_settings`) and are edited in the dashboard under **Website settings**.

### 3.3 Where to get the secret values

None of these are in the repository. Ask the CEO or the current account owner for access to:

| Secret | Where it lives |
|---|---|
| `DATABASE_URL` and the database password | Supabase dashboard → the Elevare project → **Connect → Transaction pooler**; the password is reset under Project Settings → Database |
| `SESSION_SECRET`, `BLOB_READ_WRITE_TOKEN`, `ANTHROPIC_API_KEY` and the rest of production's values | Vercel → team **Project Sam** → project `elevarepropertypartners` → Settings → Environment Variables (values are hidden; ask an owner, or generate new ones) |
| `ANTHROPIC_API_KEY` | Anthropic Console (platform.claude.com) → API keys, in the agency's organisation |
| SMTP credentials, lead webhook | **Unknown** whether they are configured in production (see §7.4) |

> **Supabase caution:** the Supabase organisation also contains other, unrelated projects (for example "Guardian Care",
> "Guardian Care Assessment" and "Guardian Care Intelligence"). **Never touch them.** Only work in the Elevare
> project.

## 4. Connecting the database

- **Local Postgres (simplest for development):**

  ```sh
  createdb elevare
  # backend/.env
  DATABASE_URL=postgresql://postgres:<password>@localhost:5432/elevare
  ```

  TLS is switched off automatically for `localhost` / `127.0.0.1`.
- **A separate Supabase project for development:** use its Transaction pooler address
  (`postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:6543/postgres`).
- **Creating and updating tables:**
  - `npm run dev` / `npm start` in `backend/` migrate automatically.
  - Otherwise run `cd backend && npm run build && npm run db:migrate`. It is safe to repeat.
- **First run on an empty database:**
  - the 19 sample listings from `backend/src/db/seed-listings.json` are inserted (once ever; the flag in `app_meta`
    stops it repeating);
  - the default Website settings are written;
  - the first Super Admin is created.
- **Reset or create an admin:** `cd backend && npm run build && npm run create-admin -- you@example.com "a-long-password"`.

If the password contains `@ : / # ? %`, the URL breaks; reset it to one without those characters. `env.ts` and
`explainDbError()` print a plain explanation for the common mistakes.

## 5. Running locally

```sh
# terminal 1
cd backend
npm run dev            # tsx watch on src/server.ts → http://localhost:4000

# terminal 2
cd elevare-frontend
npm run dev            # Vite on http://localhost:3000; proxies /api, /uploads, /sitemap.xml to :4000
```

- Website: http://localhost:3000 · Dashboard: http://localhost:3000/admin-login
- Photos are saved in `backend/uploads/` (no Blob token needed locally).
- Add with AI needs `ANTHROPIC_API_KEY` in `backend/.env`. Every draft is a paid API call.
- **Never point a dev server at the production database:** it migrates on start.

**Useful commands**

| Where | Command | Does |
|---|---|---|
| backend | `npm run dev` / `build` / `start` | dev server / compile to `dist/` / run compiled |
| backend | `npm run lint` | ESLint + `tsc --noEmit` |
| backend | `npm run db:migrate`, `npm run create-admin -- …` | need `npm run build` first |
| frontend | `npm run dev` / `build` / `start` | Vite dev / production build to `dist/` / preview the build |
| frontend | `npm run lint` | ESLint + `tsc` |
| root | `npm run build` | builds frontend then backend |
| root | `npm start` | serves everything from the backend (after `build`) at `PORT` |

There is no automated test suite in the repository (see [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md)).

## 6. Building and deploying

### 6.1 Production today: Vercel (verified)

| Item | Value |
|---|---|
| Vercel team | **Project Sam** (`vercel.com/project-sam1`) |
| Project | `elevarepropertypartners` |
| Git connection | GitHub `elevare-saas/elevarepropertypartners`, branch `main` (per the Nov–Dec 2026 move; confirm under Project → Settings → Git) |
| Domain | `www.elevarepropertypartners.com` (canonical); `elevarepropertypartners.com` redirects with 308 to www (checked 3 Dec 2026) |
| Build | from `vercel.json`: install `npm ci` in both apps; build frontend (Vite) then backend (`tsc`); output `elevare-frontend/dist` |
| Function | `api/index.mjs`, which includes `backend/dist/**` and `elevare-frontend/dist/index.html`; `maxDuration` 120 s; region `bom1` (Mumbai) |
| Routing | static files first; everything else is rewritten to `/api/index` (Express) |
| Caching | `/assets/*` 1 year immutable; API responses `no-cache`; sitemap 15 min |
| Health | `GET https://www.elevarepropertypartners.com/api/health` → `{"ok":true,"database":"up"}` (checked 3 Dec 2026) |

**Normal release:**
1. If the change touches the database schema, first apply it to production:
   `cd backend && npm run build && npm run db:migrate` with `DATABASE_URL` set to production. The Vercel function
   **does not migrate**.
2. Push to `main`. Vercel builds and deploys automatically.
3. Check `/api/health`, the home page, a property page and the dashboard.

**Rolling back:** Vercel → Deployments → pick the previous deployment → *Promote to Production*. Schema changes are
additive (`add column if not exists`), so older code keeps working with a newer schema.

**Changing a secret:**
- Database password: update `backend/.env`, then `npm run vercel:db`. It tests the value, stores it in Vercel for
  Production and Preview without printing it, redeploys and checks health.
- AI key: `npm run vercel:ai`.
- Both scripts need the Vercel CLI signed in to the Project Sam team.

### 6.2 Alternative: a Linux server (supported by the code, not in use)

The root [README.md](../../../README.md) has the full steps. In short:
1. `npm run install:all && npm run build`.
2. `backend/.env` from `backend/.env.production.example`.
3. `npm run create-admin`.
4. Start with PM2 (`npm run pm2:start`, config `ecosystem.config.cjs`, **one instance** because the rate limits are in
   memory).
5. Put nginx in front (`deploy/nginx.conf`) with certbot for HTTPS.

Photos then go to `backend/uploads/`. Back that folder up.

## 7. Infrastructure and environments

### 7.1 Environments

| Environment | Website | Database | Notes |
|---|---|---|---|
| Production | www.elevarepropertypartners.com (Vercel, Project Sam) | Supabase project for Elevare, region ap-south-1 (Mumbai) | |
| Preview | Vercel preview deployments, if enabled | **Unknown**: if the Preview environment uses the same `DATABASE_URL` (`vercel-db.mjs` writes it to Production **and** Preview), previews read and write production data | check before testing on previews |
| Old project | `elevarepropertypartners.vercel.app` (an older Vercel project on the original personal account); still answers 200 on `/api/health` | most likely the same production database | still deploys; see §7.3 |
| Development | localhost | must be a separate database | no shared dev or staging database exists (none found) |

### 7.2 Hosting details
- **Database:** Supabase Postgres, reached through the transaction pooler (port 6543, IPv4). The backend connects with
  TLS but without certificate verification (`rejectUnauthorized: false`).
- **Photos:** Vercel Blob, as public URLs `https://<store>.public.blob.vercel-storage.com/listings/...`, cached for one
  year.
  - The Blob store was created while the site was still on the original personal Vercel account, and its token was
    copied to Project Sam. Moving it into Project Sam was discussed but not done.
  - **Unverified:** confirm under Vercel → Storage which account owns the store.
  - Deleting that store, or the account that owns it, would break every uploaded photo.
- **Static assets:** bundled stock photos in `public/photos/` (27 Wikimedia Commons files; credits in
  `src/concierge/photos.json`), hero and contact images (AI-generated illustrations), demo video, OG image.

### 7.3 The old Vercel project
Before the move to Project Sam the site ran as a Vercel project on a personal account (`*.vercel.app`). It is still
running and still deploys. Ask the CEO whether it can be deleted, but **first** confirm the Blob store and any
environment variables don't depend on it.

### 7.4 Unknowns to confirm in Vercel
The `vercel env ls` check timed out during this handover, so the exact production variable list was not re-read.
Variables known to have been set during the move:
- `DATABASE_URL`
- `SESSION_SECRET`
- `BLOB_READ_WRITE_TOKEN`
- `ANTHROPIC_API_KEY`
- `TRUST_PROXY=1`
- `NODEJS_HELPERS=0`
- `SITE_URL` / `FRONTEND_URL` / `CORS_ORIGINS` (the www address)

**Unknown:** whether `SMTP_*`, `LEADS_NOTIFY_EMAIL` and `LEAD_WEBHOOK_URL` are set, which decides whether anyone is
told about new leads apart from the WhatsApp message itself.

## 8. Backup and recovery

| What | Backed up by | Action for Russell |
|---|---|---|
| Database | Supabase automatic backups (daily on paid plans; **the plan is Unknown**: check Supabase → Database → Backups) | confirm the plan and retention; for safety take a `pg_dump` before risky changes |
| Photos (Vercel Blob) | **no backup is configured** | consider a periodic copy of the Blob store |
| Code | GitHub | |
| Settings and secrets | Vercel environment variables only | keep a copy in the company's password manager |
| One-off data repair snapshots | `backend/backups/*.json` on the developer machine (git-ignored, from the Dec 2026 spec repair) | not needed for operation |

**Restore:**
1. Restore the database from Supabase (or `psql < dump.sql`).
2. Run `npm run db:migrate`, which is safe on any older dump.
3. Redeploy.

Photos referenced by URL must still exist in Blob.

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Server exits with "Configuration errors" | an invalid environment value | read the list it prints; compare with `.env.example` |
| "The database rejected the password" / "user or project … is wrong" | `DATABASE_URL` wrong | reset the password in Supabase; update `.env`; `npm run vercel:db` |
| "uses Supabase's direct address" | `db.<ref>.supabase.co` URL | use Connect → Transaction pooler (port 6543) |
| "The database has no tables yet" | serverless never migrated | `npm run db:migrate` against that database |
| Live API answers 503 "not available yet" | `DATABASE_URL` missing in Vercel or the database unreachable | check Vercel env vars and Supabase status; the function logs the reason |
| Sign-in fails on Vercel with "cookieParser(secret) required" | Vercel helpers pre-parse cookies | `NODEJS_HELPERS=0` (also handled in `api/index.mjs`) |
| Photo upload says "Photo storage is not set up yet" | no `BLOB_READ_WRITE_TOKEN` on Vercel | add the token |
| Add with AI says "not set up" | no `ANTHROPIC_API_KEY` | add the key (`npm run vercel:ai`) |
| Add with AI says "Couldn't find … in the notes" (422) | notes lack rent/sale, type, area or price | add them to the notes or fill the boxes; or tick Price upon request |
| A request fails at about 4.4 MB on Vercel | Vercel's request size cap | upload photos one by one (as the dashboard does), never inline |
| Website shows "listings unavailable" | `/api/listings` failed or took over 12 s | check `/api/health` and Supabase; cold starts after quiet periods take a few seconds |
| Staff see an old dashboard after a release | browser cache | hard refresh (Ctrl+Shift+R) |
| A home is missing from the website | it is a draft or hidden, or the frontend's `isListing()` check (`loadListings.ts`) dropped it | open it in the dashboard; check its fields |
| `npm run lint` fails in backend | known `prefer-const` error at `backend/src/lib/aiWriter.ts:430` | see [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) |
| `git push` hangs on this machine | seen several times on the current developer's Windows machine | retry with a timeout (`timeout 120 git push origin main`) |
