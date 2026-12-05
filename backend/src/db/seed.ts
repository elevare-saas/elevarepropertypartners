/* first start only: sample listings and the first Super Admin */
import {env} from '../config/env.js';
import {log} from '../lib/logger.js';
import {hashPassword, passwordProblem} from '../lib/passwords.js';
import {one, pool} from './pg.js';
import seed from './seed-listings.json' with {type: 'json'};

interface SeedListing {
  id: string;
  mode: string;
  name: string;
  area: string;
  type: string;
  beds: number;
  sqm: number;
  price: number;
  own?: string;
  rent?: number;
  am: string[];
  ex: string[];
  hue: number;
  line: string;
  photo: string | null;
}

/* first start only: once app_meta has "listings_seeded", deleting every listing doesn't bring the samples back.
   In production (and on Vercel) only with SEED_DEMO_LISTINGS=1; nothing is marked then, so turning it on later works. */
export async function seedListings() {
  if (!env.seedDemoListings) return;
  if (await one(`select 1 from app_meta where key = 'listings_seeded'`)) return;
  const client = await pool.connect();
  try {
    await client.query('begin');
    const {rows} = await client.query<{n: string}>('select count(*) n from listings');
    if (Number(rows[0].n) === 0) {
      for (const l of seed as SeedListing[])
        await client.query(
          `insert into listings (id, mode, name, area, type, beds, sqm, price, own, rent, am, ex, hue, line, photo,
                                 photos, published, updated_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
                   case when $15::text is null then '{}'::text[] else array[$15::text] end, true, 'seed')`,
          [
            l.id,
            l.mode,
            l.name,
            l.area,
            l.type,
            l.beds,
            l.sqm,
            l.price,
            l.own ?? null,
            l.rent ?? null,
            l.am,
            l.ex,
            l.hue,
            l.line,
            l.photo
          ]
        );
      log.info(`Seeded ${(seed as SeedListing[]).length} sample listings.`);
    }
    await client.query(
      `insert into app_meta (key, value) values ('listings_seeded', now()::text) on conflict do nothing`
    );
    await client.query('commit');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/* the first Super Admin, from ADMIN_EMAIL / ADMIN_PASSWORD, while there are no admins at all. A password is never
   generated or logged (logs end up in the host's dashboard). Runs at every start, so several serverless instances can
   start at once: a transaction-level advisory lock makes sure only one of them creates the account. */
export async function ensureFirstAdmin() {
  if (await one('select 1 from admins limit 1')) {
    if (!(await one('select 1 from admins where last_login_at is not null limit 1')))
      log.warn('No admin has signed in yet. Lost the password? npm run create-admin -- <email> "<new-password>"');
    return;
  }
  const howTo = `run: npm run create-admin -- ${env.admin.email} "<a password of 10+ characters>"`;
  if (!env.admin.password) {
    log.warn(`No admin account exists yet. Set ADMIN_PASSWORD (and ADMIN_EMAIL), or ${howTo}`);
    return;
  }
  const bad = passwordProblem(env.admin.password);
  if (bad) {
    log.error(`ADMIN_PASSWORD not used, no admin created: ${bad} Fix it, or ${howTo}`);
    return;
  }
  const hash = await hashPassword(env.admin.password);
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`select pg_advisory_xact_lock(hashtext('elevare:first-admin'))`);
    const {rows} = await client.query<{id: string}>(
      `insert into admins (email, name, password) select $1, 'Super Admin', $2
        where not exists (select 1 from admins)
       on conflict (email) do nothing returning id`,
      [env.admin.email, hash]
    );
    if (rows[0])
      await client.query(
        'insert into admin_roles (admin_id, role_id) select $1, id from roles where system on conflict do nothing',
        [rows[0].id]
      );
    await client.query('commit');
    if (rows[0]) log.warn(`Created the first Super Admin: ${env.admin.email} (password from ADMIN_PASSWORD).`);
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
