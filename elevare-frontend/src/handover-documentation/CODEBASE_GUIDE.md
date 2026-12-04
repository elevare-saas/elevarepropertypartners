# Codebase Guide

Covers commit `331bc10`. The repository has 184 tracked files and about 14,000 lines of TypeScript (backend about
3,750, frontend about 10,150).

## 1. Repository layout

```
/                              repository root (GitHub: elevare-saas/elevarepropertypartners, branch main)
├─ package.json                root scripts: install:all, build, start, create-admin, pm2:*, vercel:db, vercel:ai
├─ vercel.json                 Vercel build, region bom1, one function, rewrites, asset caching
├─ .vercelignore / .gitignore  never upload or commit .env, .env.local, dist, node_modules, uploads, backups
├─ ecosystem.config.cjs        PM2 config (only for the plain-server deployment)
├─ api/index.mjs               the Vercel function: wraps backend/dist's Express app
├─ deploy/
│  ├─ nginx.conf               nginx site for the plain-server deployment (HTTPS, www redirect)
│  ├─ vercel-db.mjs            npm run vercel:db: test DATABASE_URL, save it in Vercel, redeploy, check health
│  ├─ vercel-ai.mjs            npm run vercel:ai: test ANTHROPIC_API_KEY, save it in Vercel, redeploy
│  └─ og-image.html            source page used to make the social-share image (public/og/)
├─ backend/                    the API (Node + Express + TypeScript), compiled to backend/dist
└─ elevare-frontend/           the website and dashboard (React + Vite), built to elevare-frontend/dist
```

Two remotes exist locally: `origin` (this repository) and `old-website` (`elevare-saas/elevare-website`, the
predecessor). **Do not push to `old-website`.**

## 2. Backend (`backend/src/`)

| File | Responsibility | Key exports and functions |
|---|---|---|
| `server.ts` | Long-running entry: connect + migrate, seed, verify SMTP, listen, graceful shutdown | `main()` |
| `app.ts` | Builds the Express app (no side effects, so tests and `api/index.mjs` can import it) | `createApp()` |
| `config/env.ts` | Reads and validates every environment variable; exits listing all problems | `env` |
| `db/pg.ts` | Pool, row types, schema, migration, connection-error explanations | `pool`, `query`, `one`, `LISTING_COLS`, `SCHEMA`, `migrate`, `connectDb`, `pingDb`, `explainDbError`, `ListingRow` |
| `db/seed.ts` | First start only: 19 sample listings (`seed-listings.json`), first Super Admin | `seedListings`, `ensureFirstAdmin` |
| `middleware/auth.ts` | Session cookie → `req.user`; access guards | `loadUser`, `requireLogin`, `requirePage`, `requireSuperAdmin` |
| `middleware/security.ts` | CORS, CSRF same-origin check, security headers | `corsPolicy`, `sameOriginWrites`, `securityHeaders` |
| `middleware/errors.ts` | Request log, JSON 404, error handler (400 bad JSON, 413 too large, 500) | |
| `lib/roles.ts` | Grantable dashboard pages and the user shape | `PAGES`, `toUser`, `canAccess`, `adminSelect`, `loadUser` |
| `lib/sessions.ts` | Create, end and look up sessions | `startSession`, `endSession`, `endAllSessions`, `sessionForToken` |
| `lib/passwords.ts` | bcrypt and the password rule (≥ 10 characters) | `hashPassword`, `checkPassword`, `passwordProblem` |
| `lib/rateLimit.ts` | In-memory fixed-window limiters | `loginLimiter`, `leadLimiter` |
| `lib/photoStore.ts` | Save, read and delete photos (Vercel Blob or `UPLOAD_DIR`); URL checks | `savePhoto`, `readPhoto`, `deletePhoto`, `isValidPhoto`, `canStorePhotos` |
| `lib/settings.ts` | Website settings: types, defaults, load, validation | `TYPES`, `DEFAULTS`, `seedSettings`, `getSettings`, `getAreas`, `placeIn`, `checkAreas`, `checkMarket`, `checkContact` |
| `lib/specs.ts` | Reads bedrooms, bathrooms and floor/living/land area (single values or ranges, rai/ngan/sq.wah) from free-text notes **without AI**; writes the "Key details" line | `specsIn`, `figuresIn`, `specLines`, `withKeyDetails` |
| `lib/aiWriter.ts` | Builds the Claude prompt and JSON schema, calls the API, cleans and overrides the answer | `writeListing`, `aiEnabled`, `AiError`, `ON_REQUEST`, `amountsIn`, `CHECKABLE` |
| `lib/mailer.ts` | SMTP through nodemailer (off when `SMTP_HOST` is empty) | `sendMail`, `verifyMailer` |
| `lib/webhook.ts` | Lead webhook with HMAC signature and retries | `sendLeadWebhook` |
| `lib/logger.ts` | Levelled console logger (`LOG_LEVEL`) | `log` |
| `services/authService.ts` | Credential check with even timing | `verifyCredentials`, `normalizeEmail` |
| `routes/health.ts` | `GET /api/health` | |
| `routes/auth.ts` | Login, logout, me, password change | |
| `routes/listings.ts` | Public and admin listing endpoints, validation, photo upload | `validate`, `insertListing`, `toListing`, `toAdmin`, `publicHomes`, `AMENITIES`, `MAX_PHOTOS` (20) |
| `routes/aiDrafts.ts` | Add with AI endpoint | `MAX_AI_IMAGES` (8) |
| `routes/leads.ts` | Public lead intake, admin lead list and status | `publicLeads`, `adminLeads` |
| `routes/users.ts` | Employees CRUD with anti-escalation rules | `usersRouter` |
| `routes/roles.ts` | Roles CRUD | `rolesRouter` |
| `routes/settings.ts` | Public and admin settings; area rename and remove logic | `publicSettings`, `adminSettings` |
| `routes/seo.ts` | `sitemap.xml`; serves the built website with per-page head tags, JSON-LD and crawlable HTML | `seoRouter`, `serveFrontend` |
| `scripts/migrate.ts` | `npm run db:migrate` | |
| `scripts/create-admin.ts` | `npm run create-admin -- <email> "<password>"`: create or reset a Super Admin | |

The backend is ESM (`"type": "module"`). Imports end in `.js`, even for `.ts` files, as `tsc` NodeNext resolution
requires.

## 3. Frontend (`elevare-frontend/src/`)

The frontend's own README ([elevare-frontend/README.md](../../README.md)) has a good file-by-file tree; this section
picks out what matters most.

### Entry and routing
- `index.tsx`: decides the page from the URL:
  - admin paths go to `routes/AdminRoutes.tsx`;
  - `/` goes to `pages/home/HomePage.tsx`;
  - `/properties/<slug>-<id>` fetches and opens that property;
  - anything else goes to `pages/not-found/NotFoundPage.tsx`.

  It loads listings and settings first and closes the loading screen.
- `routes/paths.ts`: `PATHS` and `adminPathFor()`, which forgives mistyped admin URLs (`/admin`, `/admin_login`, …).
- `routes/guards.tsx`: `RequireAuth` and `GuestOnly`.

### Concierge: the public site's brain (`concierge/`)
| File | What's in it |
|---|---|
| `data.ts` | Types (`Listing`, `Area`, `Persona`), the shared mutable data (`LISTINGS`, `AREAS`, `CONFIG`, `RENT_BASE`, `TYPE_RENT`, `SQM_BASE`), labels (`TYPES`, `AMEN`), personas and buyer types, helpers `POA`, `span()`, `maxBeds()`, `homeIdOf()`, `homeIdFrom()`, `placeOf()`, `provinceOf()` |
| `engine.ts` (925 lines) | `inSearch`, `fitsWith`, `pool` (hard filters); `score` and `ranked` (ranking); `calc` and `market` (vs-market comparison); `parseAsk` (free text → answers); `VOCAB` (typeahead); `articulate` (summary of the search); `buildMessage` (WhatsApp text); `lead()` (POST to `/api/leads`) |
| `store.ts` | `S` (the search state), `cur` (step), `trail`, `useStore()`, `render()` and `update()` signals |
| `actions.ts` | What every click does: `chooseMode`, `chooseArea`, `stepBeds`, `toggleMust`, `openListing`, `fetchAndOpenListing`, `askGo` (hero search), … |
| `content.ts` | Home page FAQ text |
| `photos.ts` / `photos.json` | Photo helper; credits for the bundled Wikimedia photos in `public/photos/` (their licences require them) |

### Public pages and components
- `pages/home/HomePage.tsx`: landing page, then the concierge flow. Keeps the URL and SEO tags in step with the
  property on screen.
- `pages/home/components/`:
  - `Quiz.tsx`: the question steps;
  - `Results.tsx`: matching animation, property view, compare, viewing booking, WhatsApp send;
  - `LivePanel.tsx`: the live match count;
  - `Stage.tsx`: switches between screens;
  - `ui.tsx`: shared pieces;
  - `Typeahead.tsx`.
- `pages/home/components/landing/`:
  - `Hero.tsx`: search box and For rent / For sale / Rent & sale;
  - `FeaturedHomes.tsx`;
  - `Highlights.tsx`: Choose, Why, Vision and Contact bands;
  - `Compare.tsx`: Elevare vs portals;
  - `Areas.tsx`: area tiles;
  - `Faq.tsx`;
  - `parts.tsx`.
- `components/site/`:
  - `ListingCard.tsx`;
  - `PropertyImage.tsx`: spinner, one retry, placeholder;
  - `Gallery.tsx`;
  - `SiteChrome.tsx`: header, footer, cookie banner.
- `lib/seo.ts`: per-page head tags in the browser, `listingPath()`, `idFromPath()`.
- `lib/analytics.ts`: GA4 with Consent Mode v2.
- `lib/whatsapp.ts`: `whatsappUrl(text)`.
- `lib/boot.ts`: the loading screen.

### Admin dashboard
| File | What it does |
|---|---|
| `pages/admin-login/AdminLoginPage.tsx` | Sign-in form |
| `pages/admin-dashboard/AdminDashboardPage.tsx` | Sidebar with sections (`?section=`): Properties management, Employees management, Website settings, Account management; each shown only if the user has the page |
| `components/PropertiesPanel.tsx` | List, search, filters, summary cards, multi-select, bulk status and delete |
| `components/ListingEditor.tsx` (726 lines) | Add or edit form: status (Live / Draft / Hidden), mode (For rent / For sale / Rent & sale), ranges ("up to" boxes), Price upon request ticks, photo gallery (upload, reorder, cover first, up to 20), "please check" marks from the AI, `nextRefCode()` |
| `components/AiDraftsSheet.tsx` | Add with AI: several property cards; notes auto-fill the boxes (`lib/notesFacts.ts`); uploads photos, then calls the AI one property at a time; closes only by its X button (`stayOpen`) |
| `components/SettingsPanel.tsx` | Website settings: areas (name, description, price level, province, other names), market figures, contact details |
| `components/EmployeesPanel.tsx`, `RolesPanel.tsx` | Accounts and roles |
| `components/AccountPanel.tsx` | Change own password |
| `hooks/useListings.ts`, `useListingFilters.ts`, `useTeam.ts`, `useRoles.ts` | Data and actions for the panels |
| `components/admin/kit.tsx` | Admin UI kit: `Btn`, `Field`, `Input`, `Select`, `Card`, `Alert`, `Badge`, `Sheet` |
| `services/*Api.ts` | Typed API calls (`listingsApi`, `aiDraftsApi`, `usersApi`, `rolesApi`, `settingsApi`, `authApi`) |
| `types/admin.ts` | Mirrors the backend's JSON shapes (`AdminListing`, `ListingInput`, `AdminUser`, `PageKey`, `statusOf()`) |
| `lib/notesFacts.ts` | Reads mode, type, area, price, ref code and "price upon request" from typed notes |
| `context/`, `hooks/` | Auth, router and toast providers; `useQuery`, `useMutation`, `useLatest`, `useDocument*` |

## 4. How the main features are wired (short version)

See [FEATURE_DOCUMENTATION.md](FEATURE_DOCUMENTATION.md) for detail.

| Feature | Frontend | Backend | Tables |
|---|---|---|---|
| Browse and match homes | `concierge/*`, `pages/home/*` | `GET /api/listings`, `GET /api/listings/:id` | `listings` |
| Leads | `engine.ts → lead()` | `routes/leads.ts`, `lib/mailer.ts`, `lib/webhook.ts` | `leads` |
| Property management | `PropertiesPanel`, `ListingEditor` | `routes/listings.ts`, `lib/photoStore.ts` | `listings` |
| Add with AI | `AiDraftsSheet`, `lib/notesFacts.ts` | `routes/aiDrafts.ts`, `lib/aiWriter.ts`, `lib/specs.ts` | `listings` (`ai`, `draft`) |
| Website settings | `SettingsPanel`, `lib/siteSettings.ts` | `routes/settings.ts`, `lib/settings.ts` | `site_settings`, `listings.area` |
| Employees and roles | `EmployeesPanel`, `RolesPanel` | `routes/users.ts`, `routes/roles.ts`, `lib/roles.ts` | `admins`, `roles`, `admin_roles` |
| Sign-in | `AuthProvider`, `lib/session.ts` | `routes/auth.ts`, `lib/sessions.ts` | `sessions`, `admins` |
| SEO | `lib/seo.ts`, `index.html` | `routes/seo.ts` | `listings`, `site_settings` |

## 5. Conventions

- **TypeScript strict** on both sides.
  - Frontend imports use the `@/` alias for `src/`.
  - Backend imports end in `.js`.
- **Formatting:** Prettier (`.prettierrc.json` in each app); single quotes, no bracket spacing, about 120 columns.
- **Lint:** `npm run lint` in each app (ESLint + `tsc`). See [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for the one
  current backend lint error.
- **Comments** explain *why* and describe behaviour in plain words; most files start with a header comment.
- **Errors** are user-facing messages in British English, written for non-technical staff.
- **Rules that must match on both sides**, kept in step by hand:

  | Rule | Backend | Frontend |
  |---|---|---|
  | Amenity keys | `AMENITIES` in `routes/listings.ts`, `AMENITY_LABEL` in `lib/aiWriter.ts` | `AMEN` in `concierge/data.ts` |
  | Property types | `TYPES` in `lib/settings.ts` | `TYPES` in `concierge/data.ts`, `PropType` |
  | Dashboard pages | `PAGES` in `lib/roles.ts` | `PageKey` in `types/admin.ts` and the sidebar |
  | SEO tags | `routes/seo.ts` | `lib/seo.ts` |
  | "Price upon request" wording | `ON_REQUEST` in `lib/aiWriter.ts` | `onRequestIn` in `lib/notesFacts.ts` |

- **Adding a dashboard page:**
  1. Add it to `PAGES` (backend) and `PageKey` (frontend).
  2. Guard its routes with `requirePage('<key>')`.
  3. Add a section in `AdminDashboardPage.tsx`.
- **Adding a listing column:**
  1. Add an idempotent `alter table … add column if not exists` to `SCHEMA` in `db/pg.ts`.
  2. Update `ListingRow`, `LISTING_COLS`, `validate()`, `values()` and both SQL statements in `routes/listings.ts`
     (watch the `$n` positions), `toListing` / `toAdmin`.
  3. Update the frontend `Listing` / `AdminListing` / `ListingInput` types and the editor.
  4. Run `npm run db:migrate` against production **before** deploying the code.

## 6. Dependencies worth knowing

**Backend:**

| Package | Used for |
|---|---|
| `express` 5 | async errors reach the error handler automatically |
| `pg` | database |
| `cookie-parser` | signed cookies |
| `cors` | CORS |
| `bcryptjs` | password hashing |
| `multer` | uploads (memory storage) |
| `@vercel/blob` | photo storage |
| `nodemailer` | email |
| `@anthropic-ai/sdk` ^1.12 | Claude (uses `beta.messages.create` with structured JSON output and the server-side fallback beta) |

Dev: `tsx` (dev server), `typescript` ~5.9, ESLint 10, Prettier.

**Frontend:** runtime is only `react` and `react-dom` 19. Build: `vite` 7, `@vitejs/plugin-react`,
`@tailwindcss/vite` / `tailwindcss` 4, TypeScript, ESLint 9, Prettier.

There is a `bun.lock` as well as `package-lock.json` in the frontend. Production installs use **npm** (`npm ci`, see
`vercel.json`).
