# Development Roadmap

Recommended order of work for Russell, based on the state at commit `331bc10` (3 December 2026). Priorities are a
recommendation; the CEO sets the final order. Effort estimates are rough.

## Phase 0: First week (access, safety, orientation)

| # | Task | Why | Effort |
|---|---|---|---|
| 0.1 | Get access to: the GitHub repository, Vercel team **Project Sam**, the **Elevare** Supabase project, the Anthropic Console (API key owner), the domain registrar and DNS, and the dashboard (a Super Admin account) | You can't deploy, migrate or rotate secrets without them | – |
| 0.2 | Set up a **separate development database** (local Postgres or a new Supabase project) and run the project locally ([SETUP_AND_DEPLOYMENT.md](SETUP_AND_DEPLOYMENT.md)) | The dev server migrates on start; never point it at production | ½ day |
| 0.3 | In Vercel, write down the production environment variable **names** and confirm `SMTP_*` / `LEADS_NOTIFY_EMAIL` / `LEAD_WEBHOOK_URL` | Decides whether anyone is notified of new leads | 1 h |
| 0.4 | Confirm the Supabase plan and backup retention; take a `pg_dump` of production and store it safely | Recovery | 1 h |
| 0.5 | Find out which Vercel account owns the **Blob store**. Plan to move it into Project Sam if it isn't there | Photos depend on it | 1 h |
| 0.6 | Check whether Preview deployments use the production `DATABASE_URL`; if so, give Preview its own database or turn previews off | Avoid test data in production | 1 h |

## Phase 1: Business-critical gaps (next 2–3 weeks)

| # | Task | Notes | Effort |
|---|---|---|---|
| 1.1 | **Leads page in the dashboard** | Add `leads` to `PAGES` (`backend/src/lib/roles.ts`) and `PageKey` (`types/admin.ts`); new `LeadsPanel` using the existing `GET/PATCH /api/admin/leads` (list, filter by status, mark contacted or closed, show the property and its ref code) | 2–3 days |
| 1.2 | Turn on lead email (SMTP) and/or the CRM webhook, if not already on | Configuration only; `verifyMailer()` logs the result at start | ½ day |
| 1.3 | Decide on the open data items with the CEO: bulk-fix old AI titles on range projects (prepare the list first), check ELV-071's land area | Small scripts or dashboard edits | ½ day |
| 1.4 | Remove the old Vercel project (after 0.5), so only one copy of the site deploys | Needs CEO approval | 1 h |
| 1.5 | Fix the backend lint error (`aiWriter.ts:430`) and update the out-of-date READMEs and comments listed in [PROJECT_PROGRESS.md §4](PROJECT_PROGRESS.md#4-known-bugs-and-technical-limitations) | Housekeeping | 1 h |

## Phase 2: Engineering foundations (next 1–2 months)

| # | Task | Notes | Effort |
|---|---|---|---|
| 2.1 | **Automated tests** | Start with the backend, the most valuable part: `validate()` in `routes/listings.ts`, `specsIn()` in `lib/specs.ts` (many real-world note formats), `writeListing()` post-processing with a mocked Claude client, roles and anti-escalation in `routes/users.ts`, `publicHomes()`. Use Node's built-in test runner or Vitest against a throwaway Postgres. Then matching (`score`, `fitsWith`, `parseAsk`) in the frontend | 3–5 days |
| 2.2 | **CI** (GitHub Actions): `npm ci`, lint, type-check, tests on every push and pull request | Protects `main`, which auto-deploys | ½ day |
| 2.3 | **Shared rate limiting** for serverless (a Postgres table or a hosted store) instead of in-memory counters | Makes the login and lead limits real on Vercel | 1 day |
| 2.4 | **Migration discipline:** run `db:migrate` from CI before deploy, or as a documented release step; consider numbered migrations if schema changes become frequent | Today it's manual | 1 day |
| 2.5 | Single source for shared lists (amenities, types, pages, "on request" wording), for example a small `shared/` module both apps import, or a generated JSON | Removes hand-synced duplication | 1–2 days |
| 2.6 | Photo backup (periodic copy of the Blob store) | No backup today | ½ day |
| 2.7 | Uptime monitoring on `/api/health` and error alerting (Vercel log drains or a service such as Sentry) | Nothing is monitored today (Unknown) | ½ day |

## Phase 3: Product improvements (as the business asks)

| Idea | Notes |
|---|---|
| Turn on GA4 (`VITE_GA_MEASUREMENT_ID`) and mark `generate_lead` as a key event | Consent banner already built |
| Real photography for the hero and contact band | Replace files in `elevare-frontend/public/hero/` and `public/contact/` |
| Property display order control in the dashboard | `listings.seq` exists; add drag-and-drop or "move up / down" |
| Password reset by email, two-factor sign-in for Super Admins | Needs SMTP |
| Activity log (who changed which property or setting, and what) | New table; write from the routes |
| Thai (or other) language version | Big change: the concierge copy lives in `engine.ts`, `data.ts`, `content.ts` and components |
| Server-side search and paging | Only needed at a few thousand homes |
| AI cost tracking | Store `usage` from the Claude response in `listings.ai` |
| More dashboard analytics (leads per property, per area) | After 1.1 |

## Rules to keep while working

- Never commit secrets. `.env`, `.env.local`, `.vercel` and `backend/backups/` are git-ignored; keep it that way.
- Never print or paste `DATABASE_URL` or API keys into tickets, chats or logs.
- Supabase: work only in the **Elevare** project. Do not touch the Guardian Care projects in the same organisation.
- Do not push to the `old-website` remote (`elevare-saas/elevare-website`).
- `main` deploys to production automatically: use branches and pull requests for anything non-trivial.
- Schema changes must be idempotent and applied to production with `npm run db:migrate` **before** the code that needs
  them is deployed.
- The business is in **Phuket** (and Phang Nga). Keep areas, copy and examples there.
