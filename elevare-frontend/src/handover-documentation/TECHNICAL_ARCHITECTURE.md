# Technical Architecture

Checked against the code at commit `331bc10` (3 December 2026).

## 1. The system in one picture

```
                      Browser (visitor or staff)
                                 │  https://www.elevarepropertypartners.com
                                 ▼
 ┌───────────────────────────── Vercel (team "Project Sam") ─────────────────────────────┐
 │  Static files (CDN): elevare-frontend/dist                                            │
 │    /assets/* (hashed JS/CSS, cached 1 year), /photos/*, /hero/*, /og/*, /boot.css …   │
 │                                                                                       │
 │  Everything else → one Node function: api/index.mjs   (region bom1, Mumbai)          │
 │    └─ the Express app from backend/dist (createApp in backend/src/app.ts)             │
 │         /api/*          JSON API                                                      │
 │         /sitemap.xml    generated from the database                                   │
 │         /properties/*, /admin-*, any other page → index.html with per-page SEO tags   │
 └───────────────────────────────────────────────────────────────────────────────────────┘
          │ pg (TLS, transaction pooler :6543)       │ HTTPS                  │ HTTPS
          ▼                                          ▼                        ▼
   Supabase Postgres (ap-south-1)         Vercel Blob (listing photos)   Anthropic Claude API
   admins, roles, admin_roles, sessions,                                 (Add with AI drafts)
   listings, leads, site_settings, app_meta
                                                     optional: SMTP server (lead emails),
                                                     lead webhook URL (CRM), Google Analytics 4
```

**One domain, one backend process.** The website and the API share a domain, so the browser sends the session cookie
without any cross-site setup and CORS rarely matters. The same code also runs on a plain Linux server (PM2 and nginx);
see [SETUP_AND_DEPLOYMENT.md](SETUP_AND_DEPLOYMENT.md).

## 2. Frontend architecture (`elevare-frontend/`)

- **React 19 single-page app built by Vite.** There is no router library and no state library.
  - [src/index.tsx](../index.tsx) reads the URL once and loads one of three page bundles on demand: the home page and
    concierge, the 404 page, or the admin area (`routes/AdminRoutes.tsx`). Visitors never download admin code.
- **Start-up sequence on public pages:**
  1. `index.html` shows a loading screen (`#boot`, styled by `public/boot.css`).
  2. `loadListings()` and `loadSettings()` run in parallel, each with a 12 s timeout:
     - `loadListings()` ([src/pages/home/loadListings.ts](../pages/home/loadListings.ts)) gets `GET /api/listings`;
     - `loadSettings()` ([src/lib/siteSettings.ts](../lib/siteSettings.ts)) gets `GET /api/settings`.
  3. The page renders.
  4. `finishBoot()` ([src/lib/boot.ts](../lib/boot.ts)) removes the loading screen once the first-screen photos have
     loaded (at most 6 s). If JavaScript never starts, CSS fades the screen out after 20 s.
- **Concierge state** lives in plain modules, not React state:
  - [src/concierge/store.ts](../concierge/store.ts) holds a mutable `S` object, the current step and the back-trail.
    React subscribes through `useSyncExternalStore` (`useStore()`).
  - [src/concierge/actions.ts](../concierge/actions.ts) holds everything a click does.
  - [src/concierge/engine.ts](../concierge/engine.ts) holds the matching, scoring, market comparison, free-text
    parsing and WhatsApp message building.
  - This code was ported from a single-file prototype that is still kept at `src/demo/demo.html`.
- **Shared data objects:** [src/concierge/data.ts](../concierge/data.ts) exports mutable `LISTINGS`, `AREAS`, `CONFIG`,
  `RENT_BASE`, `TYPE_RENT` and `SQM_BASE`. They start empty and are filled from the API before rendering.
- **Admin area** (`/admin-login`, `/admin-dashboard`):
  - Built from Context providers: router (History API), toasts and auth.
  - Hooks `useQuery` and `useMutation` load and save data.
  - Typed service modules in `src/services/*Api.ts` all go through `request()` in [src/lib/http.ts](../lib/http.ts),
    which sends the cookie and turns errors into `ApiError`.
- **Styling:**
  - Tailwind v4 with custom breakpoint variants (`upto480`, `from1000`, …) defined in `src/index.css`.
  - Tailwind's *preflight* (CSS reset) is deliberately off so the port matches the original prototype pixel for pixel.

## 3. Backend architecture (`backend/`)

- **Express 5 app**, built by `createApp()` in [backend/src/app.ts](../../../backend/src/app.ts). Middleware, in order:
  1. request log;
  2. security headers (HSTS in production);
  3. CORS for `/api` and `/uploads` (only `FRONTEND_URL` and `CORS_ORIGINS`);
  4. JSON body parser (`JSON_BODY_LIMIT`, default 200 kb);
  5. signed-cookie parser;
  6. `sameOriginWrites`, a CSRF guard: writes must come from an allowed origin or the same host;
  7. `loadUser` (session cookie → `req.user`).

  Then the routers, then `serveFrontend()`, then 404 and error handlers.
- **Entry points:**
  - `backend/src/server.ts` is the long-running server. It connects to the database, **runs the migration**, seeds,
    and listens on `PORT`. On SIGINT/SIGTERM it shuts down gracefully.
  - `api/index.mjs` is the Vercel function. It imports the compiled backend lazily, connects **without** migrating,
    seeds, and reuses the app across requests on a warm instance.
  - Without `DATABASE_URL`, or when the database can't be reached, it still serves the website HTML and answers 503 for
    the API.
- **Configuration:** every environment variable is read and validated once in
  [backend/src/config/env.ts](../../../backend/src/config/env.ts). If any value is invalid, the process prints every
  problem and exits.
- **Database access:** raw SQL through a `pg` pool ([backend/src/db/pg.ts](../../../backend/src/db/pg.ts)), with the
  helpers `query()` and `one()`. There is no ORM.
  - The pool size is 10, or 3 on Vercel. TLS is on, without certificate verification (Supabase's chain isn't in
    Node's default store).
  - `bigint` and `numeric` columns are parsed into JS numbers.
- **Migrations:**
  - A single idempotent SQL script (`SCHEMA` in `pg.ts`) of `create … if not exists`, `alter … add column if not
    exists` and guarded `do $$` blocks.
  - `migrate()` runs it, then `seedSettings()`. It is safe to run any number of times.
  - There are no numbered migration files.

## 4. Database structure

All tables are in the `public` schema of the Supabase project.
- **Row Level Security** is enabled on every table with **no policies**, and all rights are revoked from Supabase's
  `anon` and `authenticated` roles. Supabase's public REST API therefore cannot read or write anything.
- The backend connects as the table owner, so RLS does not restrict it.

```
admins ──< admin_roles >── roles            (many-to-many; on delete cascade both ways)
admins ──< sessions                          (on delete cascade)
listings                                     (no foreign keys; area is a name from site_settings.areas)
leads                                        (no foreign keys; data.listing_id refers to listings.id by value)
site_settings                                (key → jsonb value)
app_meta                                     (key → text flags)
```

| Table | Key columns | Notes |
|---|---|---|
| `admins` | `id uuid` PK, `email` unique (must be lower-case), `password` (bcrypt hash), `name`, `active`, `created_at`, `last_login_at` | Dashboard accounts. |
| `roles` | `id uuid` PK, `name` unique (case-insensitive), `description`, `pages text[]`, `system bool` | Exactly one `system` role, **Super Admin** (unique partial index), which can't be edited or deleted. |
| `admin_roles` | (`admin_id`, `role_id`) PK | An employee can have several roles. |
| `sessions` | `token_hash` PK (SHA-256 of the cookie token), `admin_id`, `expires_at` | Expired rows are deleted on about 10% of sign-ins. |
| `listings` | `id text` PK (random 8 hex characters; the 19 seed rows have short ids), `seq` (display order, from `listings_seq`), `mode` (`rent`/`buy`/`both`), `name`, `area`, `type`, `beds`, `beds_max`, `baths numeric(4,1)`, `baths_max`, `sqm`/`sqm_max`, `living_sqm`/`living_max`, `land_sqm`/`land_max` (all `numeric(10,2)`), `price bigint` (nullable), `rent bigint`, `own`, `am text[]` (amenity keys), `ex text[]` (feature bullets), `hue`, `line` (card text), `description`, `photo` (= `photos[1]`), `photos text[]`, `ref_code` (unique, case-insensitive), `draft`, `published`, `ai jsonb`, `created_at`, `updated_at`, `updated_by` | See the rules below this table. |
| `leads` | `id uuid` PK, `status` (`new`/`contacted`/`closed`), `ref`, `data jsonb` (the form fields), `user_agent`, `received_at`, `updated_at`, `updated_by` | Website enquiries. |
| `site_settings` | `key` PK (`areas`, `market`, `contact`), `value jsonb`, `updated_at`, `updated_by` | Filled with defaults on first migration (`DEFAULTS` in `backend/src/lib/settings.ts`), then only edited from the dashboard. |
| `app_meta` | `key` PK, `value` | Flags such as `listings_seeded`. |

Rules for `listings`, enforced in the database or in the code:
- **Constraint `listings_draft_hidden`:** a draft is never published.
- **Status** is stored as two booleans:

  | Status | `published` | `draft` |
  |---|---|---|
  | live | true | false |
  | draft | false | true |
  | hidden | false | false |

- **Price upon request:** `price is null`. For `mode = 'both'`, `price` is the sale price and `rent` the monthly
  rent; a null `rent` means "rent upon request".
- **Ranges** (developer projects such as "3–5 bedrooms"): the main column holds the first figure and `*_max` the last;
  `*_max` is null for a single value.

## 5. API reference

All bodies are JSON unless noted. "Page X" means the signed-in user's roles must grant that dashboard page
(`requirePage`). Super Admins pass every page check.

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/health` | public | `{ok, database: 'up'|'down'}`; 503 when the database is down |
| `POST /api/auth/login` | public, rate-limited | `{email, password}` → `{user, expiresAt}` and sets the session cookie |
| `POST /api/auth/logout` | anyone | ends the session |
| `GET /api/auth/me` | signed in | current user and expiry |
| `POST /api/auth/password` | signed in | `{current, next}`; signs out other sessions |
| `GET /api/listings` | public | published properties in website shape; a `both` property appears **twice** (see §7) |
| `GET /api/listings/:id` | public | one published property (`:id` may end in `:rent`) → `{listing, homes}` |
| `GET /api/settings` | public | `{areas, market, contact}` |
| `POST /api/leads` | public, 20 per hour per IP | stores a lead; sends email and webhook if configured |
| `GET /api/admin/listings` | page `properties` | every property (admin shape: ref code, AI notes, status) plus area names and amenity keys |
| `POST /api/admin/listings` | page `properties` | create |
| `PUT /api/admin/listings/:id` | page `properties` | replace; deletes photos that were taken out of the gallery |
| `PATCH /api/admin/listings/:id/status` | page `properties` | `{status: 'live'|'draft'|'hidden'}` |
| `POST /api/admin/listings/status` | page `properties` | `{ids[], status}` for up to 1000 properties |
| `PATCH /api/admin/listings/:id/published` | page `properties` | legacy: `published` true → live, false → hidden |
| `DELETE /api/admin/listings/:id` | page `properties` | delete (and its uploaded photos) |
| `POST /api/admin/listings/delete` | page `properties` | `{ids[]}` or `{all: true}` |
| `POST /api/admin/listings/photo` | page `properties` | multipart field `photo` (JPG/PNG/WebP, ≤ `UPLOAD_MAX_MB`, default 8) → `{url}` |
| `GET /api/admin/ai-drafts/status` | page `properties` | `{enabled, maxImages: 8, maxPhotos: 20}` |
| `POST /api/admin/ai-drafts` | page `properties` | one property: `{photos[], notes, refCode?, mode?, type?, area?, price?, rent?, priceOnRequest?, rentOnRequest?}` → a draft |
| `GET /api/admin/settings` | page `settings` | settings plus number of properties per area plus last-edit info |
| `PUT /api/admin/settings/:key` | page `settings` | `key` = `areas`, `market` or `contact`; body `{value}` |
| `GET /api/admin/users` | page `employees` | list accounts |
| `POST /api/admin/users` | page `employees` | `{email, name, password, roleIds[]}` |
| `PATCH /api/admin/users/:id` | page `employees` | any of `{name, active, password, roleIds}` |
| `DELETE /api/admin/users/:id` | page `employees` | delete an account |
| `GET /api/admin/roles` | page `employees` | roles with member counts, and the grantable pages |
| `POST /api/admin/roles` | Super Admin | create a role |
| `PATCH /api/admin/roles/:id` | Super Admin | change a role |
| `DELETE /api/admin/roles/:id` | Super Admin | delete a role |
| `GET /api/admin/leads` | page `leads`, so **Super Admins only** (see note) | `?status=&limit=&before=` |
| `PATCH /api/admin/leads/:id` | page `leads` (Super Admins only) | `{status}` |
| `GET /sitemap.xml` | public | home page and every published property |

Note: `leads` is not in `PAGES` (`backend/src/lib/roles.ts`), so no role can be given it and only Super Admins pass.
There is **no leads screen in the dashboard** yet (see [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md)).

Errors are always `{error: "a message staff can read"}`, sometimes with `errors: [...]`. The frontend shows that
message as it is.

## 6. Authentication and authorisation

**Sign-in:** `backend/src/services/authService.ts` and `backend/src/routes/auth.ts`.
- The email is normalised to lower case and the password checked with bcrypt (cost 12).
- Unknown emails cost the same bcrypt time, and the response is always "Email or password is incorrect.", so the form
  can't be used to find out which emails exist.
- A plain-text password inserted into `admins` by hand works once and is replaced by a hash.
- Rate limit: `LOGIN_MAX_ATTEMPTS` (8) failures per email + IP within `LOGIN_WINDOW_MINUTES` (15).

**Session:** `backend/src/lib/sessions.ts`.
- 32 random bytes go into a **signed, httpOnly** cookie (`elevare_session`; `Secure` in production; `SameSite=Lax`).
- Only the SHA-256 of the token is stored in `sessions`.
- The cookie has no expiry date, so it ends when the browser closes. The server also ends the session after
  `SESSION_TTL_DAYS` (7).
- Changing the password or disabling an account deletes that account's sessions.

**Authorisation: pages granted by roles.**
- `PAGES` in `backend/src/lib/roles.ts` lists `properties`, `employees` and `settings`. A role is a named set of
  pages, and a user gets the union of their roles' pages. Super Admin gets everything, including pages added later.
- Account management is always available to anyone signed in.
- Enforcement: `requirePage(page)` and `requireSuperAdmin` in `backend/src/middleware/auth.ts` run on **every**
  request, using roles read fresh from the database through the session join.
- Safety rules in `backend/src/routes/users.ts`:
  - A non-Super-Admin with the Employees page can't change Super Admin accounts or their own roles, and can only hand
    out roles whose pages they have themselves.
  - There must always be at least one active Super Admin.
  - You can't disable or delete yourself.

**Frontend side:**
- The browser keeps a copy of the signed-in user in `localStorage` (`src/lib/session.ts`), plus a session-only marker
  cookie, so that closing the browser forgets it.
- `AuthProvider` re-checks with `GET /api/auth/me`. Any 401 signs the user out of the UI.
- The UI only **hides** what a user can't open; the server is the authority.

**Other protections:**
- CSRF: `sameOriginWrites` refuses POST/PUT/PATCH/DELETE from other origins.
- Security headers: `nosniff`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy`, HSTS.
- Uploads: file type checked by both MIME type and extension.
- Leads: field allow-list, depth and size limits, `$`-keys dropped.

## 7. Data flows

**A visitor finds a home**
1. The browser loads `index.html`. On Vercel the home page comes straight from the CDN; other pages go through Express,
   which writes SEO tags into the HTML.
2. `GET /api/listings` and `GET /api/settings` fill `LISTINGS`, `AREAS`, `CONFIG` and the market tables.
3. The concierge filters (`fitsWith`) and scores (`score`) listings in the browser (see
   [FEATURE_DOCUMENTATION.md](FEATURE_DOCUMENTATION.md) §1). No search request goes to the server.
4. Opening a property re-fetches `GET /api/listings/:id`, so a property that was just hidden or sold shows as gone.
5. The visitor books a viewing or contacts the agency. `lead()` in `engine.ts` POSTs the lead to `/api/leads`
   (`keepalive`) and opens WhatsApp with a ready-made message.
6. The server stores the lead and adds the private reference codes of the homes concerned. Then, in the background, it
   emails `LEADS_NOTIFY_EMAIL` (if SMTP is set) and POSTs to `LEAD_WEBHOOK_URL` (if set, with an HMAC signature and 3
   attempts).

**A "Rent & sale" property:** `publicHomes()` in `backend/src/routes/listings.ts` turns one `mode = 'both'` row into
two website homes:
- a **sale** copy with the property's id;
- a **rent** copy with id `<id>:rent`, `home = <id>` and `price = rent`.

Each copy has an `also` field describing the other option. Rent searches therefore match it on its rent, and sale
searches on its price. Links and leads use `homeIdOf()` (the real id).

**Staff add a property with AI**
1. The dashboard uploads each photo (`POST /api/admin/listings/photo`) and gets back Blob URLs.
2. It sends one property at a time to `POST /api/admin/ai-drafts` with the photo URLs and notes.
3. The server re-reads up to 8 photos itself (keeping each request small; Vercel caps request bodies at about 4.4 MB).
4. Claude returns JSON that must match a schema. The server overrides it with what staff entered and with what
   `specs.ts` reads from the notes, validates it as a normal listing, and saves it as a **draft** with a reference code
   (the one given, or the next `ELV-###`).
5. Staff review it and set it **Live**, which clears the AI's "please check" list.

**Settings change:**
1. `PUT /api/admin/settings/areas` runs in one transaction.
2. Renamed areas move their properties to the new name, using a two-step temporary-name swap.
3. Removing an area that still has properties is refused with a 409.
4. The website picks up the change on its next page load.

## 8. External services

| Service | Used for | Configured by | If missing |
|---|---|---|---|
| Supabase Postgres | all data | `DATABASE_URL` (transaction pooler, port 6543) | server won't start; on Vercel the API answers 503 |
| Vercel Blob | listing photos in production | `BLOB_READ_WRITE_TOKEN` | on Vercel, uploads answer 503; elsewhere photos go to `UPLOAD_DIR` |
| Anthropic Claude API | Add with AI | `ANTHROPIC_API_KEY`, `AI_MODEL` | the AI button says it isn't set up (503) |
| SMTP | email per new lead | `SMTP_*`, `MAIL_FROM`, `LEADS_NOTIFY_EMAIL` | email skipped; the lead is still stored |
| Webhook | push leads to a CRM | `LEAD_WEBHOOK_URL`, `LEAD_WEBHOOK_SECRET` | skipped |
| Google Analytics 4 | traffic and lead events, with consent banner | `VITE_GA_MEASUREMENT_ID` (build time) | analytics off (**currently off in production**: the committed `.env.production` leaves it empty) |
| Google Fonts | Cinzel, Cormorant Garamond, Manrope, IBM Plex Mono | `index.html` | system fonts |
| WhatsApp (`wa.me` links) | every contact button | `contact.whatsapp` in Website settings | buttons can't reach the agency |

## 9. Important technical decisions (as evident from the code)

| Decision | Why (from code comments and history) | Trade-off |
|---|---|---|
| **One domain, one Express app** serving website, API, sitemap and SEO HTML | Cookies and CSRF stay simple; crawlers get real content without running JavaScript (`backend/src/routes/seo.ts`) | The SEO HTML in `seo.ts` and the client-side tags in `src/lib/seo.ts` must be kept in step by hand |
| **Vercel serverless, one function** (`api/index.mjs`) wrapping the whole Express app | Moved in Nov 2026 from a server setup (PM2 + nginx, still supported) | Cold starts; per-instance memory (rate limits); migrations don't run automatically; 120 s function limit |
| **Region `bom1`** (Mumbai) | The database is in ap-south-1 (Mumbai); the function previously ran in `iad1` (US) and every query crossed the world | None significant |
| **Raw SQL, no ORM; one idempotent schema script** | Small schema, full control, safe to re-run on every deploy | No migration history or rollbacks; each change must be written idempotently |
| **Supabase used only as Postgres** (RLS on, no policies, no Supabase Auth) | The backend is the only door to the data; public Supabase keys are useless | Supabase features (Auth, Storage, Realtime) are not used |
| **Own session system** (random token, hashed in the database, signed cookie) instead of JWT | Sessions can be revoked instantly (disable account, password change) | One database lookup per request |
| **Roles grant pages**, not fine-grained permissions | The CEO asked for simple "who can open what" | No read-only role: page access means full access to that page |
| **Website values in the database** (`site_settings`), not in code | The CEO asked that business values (contact, areas, market figures) not live in the public Git repository and be editable without a deploy | The site needs the settings API before rendering (12 s timeout) |
| **Matching runs in the browser** over all published listings | Instant results with no server round-trip; ported as-is from the prototype | Every visitor downloads every published listing (113 homes today, fine; will need paging or server-side search at a few thousand) |
| **No router or state library**; `useSyncExternalStore` over a module store | Faithful port of the prototype; fewer dependencies | Concierge code is imperative and global; unusual for React developers |
| **Tailwind without preflight** | Pixel-match with the original page | Browser default styles apply; take care when adding components |
| **AI output is never trusted** | The AI must save typing but never invent | Figures come from `specs.ts` first; prices only if written in the notes; everything ends as a draft that a person approves |
| **Photos re-read on the server for AI** | Vercel's ~4.4 MB request limit broke multi-photo drafts | Extra download time per draft |
| **Price upon request = null price** | Lets such homes be posted and still matched on area, bedrooms and type | Every price display and calculation must handle `null` (done across the code at `331bc10`) |
| **"Rent & sale" = one row, two website homes** | Matched in both rent and sale searches without duplicating data | Website ids can carry a `:rent` suffix; use `homeIdOf()` / `homeIdFrom()` |
