import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';

const COOKIE_NAME = 'resumeiq_guest_id';
const COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function signGuestId(id) {
  const sig = crypto.createHmac('sha256', env.jwtSecret).update(id).digest('hex').slice(0, 32);
  return `${id}.${sig}`;
}

function verifyGuestCookie(raw) {
  if (!raw || !raw.includes('.')) return null;
  const [id, sig] = raw.split('.');
  if (!id || !sig) return null;
  const expected = crypto.createHmac('sha256', env.jwtSecret).update(id).digest('hex').slice(0, 32);
  if (sig.length !== expected.length) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  return ok ? id : null;
}

/**
 * Resolves either an authenticated user (via Bearer JWT) or a signed HTTP-only guest cookie.
 * Always attaches req.ownerKeys (so a user who logs in after uploading as a guest retains access).
 */
export async function guestOrAuth(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie || '');
    const headerGuest = req.headers['x-guest-token'];
    let guestId = verifyGuestCookie(typeof headerGuest === 'string' ? headerGuest : '')
      || verifyGuestCookie(cookies[COOKIE_NAME]);

    let token = null;
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) token = header.slice(7);
    if (!token && cookies.accessToken) token = cookies.accessToken;

    if (token) {
      try {
        const payload = jwt.verify(token, env.jwtSecret);
        const user = await User.findById(payload.sub);
        if (user) {
          req.user = user;
          req.isGuest = false;
          req.guestId = guestId;
          req.ownerKey = `user:${user._id}`;
          req.ownerKeys = guestId ? [`user:${user._id}`, `guest:${guestId}`] : [`user:${user._id}`];
          return next();
        }
      } catch {
        // Fall through to guest handling if token is invalid/expired on a public endpoint
      }
    }

    const isNewGuest = !guestId;
    if (!guestId) {
      guestId = crypto.randomUUID();
    }
    const signed = signGuestId(guestId);
    res.setHeader('X-Guest-Token', signed);

    if (isNewGuest) {
      const isProd = env.nodeEnv === 'production' || Boolean(process.env.VERCEL);
      res.cookie(COOKIE_NAME, signed, {
        httpOnly: true,
        sameSite: isProd ? 'none' : 'lax',
        secure: isProd,
        maxAge: COOKIE_MAX_AGE_SEC * 1000,
        path: '/'
      });
    }

    req.user = null;
    req.isGuest = true;
    req.guestId = guestId;
    req.ownerKey = `guest:${guestId}`;
    req.ownerKeys = [`guest:${guestId}`];
    next();
  } catch (e) {
    next(e);
  }
}

