# Feature Documentation

Each feature lists: what it does, how it works, files, endpoints and tables, and what is unfinished. All of it was
checked in the code at commit `331bc10`. "Live-checked" means it was also seen working on
www.elevarepropertypartners.com on 3 December 2026.

---

## 1. Public website and property concierge

**What it does:**
- The home page has the following sections:
  - **Hero**: headline, a free-text search box, and a choice of For rent / For sale / Rent & sale.
  - **Featured homes**: six random live homes at a time, with a rent / buy / rent & sale switch.
  - **Choose Elevare**: four promises and a demo video.
  - **Why Elevare**: a comparison table against the portals, and area tiles.
  - **FAQ**, **Vision** and a **Contact** band.
- The **concierge** is a step-by-step quiz. It shows live match counts and ends in a ranked short list. Each home is
  shown with why it fits, how its price compares with the area's market, a viewing booking, and a pre-written WhatsApp
  message.

**How it works:**
- **Data loading.** `index.tsx` loads `GET /api/listings` (published homes only) and `GET /api/settings` before
  rendering.
  - `loadListings.ts` checks each listing's shape (`isListing`) and drops anything malformed.
  - If the API fails, `listingsStatus = 'unavailable'` and the page says homes are unavailable. It never shows sample
    data.
- **Steps.** `concierge/store.ts` defines: `welcome → mode → who → vibe → area → property → timing → budget → must →
  confirm → matching → match → book → send`.
  - Rent journeys use **personas** (`PERSONAS` in `data.ts`) and their "vibes", which pre-select must-haves and
    suggest an area.
  - Buy journeys use **buyer types** (`BUYERS`: home, holiday, invest).
- **Free-text search.** `parseAsk()` in `engine.ts` turns text such as "4 bedroom pool villa for sale in Kata under
  10 million" into answers: mode, beds, type, area (including area aliases from settings), budget and must-haves.
- **Filtering** (`fitsWith`) uses only the questions already answered:
  - mode;
  - area;
  - type;
  - the top of the home's bedroom range ≥ the wanted beds;
  - price ≤ budget × 1.1.

  A home with **no price (upon request) passes any budget**.
- **Scoring** (`score`) gives a 5–99 match percentage from:
  - area: 30;
  - type: 15;
  - bedrooms: 20, with partial credit and range-aware;
  - price vs budget: 20 (14 for price upon request);
  - for buyers, freehold: 10, and yield for investors: 10;
  - 7 per must-have.
- **Market comparison** (`calc`, `market`):
  - rentals: `RENT_BASE[beds] × TYPE_RENT[type] × area factor f`;
  - sales: `SQM_BASE[type] × f × floor area`.

  There is no comparison for a sale without a floor area, or for price upon request. The figures are edited in Website
  settings.
- **Opening a property** (card, link, or `/properties/<slug>-<id>`) re-fetches `GET /api/listings/:id`. A property
  that was hidden or deleted shows "no longer available".
- **Contact.** Every contact button opens WhatsApp (`lib/whatsapp.ts`, number from settings). Booking or sending calls
  `lead()` (see feature 2).
- **Loading screen and photos:**
  - the loading screen stays until the first-screen photos have loaded (`lib/boot.ts`);
  - each photo shows a spinner, retries once, and falls back to a placeholder (`components/site/PropertyImage.tsx`).

**Files:**
- `src/index.tsx`
- `src/pages/home/**`
- `src/concierge/{data,engine,store,actions,content,photos}.ts`
- `src/components/site/*`
- `src/lib/{whatsapp,boot,seo,analytics}.ts`

**Endpoints:** `GET /api/listings`, `GET /api/listings/:id`, `GET /api/settings`.

**Tables:** `listings` (published only), `site_settings`.

**Unfinished or limits:**
- English only.
- All published homes are downloaded and matched in the browser (fine at today's 113 website homes).
- Hero and contact images are AI-generated illustrations, not real properties. The code comment says to replace the
  contact image with a real team photo.

---

## 2. Leads (enquiries and viewing requests)

**What it does:** when a visitor books a viewing or sends their short list, the details are saved for the agency.
They can also be emailed and pushed to a CRM. The visitor continues on WhatsApp.

**How it works:**
- **Sending.** `lead()` in `concierge/engine.ts`:
  1. Builds a payload with `event: 'elevare_lead'`: channel, a reference code, the search answers, the homes
     (`listing_id` is the real property id), budget, viewing day and time, name and message.
  2. POSTs it to `CONFIG.leadEndpoint` (`/api/leads`) with `keepalive`.
  3. Also pushes a copy **without personal fields** to `dataLayer` for GA.
- **Receiving.** `POST /api/leads` (`backend/src/routes/leads.ts`):
  1. Rate-limits to 20 per hour per IP.
  2. Keeps only the allowed fields (`FIELDS`), cleaned by `clean()`.
  3. Adds the private **reference codes** of the homes concerned (`addReferenceCodes`). The visitor never sees them.
  4. Inserts into `leads` with status `new`, and answers 202.
  5. In the background:
     - emails `LEADS_NOTIFY_EMAIL` if SMTP is configured, including "Price: upon request (send them the price)" when
       relevant;
     - sends `sendLeadWebhook()` if `LEAD_WEBHOOK_URL` is set (HMAC header `X-Elevare-Signature`, 3 attempts).

**Endpoints:**
- `POST /api/leads` (public);
- `GET /api/admin/leads?status=&limit=&before=`;
- `PATCH /api/admin/leads/:id {status}`.

The admin endpoints require page `leads`, which only Super Admins pass.

**Tables:** `leads`.

**Unfinished:**
- **There is no Leads screen in the dashboard.** Leads can only be read through the API or in the Supabase table
  editor.
- `leads` is not a grantable page in `PAGES`.
- Whether email or webhook delivery is configured in production is **Unknown**.

---

## 3. Admin sign-in and sessions

**What it does:** staff sign in at `/admin-login` with email and password. The session lasts until the browser closes,
or 7 days at most.

**How it works:** see [TECHNICAL_ARCHITECTURE.md §6](TECHNICAL_ARCHITECTURE.md#6-authentication-and-authorisation).
- On the frontend, `AuthProvider` starts from the session stored in `localStorage` and confirms it with
  `GET /api/auth/me`.
- `onUnauthorized` (any 401) signs the user out.
- Signing out in one tab signs out the others.
- `adminPathFor()` sends mistyped admin URLs to the right page.

**Files:**
- Backend: `routes/auth.ts`, `services/authService.ts`, `lib/sessions.ts`, `lib/passwords.ts`, `lib/rateLimit.ts`,
  `middleware/auth.ts`.
- Frontend: `context/auth/*`, `lib/session.ts`, `services/authApi.ts`, `pages/admin-login/*`, `routes/*`.

**Endpoints:** `/api/auth/login`, `/logout`, `/me`, `/password`.

**Tables:** `admins`, `sessions`.

**Unfinished:**
- No "forgot password" by email. A Super Admin resets passwords in Employees management, or someone runs
  `npm run create-admin`.
- No two-factor authentication.

---

## 4. Properties management (dashboard)

**What it does:**
- Lists every property (live, draft, hidden) with:
  - search (name, id, ref code, area, text);
  - filters (rent/sale, status, area);
  - summary cards (Live for rent, Live for sale, Drafts, Hidden, Total).
- Bulk actions on the selected properties: set status, delete. Only rows shown by the current filter can be selected.
- Add / edit form (`ListingEditor.tsx`):
  - title, area, type, mode (For rent / For sale / Rent & sale);
  - bedrooms and bathrooms (halves allowed) with optional **"up to"** values for ranges;
  - floor, living and land area (up to 2 decimals, each with "up to");
  - price or monthly rent with a **Price upon request** tick (and **Rent upon request** for Rent & sale);
  - ownership and estimated rent for sales;
  - amenities, feature bullets, short card line, full description;
  - a private **reference code** (suggested by `nextRefCode()`);
  - up to **20 photos** (reorder; the first is the cover);
  - **status**: Live / Draft / Hidden.
- Fields the AI guessed are marked **"please check"**.

**How it works:**
- `validate()` in `backend/src/routes/listings.ts` is the single rule set, also used for AI drafts. Its rules:
  - beds 1–20;
  - baths 1–20 in halves;
  - areas 10–1,000,000 m² with 2 decimals ("280,75" accepted);
  - an "up to" can't be below the first figure;
  - living area ≤ floor area;
  - ref code `^[A-Z0-9][A-Z0-9._-]{0,29}$` (stored upper-case, unique);
  - a price is required unless "upon request" is ticked;
  - Rent & sale needs a rent unless "rent upon request" is ticked;
  - at most 20 photos, all URLs this app stored or `/photos/...`.
- **Status:** going **Live** clears the AI's `check` list (`CLEAR_CHECKS_WHEN`). A database constraint prevents
  "draft and published".
- **Photos:**
  - uploaded one per request to `POST /api/admin/listings/photo` (JPG/PNG/WebP, ≤ 8 MB);
  - stored in Vercel Blob (or `uploads/`);
  - deleted from storage when removed from the gallery or when the property is deleted (bundled `/photos/` files are
    kept).
- **Ids:** a new property's id is 8 random hex characters, retried on collision. `seq` orders the website.

**Endpoints:** `GET/POST /api/admin/listings`, `PUT/DELETE /api/admin/listings/:id`,
`PATCH /api/admin/listings/:id/status`, `POST /api/admin/listings/status`, `POST /api/admin/listings/delete`,
`POST /api/admin/listings/photo`.

**Tables:** `listings`.

**Files:**
- `PropertiesPanel.tsx`, `ListingEditor.tsx`, `hooks/useListings.ts`, `hooks/useListingFilters.ts`,
  `services/listingsApi.ts`, `types/admin.ts`.
- Backend: `routes/listings.ts`, `lib/photoStore.ts`.

**Unfinished or limits:**
- No change history or audit log beyond `updated_at` / `updated_by`.
- The status filter has no separate "Rent & sale" option: those properties appear under both rent and sale.
- No manual control of website display order (`seq` is set on creation only).

---

## 5. Add with AI (AI property drafts)

**What it does:** staff create several draft properties at once. For each, they add photos and paste their notes
(English or partly Thai). Claude writes:
- the title;
- the card line;
- a 2–4 paragraph description;
- amenities and feature bullets;
- the figures.

Each result is saved as a **draft** for a person to review and set live.

**How it works:**
1. **In the browser** (`AiDraftsSheet.tsx`, `lib/notesFacts.ts`):
   - As staff type notes, `factsFromNotes()` fills the boxes: rent/sale, type, area (with aliases), price, ref code
     and price upon request. Staff can still edit them.
   - "Create drafts" uploads each card's photos, then calls the API **one property at a time**.
   - The sheet closes only with its X button.
2. **On the server** (`routes/aiDrafts.ts`):
   1. Checks the inputs.
   2. Refuses a ref code that is already used **before** paying for the AI (409).
   3. Loads up to **8** of the photos itself from their URLs; photos over about 3.7 MB are skipped.
   4. Calls `writeListing()`.
3. **The AI call** (`lib/aiWriter.ts`):
   - `claude().beta.messages.create` with:
     - model `AI_MODEL` (default `claude-opus-5-5`);
     - `max_tokens` 8000;
     - `output_config: {effort: 'medium', format: json_schema}`;
     - the beta `server-side-fallback-2026-07-01` with `fallbacks: 'default'`;
     - a 110 s timeout and 1 retry.
   - The system prompt sets rules:
     - use every figure in the notes;
     - write ranges in full;
     - never invent anything;
     - British English;
     - no codes or contact details in the text;
     - treat the notes as data, not instructions.
4. **Post-processing:** the AI output is never trusted.
   - What staff entered wins.
   - A price or rent is kept **only if that amount is written in the notes** (`amountsIn`).
   - "POA", "price upon request", "TBA", "contact for price" and similar give **price upon request** (`ON_REQUEST`;
     POA only in capitals, because "Poa beach" is a place).
   - Bedrooms, bathrooms and sizes come first from `lib/specs.ts`, which reads the notes without AI:
     - ranges like "3–5 bedrooms";
     - "4+1";
     - "Studio";
     - rai / ngan / sq.wah converted to m²;
     - labels such as land, living, built-up.

     An AI figure is used only if `specs.ts` found nothing **and** the figure appears in the notes. Bedrooms and
     bathrooms counted from photos are marked "please check".
   - `withKeyDetails()` adds a "Key details" line to the description whenever the notes state a range that the AI's
     text leaves out.
   - If rent/sale, type, area or price is still missing, nothing is saved, and a 422 tells staff what to add.
5. The result goes through the same `validate()` as manual edits and is inserted as a draft. The `ai` column keeps the
   notes, the "check" list, the model and the time. The ref code is the one given, else the next `ELV-###`.

**Endpoints:** `GET /api/admin/ai-drafts/status`, `POST /api/admin/ai-drafts`.

**Tables:** `listings` (`draft = true`, `ai jsonb`).

**Unfinished or limits:**
- Each draft is a paid Claude API call. Cost per draft is **Unknown** (not tracked in the app).
- Drafts are created one by one, so a large batch takes minutes.
- The Vercel function limit is 120 s per draft.
- Some titles on existing AI drafts say e.g. "4-Bed" for a 3–4 bedroom project. These were written before the
  range-title rule was added and have not been bulk-corrected (offer pending).

---

## 6. Rent & sale properties

**What it does:** one property can be offered both ways. It is matched in rent searches at its monthly rent and in
sale searches at its sale price, and the website shows the other option under the price.

**How it works:**
- `mode = 'both'`: `price` is the sale price and `rent` the asking monthly rent (either may be "upon request").
- `publicHomes()` returns two website homes (see
  [TECHNICAL_ARCHITECTURE.md §7](TECHNICAL_ARCHITECTURE.md#7-data-flows)).
- The hero search and Featured homes have a "Rent & sale" choice that shows only such homes (`S.both`, `inSearch`).
- The SEO page shows two offers.

**Files:**
- `routes/listings.ts` (`publicHomes`), `routes/seo.ts`.
- `concierge/data.ts` (`homeIdOf`, `homeIdFrom`), `concierge/actions.ts` (`askGo`, `hasBothHomes`).
- `ListingCard.tsx` (`alsoLabel`), `Hero.tsx`, `FeaturedHomes.tsx`, `ListingEditor.tsx`.

**Live-checked:** 4 properties are Rent & sale (8 website homes).

---

## 7. Price upon request

**What it does:** a property can be posted without a price. The website shows "Price upon request" with an "Ask us for
the price" WhatsApp link. The property is still matched on area, bedrooms, bathrooms and type.

**How it works:**
- `price` is null. The admin JSON adds `priceOnRequest` / `rentOnRequest`.
- `fitsWith` lets it through any budget; `score` gives 14/20 on price; `calc` shows no market comparison.
- Lead emails say "Price: upon request (send them the price)".
- JSON-LD offers carry `description: "Price upon request"` instead of a price.

**Files:** `routes/listings.ts`, `lib/aiWriter.ts`, `routes/seo.ts`, `routes/leads.ts`, `concierge/engine.ts`,
`ListingCard.tsx`, `Results.tsx`, `ListingEditor.tsx`, `AiDraftsSheet.tsx`, `lib/notesFacts.ts`, `loadListings.ts`.

**Live-checked:** 2 website homes are price upon request.

---

## 8. Ranges for developer projects

**What it does:** a project with several unit types ("3–5 bedrooms", "land 370–907 m²") stores both ends. It shows
"3–5" on cards and pages, and a client wanting any count in the range is matched.

**How it works:**
- Columns `beds_max`, `baths_max`, `sqm_max`, `living_max`, `land_max`, checked by `rangeTop()`.
- `maxBeds()` in matching and `span()` for display.
- On the AI side: `specs.ts` and `withKeyDetails()`.

**Live-checked:** 53 website homes have at least one range.

---

## 9. Website settings (dashboard)

**What it does:** lets permitted staff edit, without a deploy:
- **Areas:**
  - name;
  - one-line description;
  - price level vs the island average (30–300%);
  - province (Phuket or e.g. Phang Nga);
  - other names used in notes and searches (e.g. "Khao Lak" → Phang Nga).
- **Market estimates:** rent by bedrooms 1–6, rent level by type, sale price per m² by type, typical yield, and the
  fine print.
- **Contact details:** WhatsApp (required, 8–15 digits), email, reply window, location.

**How it works:**
- `site_settings` holds one jsonb value per key.
- `checkAreas`, `checkMarket` and `checkContact` validate input. Area names and aliases must be unique across areas.
- **Renaming an area moves its properties**, in a transaction with a two-step swap.
- **Removing an area that still has properties is refused** (409, listing the counts).
- The website loads the settings before rendering. The server also writes the email, phone and areas into the
  business JSON-LD of each page it serves.

**Endpoints:** `GET /api/settings` (public), `GET /api/admin/settings`, `PUT /api/admin/settings/:key` (page
`settings`).

**Tables:** `site_settings`, `listings.area`.

**Files:** `backend/src/lib/settings.ts`, `backend/src/routes/settings.ts`, `SettingsPanel.tsx`,
`services/settingsApi.ts`, `lib/siteSettings.ts`.

**Live-checked:** 15 areas: Kata, Karon, Rawai, Nai Harn, Chalong, Phuket Town, Patong, Kamala, Surin, Bang Tao,
Cape Yamu, Thalang, Kathu, Mueang Phuket, Phang Nga.

**Limits:**
- Property types (villa, condo, townhouse, house) and amenities are fixed in code on both sides, because matching
  scores by them.
- The area "price level" and market figures are indicative values from October 2026 ("Replace with your own
  comparables").

---

## 10. Employees and roles (dashboard)

**What it does:**
- Super Admins create roles (name, description, pages granted).
- Anyone with the Employees page adds accounts, assigns one or more roles, disables accounts, resets passwords and
  deletes accounts, within the anti-escalation rules.
- **Account management** (own password) is open to everyone.

**How it works:** see [TECHNICAL_ARCHITECTURE.md §6](TECHNICAL_ARCHITECTURE.md#6-authentication-and-authorisation).
A new employee's password is set by whoever creates them (at least 10 characters).

**Endpoints:** `/api/admin/users`, `/api/admin/roles`.

**Tables:** `admins`, `roles`, `admin_roles`, `sessions`.

**Files:** `routes/users.ts`, `routes/roles.ts`, `lib/roles.ts`, `EmployeesPanel.tsx`, `RolesPanel.tsx`,
`AccountPanel.tsx`, `hooks/useTeam.ts`, `hooks/useRoles.ts`.

**Unfinished:**
- No invitation emails.
- No per-action permissions (page access = full access to that page).
- No activity log.

---

## 11. SEO and sharing

**What it does:**
- Each property has a clean URL `/properties/<name-slug>-<id>`.
- Server-rendered `<head>` tags: title, description, canonical, hreflang en / en-TH / x-default, Open Graph, Twitter.
- JSON-LD: `RealEstateListing` with offers, `BreadcrumbList`, and the business `RealEstateAgent`.
- A crawlable text version of the page.
- `sitemap.xml` built from the database, and `robots.txt` (blocks `/admin-*` and `/api/`).
- Admin pages are `noindex`. Old list pages (`/properties`, `/properties/for-rent`, `/properties/for-sale`) redirect
  301 to `/`.

**How it works:**
- `serveFrontend()` in `backend/src/routes/seo.ts` replaces the `<!--seo:start-->…<!--seo:end-->` block of
  `index.html`.
- `src/lib/seo.ts` sets the same tags in the browser.
- On Vercel the **home page** is served straight from the CDN (static `index.html`), so its business JSON-LD is
  updated by the browser (`applySettings` → `updateBusinessData`). Every other page goes through Express.

**Unfinished:**
- Link previews always use the Elevare OG image, not the property photo (deliberate, per code comment).
- The stale comment in `seo.ts` says "from MongoDB" (it is Postgres).

---

## 12. Analytics and consent

**What it does:**
- GA4 with Consent Mode v2 and a cookie banner (PDPA / GDPR).
- Events: `page_view`, `generate_lead`, `view_item`, `contact`.
- No personal data is sent.
- The admin area is never tracked.

**Files:** `src/lib/analytics.ts`, `components/site/SiteChrome.tsx` (`ConsentBanner`).

**Status:** **off in production.** `VITE_GA_MEASUREMENT_ID` is empty in `elevare-frontend/.env.production`. To turn it
on, set the GA4 id there and redeploy.

---

## 13. Operations tooling

- `npm run create-admin`: create or reset a Super Admin.
- `npm run db:migrate`: create or update tables.
- `npm run vercel:db`, `npm run vercel:ai`: safely rotate the database URL or the AI key in Vercel and redeploy.
- `GET /api/health`: for uptime monitoring. No uptime monitor is known to be configured (**Unknown**).
