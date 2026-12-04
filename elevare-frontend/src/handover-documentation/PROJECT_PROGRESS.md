# Project Progress Report

Status on **3 December 2026**, at commit `331bc10`. The repository has 41 commits on `main`, from 13 Oct 2026 to
3 Dec 2026, and is in sync with GitHub.

How things were verified:

| Mark | Meaning |
|---|---|
| **Code** | the implementation was read in the source |
| **Live** | seen working on www.elevarepropertypartners.com on 3 Dec 2026 (public endpoints only: health, listings, settings, home page and redirects) |
| **Build** | `tsc` type-check and ESLint run on 3 Dec 2026: frontend passed both; backend type-check passed, ESLint has 1 error (below) |
| **Manual** | tested during development with ad-hoc scripts (local Postgres, a fake Claude server, headless Chrome). **These scripts are not in the repository**, so the tests can't be re-run as they are |

## 1. Completed features

| Feature | Evidence |
|---|---|
| Public website: landing sections, hero search, featured homes, area tiles, FAQ, contact | Code, Live |
| Concierge quiz, live match count, ranked results, property view, compare, viewing booking, WhatsApp hand-off | Code, Manual |
| Listings only from the database; "unavailable" message if the API fails | Code, Live (113 website homes = 109 properties, 4 of them Rent & sale) |
| Property detail URLs `/properties/<slug>-<id>`, "no longer available" page, 404 page | Code |
| SEO: server-rendered head tags, JSON-LD, crawlable HTML, `sitemap.xml`, `robots.txt`, www redirect | Code, Live (redirect 308) |
| Loading screen and photo spinners with retry | Code, Manual |
| Lead capture: stored in `leads`, reference codes added, optional email and webhook | Code, Manual (email and webhook delivery not verified in production) |
| Admin sign-in, sessions, sign-out on browser close, rate limiting | Code, Manual |
| Roles and access (pages per role, several roles per employee, anti-escalation rules) | Code, Manual |
| Employees management, Account management (change password) | Code, Manual |
| Properties management: list, filters, bulk status and delete, editor, up to 20 photos with reorder and cover | Code, Manual |
| Status workflow Live / Draft / Hidden (one or many, at any time) | Code, Manual |
| Living area separate from floor area; decimals (2 places) for floor, living and land area; half bathrooms | Code, Manual |
| Ranges ("3–5 bedrooms", "land 370–907 m²") stored, displayed and used in matching | Code, Live (53 homes have ranges) |
| Rent & sale properties (two website homes, Rent & sale search choice) | Code, Live |
| Price upon request (null price, matched without a budget check, POA text, lead email note) | Code, Live (2 homes) |
| Add with AI: several properties, notes-only input, auto-filled boxes, ref code from notes, photos loaded on the server, specs read from notes, "please check" marks, drafts only | Code, Manual |
| Website settings in the database: areas (with province and aliases), market estimates, contact | Code, Live (15 areas) |
| Areas: Phang Nga (own province), Thalang, Kathu, Mueang Phuket | Live |
| Property type House | Code |
| Hosting on Vercel (Project Sam), domain, region bom1, Blob photos | Live (`/api/health` → database up) |
| Data repair of existing listings (Dec 2026): ranges and missing figures filled from the stored AI notes (about 71 properties) | Manual (snapshots in `backend/backups/`, git-ignored, on the previous developer's machine) |

## 2. Features in development

Nothing is half-built in the code: every feature listed above was finished and pushed. Open threads with the CEO at
handover:

- **AI titles on existing range projects.** Some AI-written titles say e.g. "4-Bed" on a 3–4 bedroom project. New
  drafts follow the "3–5 Bed …" rule; the old titles were offered for a bulk fix (list first) but not yet approved.
- **ELV-071 land area 10.03 m².** This looks like a typo. It was flagged to the CEO to check; not changed.
- **Removing the old Vercel project** on the original personal account, and moving the Blob photo store into Project
  Sam. Both were suggested, not decided.

## 3. Incomplete or missing features

| Missing | Notes |
|---|---|
| **Leads screen in the dashboard** | Leads are stored and the API exists (`/api/admin/leads`, Super Admins only), but there is no UI; `leads` is not a grantable page |
| Password reset by email; invitations; two-factor sign-in | Not implemented |
| Automated tests and CI | No test files, no `test` script, no GitHub Actions |
| Analytics in production | Implemented but off: `VITE_GA_MEASUREMENT_ID` empty |
| Lead email and webhook in production | Implemented; configuration **Unknown** |
| Audit log or change history for properties and settings | Only `updated_at` / `updated_by` |
| Manual ordering of properties on the website | `seq` is set at creation only |
| Translations (Thai or other languages) | English only |
| Real photos for hero and contact band | Current images are AI-generated illustrations |

## 4. Known bugs and technical limitations

**Bugs (verified):**
1. **Backend lint fails.** `npm run lint` in `backend/` reports `prefer-const` at `backend/src/lib/aiWriter.ts:430`
   (`let [beds, bedsMax] = …`: `bedsMax` is never reassigned). Type-check and build are unaffected. Fix: destructure
   into `const` and reassign `beds` separately.
2. **Out-of-date documentation in the repository.**
   - `backend/README.md`:
     - mentions `requirePermission` (it's `requirePage`);
     - says admins can be added by hand with a `role` column (that column was migrated away into roles and
       `admin_roles`);
     - says `GET /api/admin/listings` is open to "all roles" (it requires the Properties page).
   - `elevare-frontend/README.md`:
     - lists fixed roles "Super Admin, Marketing Manager, Viewer" (roles are now user-defined);
     - lists `usePermission('listings.edit')` (it's `useCanAccess(page)`).
   - `backend/src/routes/seo.ts` header comment says the sitemap comes "from MongoDB" (it's Postgres).

**Limitations (by design or infrastructure):**
1. **Rate limits are kept in memory per process** (`lib/rateLimit.ts`). On Vercel, each function instance has its own
   counters, and they reset on cold start, so login and lead limits are weaker than configured.
2. **Migrations don't run on Vercel.** Run `npm run db:migrate` against production before deploying code that needs a
   new column.
3. **AI drafts depend on Vercel's 120 s function limit** and Claude's latency. Large photos (> ~3.7 MB) are skipped for
   the AI, and only the first 8 photos are sent.
4. **All published listings are sent to every visitor** and matched in the browser. Fine now; will need server-side
   search and paging at a few thousand homes.
5. **The SEO head logic is duplicated** between `backend/src/routes/seo.ts` and `elevare-frontend/src/lib/seo.ts`, and
   several lists (amenities, types, pages, "price upon request" wording) are duplicated between backend and frontend.
   They are kept in step by hand.
6. **Expired sessions** are cleaned only on about 10% of sign-ins. Harmless, but the table grows slowly.
7. **Database TLS** uses `rejectUnauthorized: false` (encrypted, but the certificate isn't verified).
8. **Preview deployments may share the production database** (`vercel-db.mjs` writes `DATABASE_URL` to Preview too).
9. **Two lockfiles in the frontend** (`bun.lock` and `package-lock.json`). npm is the one used in production.
10. **The old Vercel project still deploys** the same repository, so there are two live copies, at
    `elevarepropertypartners.vercel.app` and the real domain.

## 5. Work that still needs testing

- **Automated tests:** none in the repository. The previous developer's ad-hoc scripts covered:
  - listing validation;
  - price upon request;
  - ranges;
  - Rent & sale;
  - Add with AI (with a fake Claude server);
  - roles;
  - the UI in headless Chrome.

  They lived in a temporary folder and were **not committed**.
- **Lead delivery** (email and webhook) in production: unknown configuration, never verified live.
- **Mobile layouts:**
  - The admin dashboard has a drawer below 1000 px.
  - The concierge has a bottom sheet for live matches.
  - Real-device testing (iOS Safari, Android Chrome) was not recorded.
- **Photos not showing on one staff browser** (reported in Nov–Dec 2026). It could not be reproduced. The loading
  screen and photo retry were added in response; confirm with staff that it's resolved.
- **Load and cold-start behaviour** after quiet periods (a 12 s client timeout covers it, but it isn't measured).
- **Accessibility audit:** no formal audit recorded.

## 6. Outstanding technical issues (summary)

| # | Issue | Severity | Where |
|---|---|---|---|
| 1 | No leads UI: leads may be going unread if email or webhook aren't configured | **High (business)** | dashboard |
| 2 | Confirm lead email or webhook configuration in Vercel | **High (business)** | Vercel env |
| 3 | No automated tests or CI | Medium | repo |
| 4 | In-memory rate limits on serverless | Medium | `backend/src/lib/rateLimit.ts` |
| 5 | Old Vercel project and Blob store ownership | Medium | Vercel |
| 6 | Backups: Supabase plan and retention unknown; Blob photos not backed up | Medium | Supabase, Vercel |
| 7 | Backend lint error | Low | `aiWriter.ts:430` |
| 8 | Out-of-date READMEs and comments | Low | see §4 |
| 9 | GA4 off | Low (business choice) | `elevare-frontend/.env.production` |
| 10 | Data: ELV-071 land, old AI titles on range projects | Low | data |
