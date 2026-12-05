import {Router} from 'express';
import {one, query} from '../db/pg.js';
import {requireLogin} from '../middleware/auth.js';
import {checkPassword, hashPassword, passwordProblem} from '../lib/passwords.js';
import {loginIpLimiter, loginLimiter, passwordLimiter} from '../lib/rateLimit.js';
import {log} from '../lib/logger.js';
import {publicUser} from '../lib/roles.js';
import {normalizeEmail, verifyCredentials} from '../services/authService.js';
import {endAllSessions, endSession, startSession} from '../lib/sessions.js';

export const authRouter = Router();

/* {email, password} → 200 {user, expiresAt} + session cookie | 400 | 401 | 429 */
authRouter.post('/login', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({error: 'Enter your email and password.'});

  /* req.ip is the visitor's address (TRUST_PROXY; on Vercel its X-Forwarded-For) */
  const ip = req.ip ?? 'unknown';
  const key = `${email}|${ip}`;
  const blocked = await Promise.all([loginLimiter.blocked(key), loginIpLimiter.blocked(ip)]);
  if (blocked.some(Boolean)) return res.status(429).json({error: 'Too many attempts. Try again later.'});

  const result = await verifyCredentials(email, password);
  if (!result.ok) {
    await Promise.all([loginLimiter.hit(key), loginIpLimiter.hit(ip)]);
    log.info(`Sign-in refused for ${email} (${result.reason}) from ${req.ip}`);
    /* same message for every reason, so it doesn't reveal which emails exist */
    return res.status(401).json({error: 'Email or password is incorrect.'});
  }

  /* the per-IP count stays: signing in to one's own account mustn't clear guesses at others */
  await loginLimiter.reset(key);
  const expiresAt = await startSession(res, result.user.id);
  res.json({user: publicUser(result.user), expiresAt});
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.json({ok: true});
});

authRouter.get('/me', requireLogin, (req, res) => {
  res.json({user: publicUser(req.user!), expiresAt: req.sessionExpiresAt});
});

authRouter.post('/password', requireLogin, async (req, res) => {
  const {current, next} = req.body ?? {};
  const userId = req.user!.id;
  if (await passwordLimiter.blocked(userId))
    return res.status(429).json({error: 'Too many attempts. Try again later.'});
  const a = await one<{password: string}>('select password from admins where id = $1', [userId]);
  if (!a || !(await checkPassword(String(current ?? ''), a.password))) {
    await passwordLimiter.hit(userId);
    return res.status(400).json({error: 'Current password is incorrect.'});
  }
  await passwordLimiter.reset(userId);
  const bad = passwordProblem(next);
  if (bad) return res.status(400).json({error: bad});
  await query('update admins set password = $1 where id = $2', [await hashPassword(next), req.user!.id]);
  await endAllSessions(req.user!.id);
  const expiresAt = await startSession(res, req.user!.id);
  res.json({ok: true, expiresAt});
});
