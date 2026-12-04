# Handover Summary

**For:** the CEO and Russell · **Date:** 3 December 2026 · **Code version:** commit `331bc10` on `main`

## What has been built

A complete website and back-office for Elevare Property Partners (Phuket and Phang Nga):

- **Public website** (www.elevarepropertypartners.com):
  - Visitors answer a few questions or type what they want ("4 bedroom pool villa for sale in Kata under 10 million").
  - They get a ranked short list of real homes, each with the reason it fits and how its price compares with the
    area.
  - They contact the agency on **WhatsApp**, and each enquiry is also saved.
- **Admin dashboard** (`/admin-dashboard`). Staff:
  - add and edit properties with up to 20 photos;
  - move properties between **Live**, **Draft** and **Hidden** at any time;
  - create drafts **with AI** from photos and short notes;
  - manage employees and their access;
  - edit website settings (areas, market figures, contact details) without a developer.
- **Recent additions:**
  - separate living area;
  - decimal sizes;
  - ranges for developer projects ("3–5 bedrooms");
  - properties offered for **rent and sale**;
  - **Price upon request** properties that are still matched to clients.

## What is working (checked on 3 December 2026)

- The live site and database are up (`/api/health` reports the database up).
- 109 properties are live and appear on the website as 113 homes:
  - 4 Rent & sale properties appear twice, once as a rental and once as a sale;
  - 2 are Price upon request;
  - 53 have ranges.
- There are 15 areas, including Phang Nga, Thalang, Kathu and Mueang Phuket.
- The bare domain redirects to www.
- The code compiles. One minor style warning in the backend makes `npm run lint` fail; it doesn't affect the site.

## What remains

1. **There is no Leads screen in the dashboard.** Enquiries are saved in the database but can't be viewed in the
   dashboard. Whether they are also emailed to staff is **unknown**: check the Vercel settings.
2. **No automated tests or CI.** Testing so far was manual.
3. **Infrastructure tidy-up:**
   - an old copy of the site still runs on a previous Vercel account;
   - photo storage may still belong to that account;
   - photos have no backup;
   - the database backup plan should be confirmed.
4. **Small data items for the CEO to decide:** fixing older AI titles on range projects; checking ELV-071's land area.
5. **Nice-to-haves:**
   - Google Analytics (built, switched off);
   - real photos for the hero and contact sections;
   - password reset by email;
   - an activity log.

## What Russell should do first

1. Get the access listed below, and a Super Admin account on the dashboard.
2. Run the project locally against a **separate** database (never the live one: the server updates the database
   structure when it starts). Follow [SETUP_AND_DEPLOYMENT.md](SETUP_AND_DEPLOYMENT.md).
3. In Vercel, confirm whether new-lead emails or the webhook are configured. If not, raise it with the CEO right away.
4. Confirm the database backups, and which Vercel account owns the photo storage.
5. Build the **Leads page** (about 2–3 days), then add tests and CI. Details are in
   [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

## Access and information Russell still needs

| Access | Who grants it |
|---|---|
| GitHub: `elevare-saas/elevarepropertypartners` (write access) | CEO / GitHub organisation owner |
| Vercel: team **Project Sam**, project `elevarepropertypartners` (environment variables, deployments, domain, Blob storage) | CEO / Vercel team owner |
| Vercel: the original personal account that still hosts the old project and possibly the photo storage | its owner (the previous developer's side) |
| Supabase: the **Elevare** project only (database password and backups) | CEO / Supabase organisation owner |
| Anthropic Console: the account that owns the Claude API key, including billing | CEO |
| Domain registrar and DNS for elevarepropertypartners.com | CEO |
| SMTP or email provider, CRM / webhook target (if any) | CEO |
| Google Analytics 4 property (if analytics will be turned on) | CEO / marketing |
| A Super Admin login for the dashboard | any current Super Admin |

**Information to ask the CEO:**
- who should receive lead notifications;
- the Supabase plan;
- whether the old Vercel project can be deleted;
- the decisions on the two data items above.

## Ground rules

- Secrets are never committed or shared in chat. The variable names are documented; the values live in Vercel and
  Supabase.
- Work only in the Elevare Supabase project. The organisation contains other projects (Guardian Care …) that must not
  be touched.
- Pushing to `main` deploys to the live site within minutes. Database changes must be applied first
  (`npm run db:migrate`).

## Where to read more

[README.md](README.md) · [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [CODEBASE_GUIDE.md](CODEBASE_GUIDE.md)
· [SETUP_AND_DEPLOYMENT.md](SETUP_AND_DEPLOYMENT.md) · [FEATURE_DOCUMENTATION.md](FEATURE_DOCUMENTATION.md) ·
[PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) · [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md)
