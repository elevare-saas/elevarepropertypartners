/* fixed-window counters in Postgres (rate_limits table), so every server and serverless instance shares them.
   If the database can't be asked, the limiter lets the request through (and logs it): a visitor is never blocked
   because of the limiter itself. */
import {env} from '../config/env.js';
import {query, RATE_LIMITS_SCHEMA} from '../db/pg.js';
import {log} from './logger.js';

/* a deploy whose db:migrate hasn't run yet: create the table once, then try again */
let creating: Promise<unknown> | undefined;
async function run<R extends Record<string, unknown>>(text: string, values: unknown[]) {
  try {
    return await query<R>(text, values);
  } catch (e) {
    if ((e as {code?: string})?.code !== '42P01') throw e;
    await (creating ??= query(RATE_LIMITS_SCHEMA).finally(() => (creating = undefined)));
    return query<R>(text, values);
  }
}

/* now and then, remove windows that are over (the table only holds keys seen recently) */
async function cleanup() {
  if (Math.random() >= 0.02) return;
  await query('delete from rate_limits where reset_at < now()').catch(e =>
    log.warn(`Rate limit cleanup failed: ${(e as Error).message}`)
  );
}

function createLimiter(name: string, max: number, windowMs: number) {
  const id = (key: string) => `${name}:${key}`;
  const failed = (what: string, e: unknown) =>
    log.warn(`Rate limit ${name} not ${what} (letting the request through): ${(e as Error).message}`);

  /* one more hit in the current window (a new window when the last one is over) → the count in this window */
  async function count(key: string) {
    const {rows} = await run<{count: number}>(
      `insert into rate_limits (key, count, reset_at) values ($1, 1, now() + $2::float8 * interval '1 millisecond')
       on conflict (key) do update set
         count = case when rate_limits.reset_at <= now() then 1 else rate_limits.count + 1 end,
         reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
       returning count`,
      [id(key), windowMs]
    );
    await cleanup();
    return rows[0].count;
  }

  return {
    /* the limit is already used up (doesn't count this request) */
    blocked: async (key: string) => {
      try {
        const {rows} = await run('select 1 from rate_limits where key = $1 and count >= $2 and reset_at > now()', [
          id(key),
          max
        ]);
        return rows.length > 0;
      } catch (e) {
        failed('checked', e);
        return false;
      }
    },
    /* count an attempt (e.g. a wrong password) */
    hit: async (key: string) => {
      try {
        await count(key);
      } catch (e) {
        failed('counted', e);
      }
    },
    /* count this request and say whether it is within the limit, in one atomic step */
    take: async (key: string) => {
      try {
        return (await count(key)) <= max;
      } catch (e) {
        failed('counted', e);
        return true;
      }
    },
    reset: async (key: string) => {
      try {
        await run('delete from rate_limits where key = $1', [id(key)]);
      } catch (e) {
        failed('reset', e);
      }
    }
  };
}

const loginWindow = env.limits.loginWindowMinutes * 60_000;
/* failed sign-ins per email + IP */
export const loginLimiter = createLimiter('login', env.limits.loginMaxAttempts, loginWindow);
/* failed sign-ins per IP, whichever emails it tries */
export const loginIpLimiter = createLimiter('login-ip', env.limits.loginMaxAttemptsPerIp, loginWindow);
/* wrong "current password" answers per signed-in user (a stolen session can't guess its way to the password) */
export const passwordLimiter = createLimiter('password', env.limits.loginMaxAttempts, loginWindow);
/* per IP */
export const leadLimiter = createLimiter('lead', env.limits.leadsPerHourPerIp, 3_600_000);
/* AI drafts per staff member per hour: each one is a paid API call */
export const aiDraftLimiter = createLimiter('ai-draft', env.ai.draftsPerHour, 3_600_000);
