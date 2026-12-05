/* Sign-in check against the "admins" table: email → password → active.
   Every failure costs the same bcrypt time, so the form can't reveal which emails exist. */
import {checkPassword, hashPassword} from '../lib/passwords.js';
import {log} from '../lib/logger.js';
import {loadUser, type User} from '../lib/roles.js';
import {one, query, type AdminRow} from '../db/pg.js';

const DUMMY_HASH = hashPassword('timing-equaliser-not-a-real-password');
const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/* '' for non-strings, e.g. {"$ne": ""} sent to probe the database */
export const normalizeEmail = (email: unknown) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

export type VerifyResult =
  {ok: true; user: User} | {ok: false; reason: 'unknown_email' | 'wrong_password' | 'disabled' | 'invalid_account'};

/* emails are stored lower-case (the table enforces it) */
const findAdmin = (email: string) =>
  one<Pick<AdminRow, 'id' | 'password' | 'active'>>('select id, password, active from admins where email = $1', [
    email
  ]);

/* only a bcrypt hash can match. Anything else in the column (e.g. a password typed in by hand) never signs in, but
   costs the same time; set a real one with npm run create-admin */
async function passwordMatches(admin: Pick<AdminRow, 'id' | 'password'>, password: string) {
  if (BCRYPT.test(admin.password)) return checkPassword(password, admin.password);
  await checkPassword(password, await DUMMY_HASH);
  log.warn(`Admin ${admin.id} has no password hash: reset it with npm run create-admin -- <email> "<new-password>"`);
  return false;
}

export async function verifyCredentials(rawEmail: string, password: string): Promise<VerifyResult> {
  const admin = await findAdmin(normalizeEmail(rawEmail));
  if (!admin || !admin.password) {
    await checkPassword(password, await DUMMY_HASH);
    return {ok: false, reason: admin ? 'invalid_account' : 'unknown_email'};
  }
  if (!(await passwordMatches(admin, password))) return {ok: false, reason: 'wrong_password'};
  if (!admin.active) return {ok: false, reason: 'disabled'};

  /* an account without roles can still sign in: it sees only Account management */
  await query('update admins set last_login_at = now() where id = $1', [admin.id]);
  const user = await loadUser(admin.id);
  return user ? {ok: true, user} : {ok: false, reason: 'invalid_account'};
}
