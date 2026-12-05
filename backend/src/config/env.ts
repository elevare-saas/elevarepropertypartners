/* environment variables, checked once at start-up; all problems are reported together (see .env.example) */
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const problems: string[] = [];
const raw = (name: string) => process.env[name]?.trim() ?? '';

function str(name: string, fallback = '') {
  return raw(name) || fallback;
}
function int(name: string, fallback: number, min = 0) {
  const v = raw(name);
  if (!v) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) {
    problems.push(`${name} must be a whole number ≥ ${min} (got "${v}").`);
    return fallback;
  }
  return n;
}
function bool(name: string, fallback: boolean) {
  const v = raw(name).toLowerCase();
  if (!v) return fallback;
  if (['true', '1', 'yes'].includes(v)) return true;
  if (['false', '0', 'no'].includes(v)) return false;
  problems.push(`${name} must be true or false (got "${v}").`);
  return fallback;
}
function oneOf<T extends string>(name: string, options: readonly T[], fallback: T): T {
  const v = raw(name).toLowerCase();
  if (!v) return fallback;
  if (!options.includes(v as T)) {
    problems.push(`${name} must be one of ${options.join(', ')} (got "${v}").`);
    return fallback;
  }
  return v as T;
}
function origin(name: string, value: string) {
  try {
    return new URL(value).origin;
  } catch {
    problems.push(`${name} must be a full URL like https://example.com (got "${value}").`);
    return '';
  }
}
/* '' when unset; a full http(s) URL otherwise */
function optionalUrl(name: string) {
  const v = raw(name);
  if (v && !/^https?:\/\/[^\s]+$/.test(v)) problems.push(`${name} must be a full http(s) URL (got "${v}").`);
  return v;
}
/* DATABASE_URL: a Postgres address. Catches the usual copy-paste mistakes with a message that says what to use instead */
function databaseUrl() {
  const v = raw('DATABASE_URL');
  const hint = 'Use Supabase → project → Connect → Transaction pooler (port 6543).';
  if (!v) {
    problems.push(`DATABASE_URL is required. ${hint}`);
    return '';
  }
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    problems.push(
      `DATABASE_URL is not a valid address. If the password contains @ : / # ? or %, reset it to one without them. ${hint}`
    );
    return v;
  }
  if (!/^postgres(ql)?:$/.test(u.protocol))
    problems.push(`DATABASE_URL must start with postgresql:// (got "${u.protocol}//"). ${hint}`);
  else if (/^db\.[a-z0-9]+\.supabase\.co$/.test(u.hostname))
    problems.push(
      `DATABASE_URL uses Supabase's direct address (${u.hostname}), which only works over IPv6 and can't be reached from ` +
        `most networks or from Vercel. ${hint}`
    );
  else if (!u.password) problems.push(`DATABASE_URL has no password. ${hint}`);
  else if (/YOUR-PASSWORD/i.test(u.password))
    problems.push('DATABASE_URL still contains the [YOUR-PASSWORD] placeholder: put the database password there.');
  return v;
}

/* DATABASE_CA_CERT (PEM text; \n escapes allowed, as one-line env settings need) or DATABASE_CA_CERT_FILE (a path) */
function databaseCaCert() {
  const text = raw('DATABASE_CA_CERT').replace(/\\n/g, '\n');
  const file = raw('DATABASE_CA_CERT_FILE');
  let pem = text;
  if (!pem && file) {
    try {
      pem = readFileSync(resolve(file), 'utf8');
    } catch (e) {
      problems.push(`DATABASE_CA_CERT_FILE can't be read (${file}): ${(e as Error).message}`);
      return '';
    }
  }
  if (pem && !pem.includes('-----BEGIN CERTIFICATE-----'))
    problems.push('DATABASE_CA_CERT / DATABASE_CA_CERT_FILE must be a PEM certificate (-----BEGIN CERTIFICATE-----).');
  return pem;
}

const list = (name: string) =>
  raw(name)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

const nodeEnv = str('NODE_ENV', 'development');
/* Vercel sets NODE_ENV=production at runtime anyway; checking VERCEL too means a deployment can never fall back to the
   development session secret or non-Secure cookies, whatever NODE_ENV says */
const onVercel = !!process.env.VERCEL;
const isProd = nodeEnv === 'production' || onVercel;

/* ---- website / CORS ---- */
const frontendUrl = str('FRONTEND_URL', 'http://localhost:3000').replace(/\/+$/, '');
const allowedOrigins = [
  ...new Set(
    [origin('FRONTEND_URL', frontendUrl), ...list('CORS_ORIGINS').map(o => origin('CORS_ORIGINS', o))].filter(Boolean)
  )
];

/* the built website to serve from this server (one domain: website at /, API at /api).
   Empty: ../elevare-frontend/dist when it has been built; "off": the website is hosted elsewhere. */
function websiteDir() {
  const v = raw('FRONTEND_DIST');
  if (v.toLowerCase() === 'off') return '';
  const dir = v ? resolve(v) : fileURLToPath(new URL('../../../elevare-frontend/dist', import.meta.url));
  if (existsSync(join(dir, 'index.html'))) return dir;
  if (v)
    problems.push(
      `FRONTEND_DIST has no index.html (${dir}). Build the website first: cd elevare-frontend && npm run build`
    );
  return '';
}

/* public address of the website: canonical URLs, sitemap, structured data */
const siteUrl = str('SITE_URL', frontendUrl).replace(/\/+$/, '');
origin('SITE_URL', siteUrl);

/* ---- sessions & cookies ---- */
const DEV_SECRET = 'dev-only-insecure-session-secret-change-me';
let sessionSecret = raw('SESSION_SECRET');
if (!sessionSecret) {
  if (isProd) problems.push('SESSION_SECRET is required in production (at least 32 random characters).');
  sessionSecret = DEV_SECRET;
} else if (sessionSecret.length < 32) problems.push('SESSION_SECRET must be at least 32 characters.');
const cookieSameSite = oneOf('COOKIE_SAMESITE', ['lax', 'strict', 'none'] as const, 'lax');
const cookieSecure = bool('COOKIE_SECURE', isProd);
if (cookieSameSite === 'none' && !cookieSecure)
  problems.push('COOKIE_SAMESITE=none needs COOKIE_SECURE=true (browsers reject it otherwise).');

/* ---- email ---- */
const smtpHost = str('SMTP_HOST');
const smtpPort = int('SMTP_PORT', 587, 1);

export const env = {
  nodeEnv,
  isProd,
  port: int('PORT', 4000, 1),
  /* Express "trust proxy": loopback, a number of hops, or true behind a cloud load balancer. On Vercel only Vercel's
     edge reaches the function and it sets X-Forwarded-For to the visitor's address, so trust it (else every visitor
     shares one rate-limit key) */
  trustProxy: str('TRUST_PROXY', onVercel ? 'true' : 'loopback'),
  logLevel: oneOf('LOG_LEVEL', ['error', 'warn', 'info', 'debug'] as const, isProd ? 'info' : 'debug'),

  /* Postgres (Supabase): the transaction pooler address, postgresql://postgres.<ref>:<password>@…pooler.supabase.com:6543/postgres */
  db: {
    url: databaseUrl(),
    /* small on serverless: each warm function instance keeps its own pool */
    poolMax: int('DATABASE_POOL_MAX', onVercel ? 3 : 10, 1),
    /* optional: verify Supabase's certificate (Project Settings → Database → SSL certificate) instead of only encrypting */
    caCert: databaseCaCert()
  },

  frontendUrl,
  siteUrl,
  allowedOrigins,
  /* built website (elevare-frontend/dist) to serve with per-page SEO tags; empty = the website is hosted elsewhere */
  frontendDist: websiteDir(),

  /* Vercel Blob read-write token: listing photos go there instead of UPLOAD_DIR */
  blobToken: raw('BLOB_READ_WRITE_TOKEN'),

  /* Claude writes property drafts from photos + notes (AI listings page). Empty key: that page says it isn't set up */
  ai: {
    apiKey: raw('ANTHROPIC_API_KEY'),
    model: str('AI_MODEL', 'claude-opus-5-5'),
    /* drafts each staff member may start per hour: every one is a paid API call */
    draftsPerHour: int('AI_DRAFTS_PER_HOUR', 30, 1)
  },

  leadWebhook: {
    url: optionalUrl('LEAD_WEBHOOK_URL'),
    secret: raw('LEAD_WEBHOOK_SECRET')
  },

  session: {
    secret: sessionSecret,
    usingDevSecret: sessionSecret === DEV_SECRET,
    cookieName: str('SESSION_COOKIE_NAME', 'elevare_session'),
    ttlDays: int('SESSION_TTL_DAYS', 7, 1),
    cookieDomain: str('COOKIE_DOMAIN') || undefined,
    cookieSecure,
    cookieSameSite
  },

  mail: {
    enabled: !!smtpHost,
    host: smtpHost,
    port: smtpPort,
    secure: bool('SMTP_SECURE', smtpPort === 465),
    user: str('SMTP_USER'),
    pass: str('SMTP_PASS'),
    from: str('MAIL_FROM', 'Elevare Property Partners <no-reply@elevarepropertypartners.com>'),
    leadsNotify: list('LEADS_NOTIFY_EMAIL')
  },

  limits: {
    jsonBody: str('JSON_BODY_LIMIT', '200kb'),
    uploadDir: resolve(str('UPLOAD_DIR', 'uploads')),
    /* Vercel refuses request bodies over ~4.5 MB before the app sees them: 4 there keeps the app's own clear message */
    uploadMaxMb: int('UPLOAD_MAX_MB', onVercel ? 4 : 8, 1),
    loginMaxAttempts: int('LOGIN_MAX_ATTEMPTS', 8, 1),
    /* failed sign-ins from one IP across every email, same window: stops guessing one password on many accounts */
    loginMaxAttemptsPerIp: int('LOGIN_MAX_ATTEMPTS_PER_IP', 30, 1),
    loginWindowMinutes: int('LOGIN_WINDOW_MINUTES', 15, 1),
    leadsPerHourPerIp: int('LEADS_PER_HOUR_PER_IP', 20, 1)
  },

  admin: {
    email: str('ADMIN_EMAIL', 'admin@elevarepropertypartners.com').toLowerCase(),
    password: raw('ADMIN_PASSWORD')
  },

  /* the 19 sample listings on an empty database: on by default only in development, so a live site never starts
     with made-up homes published */
  seedDemoListings: bool('SEED_DEMO_LISTINGS', !isProd)
};

if (env.mail.enabled && !env.mail.from) problems.push('MAIL_FROM is required when SMTP_HOST is set.');

if (problems.length) {
  console.error('Configuration errors (check your .env, see .env.example):\n  - ' + problems.join('\n  - '));
  process.exit(1);
}
