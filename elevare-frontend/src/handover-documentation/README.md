# Elevare Property Partners: Handover Documentation

Prepared on **3 December 2026** for **Russell**, the developer taking over the project, and for the CEO.

Everything in these documents was checked against the source code at commit `331bc10` on `main`, and against the live
site on the same day. Anything that could not be checked is marked **Unverified** or **Unknown**. No secrets (passwords,
API keys, tokens, database addresses) are written here: only the names of the settings that hold them.

## What the project is

Elevare Property Partners is a real-estate agency in **Phuket, Thailand**. It also covers Phang Nga, the province next
door. This repository holds the agency's whole web presence:

1. **The public website** at **https://www.elevarepropertypartners.com**. Visitors rent or buy homes through a guided
   "concierge". It asks a few questions (rent or buy, who is moving, area, bedrooms, budget, must-haves), shows a ranked
   short list of real listings with the reason each one fits, and hands the visitor to the agency on **WhatsApp**.
2. **The admin dashboard** at `/admin-dashboard`. Staff use it to manage properties (with photos), create property
   drafts with AI from photos and notes, manage employees and their roles, and edit website settings (areas, market
   estimates, contact details).
3. **The API** (`/api/...`), which serves both and stores everything in a **Postgres database on Supabase**.

## Technology at a glance

| Layer | Technology |
|---|---|
| Website and dashboard | React 19, TypeScript, Vite 7, Tailwind CSS v4 (`elevare-frontend/`) |
| API | Node.js 22.13 or later, Express 5, TypeScript, `pg` (node-postgres) (`backend/`) |
| Database | PostgreSQL on Supabase, Mumbai region (ap-south-1) |
| Hosting | Vercel (team "Project Sam", project `elevarepropertypartners`, function region `bom1` (Mumbai)) |
| Photo storage | Vercel Blob in production; a local `uploads/` folder on a normal server |
| AI | Anthropic Claude API (`@anthropic-ai/sdk`), default model `claude-opus-5-5` |
| Optional services | SMTP email for new leads, lead webhook (CRM / Zapier / Make), Google Analytics 4 |

## Quick start (local development)

You need Node.js 22.13 or later, npm, Git, and a Postgres database that is **not** the production one (see the warning
below).

```sh
git clone https://github.com/elevare-saas/elevarepropertypartners.git
cd elevarepropertypartners
npm run install:all                          # installs backend/ and elevare-frontend/

cp backend/.env.example backend/.env         # set DATABASE_URL (a dev database!), ADMIN_EMAIL, ADMIN_PASSWORD
cp elevare-frontend/.env.example elevare-frontend/.env   # can stay empty for local work

# terminal 1: the API on http://localhost:4000 (creates the tables, the 19 sample listings and the first admin)
cd backend && npm run dev

# terminal 2: the website on http://localhost:3000 (proxies /api, /uploads, /sitemap.xml to port 4000)
cd elevare-frontend && npm run dev
```

Then open http://localhost:3000 (website) and http://localhost:3000/admin-login (dashboard).

> **Warning:** `npm run dev` in `backend/` runs the database migration on start-up (`connectDb({autoMigrate: true})`
> in `backend/src/server.ts`). If `DATABASE_URL` points at the **production** Supabase database, starting the dev
> server changes the live schema. Use a local Postgres or a separate Supabase project for development.

Full instructions are in [SETUP_AND_DEPLOYMENT.md](SETUP_AND_DEPLOYMENT.md).

## The documents

| File | What it covers | Read it if you want to… |
|---|---|---|
| [HANDOVER_SUMMARY.md](HANDOVER_SUMMARY.md) | One-page summary for the CEO and Russell | understand the state of the project in 5 minutes |
| [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) | System design, database schema, auth, integrations, data flows, key technical decisions | understand how the pieces fit |
| [CODEBASE_GUIDE.md](CODEBASE_GUIDE.md) | Folder structure, important files and functions, conventions | find your way in the code |
| [SETUP_AND_DEPLOYMENT.md](SETUP_AND_DEPLOYMENT.md) | Install, environment variables, database, run, build, deploy, infrastructure, backups, troubleshooting | run or ship the project |
| [FEATURE_DOCUMENTATION.md](FEATURE_DOCUMENTATION.md) | Each feature: what it does, how, files, endpoints, tables, gaps | change a feature |
| [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) | Done, unfinished, known bugs, untested areas | know what can be relied on |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | Prioritised next tasks | plan the next weeks |

The repository also has its own READMEs: [/README.md](../../../README.md),
[backend/README.md](../../../backend/README.md) and [elevare-frontend/README.md](../../../elevare-frontend/README.md).
They are mostly accurate, but a few passages are out of date; [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) lists them.
Where they disagree with these handover documents, the code is the reference.

## Where these files live

This folder is `elevare-frontend/src/handover-documentation/`, as requested. It holds Markdown only. Nothing imports it,
so it has no effect on the website build. Paths in these documents are relative to the repository root unless stated
otherwise.
