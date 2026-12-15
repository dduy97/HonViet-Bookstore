import { Router } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { createSession, GOOGLE_PASSWORD_MARKER, hash, safeEqual, safeUser } from '../auth.js';
import { transaction } from '../db.js';
import { validate } from '../validation.js';

const flowLifetime = 5 * 60 * 1000;
const randomToken = () => randomBytes(32).toString('base64url');
const tokenSchema = z.string().regex(/^[\w-]{43}$/);
const verificationSchema = z.object({
  flow: tokenSchema,
  credential: z.looseObject({ id: z.string().max(1400) }),
  remember: z.boolean().optional(),
});

function authOrigin(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost'))
    ) {
      return url;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveGoogleUser(db, payload) {
  return transaction(db, () => {
    const existing = db
      .prepare(
        'SELECT u.* FROM users u JOIN google_identities g ON g.user_id=u.id WHERE g.subject=?',
      )
      .get(payload.sub);
    if (existing) return existing.role === 'customer' ? existing : null;
    const email = payload.email.toLowerCase();
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return null;
    const id = randomUUID();
    const name = (payload.name?.trim() || email.split('@')[0]).slice(0, 80);
    db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(
      id,
      name,
      email,
      GOOGLE_PASSWORD_MARKER,
      'customer',
      new Date().toISOString(),
    );
    db.prepare('INSERT INTO google_identities (subject,user_id) VALUES (?,?)').run(payload.sub, id);
    return { id, name, email, role: 'customer' };
  });
}

export function signInRoutes(db, limit) {
  const router = Router();
  const origin = authOrigin(process.env.AUTH_ORIGIN);
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const google =
    origin && clientId && clientSecret
      ? new OAuth2Client(clientId, clientSecret, `${origin.origin}/api/auth/google/callback`)
      : null;

  function passkeyOrigin(req) {
    const host = req.get('host');
    if (origin) return host === origin.host ? origin : null;
    if (process.env.AUTH_ORIGIN || process.env.COOKIE_SECURE === 'true') return null;
    return /^localhost(?::\d+)?$/.test(host) ? authOrigin(`http://${host}`) : null;
  }

  function saveFlow(purpose, scope, data) {
    const token = randomToken();
    const now = Date.now();
    db.prepare('DELETE FROM auth_flows WHERE expires_at<=?').run(now);
    db.prepare('INSERT INTO auth_flows VALUES (?,?,?,?,?)').run(
      hash(token),
      purpose,
      scope,
      JSON.stringify(data),
      now + flowLifetime,
    );
    return token;
  }

  function takeFlow(token, purpose, scope) {
    const row = db
      .prepare(
        'DELETE FROM auth_flows WHERE token_hash=? AND purpose=? AND scope=? AND expires_at>? RETURNING data',
      )
      .get(hash(token), purpose, scope, Date.now());
    return row ? JSON.parse(row.data) : null;
  }

  function customerOnly(req, res, next) {
    if (req.user?.role !== 'customer')
      return res.status(403).json({ message: 'Vui lòng dùng tài khoản độc giả.' });
    next();
  }

  function requirePasskeyOrigin(req, res, next) {
    const site = passkeyOrigin(req);
    if (!site || (req.get('origin') && req.get('origin') !== site.origin))
      return res
        .status(400)
        .json({ message: 'Khóa truy cập cần địa chỉ HTTPS đã cấu hình hoặc localhost.' });
    req.passkeySite = site;
    next();
  }

  router.get('/options', (req, res) =>
    res.json({
      passkey: Boolean(passkeyOrigin(req)),
      google: Boolean(google && origin.host === req.get('host')),
    }),
  );

  router.get('/passkey/keys', customerOnly, requirePasskeyOrigin, (req, res) => {
    res.json(
      db
        .prepare(
          'SELECT id, created_at AS createdAt FROM passkeys WHERE user_id=? AND rp_id=? ORDER BY created_at DESC',
        )
        .all(req.user.id, req.passkeySite.hostname),
    );
  });

  router.delete('/passkey/keys/:id', customerOnly, requirePasskeyOrigin, (req, res) => {
    db.prepare('DELETE FROM passkeys WHERE user_id=? AND rp_id=? AND id=?').run(
      req.user.id,
      req.passkeySite.hostname,
      req.params.id,
    );
    res.json({ success: true });
  });

  router.post(
    '/passkey/enroll-options',
    limit,
    customerOnly,
    requirePasskeyOrigin,
    async (req, res) => {
      const site = req.passkeySite;
      const existing = db
        .prepare('SELECT id, transports FROM passkeys WHERE user_id=? AND rp_id=?')
        .all(req.user.id, site.hostname);
      const options = await generateRegistrationOptions({
        rpName: 'Hồn Việt',
        rpID: site.hostname,
        userID: Buffer.from(req.user.id),
        userName: req.user.email,
        userDisplayName: req.user.name,
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: existing.map(({ id, transports }) => ({
          id,
          transports: JSON.parse(transports),
        })),
      });
      res.json({
        options,
        flow: saveFlow('enroll', `${site.origin}|${req.sessionHash}`, options.challenge),
      });
    },
  );

  router.post('/passkey/enroll', limit, customerOnly, requirePasskeyOrigin, async (req, res) => {
    const input = validate(verificationSchema, req.body);
    const site = req.passkeySite;
    const challenge = takeFlow(input.flow, 'enroll', `${site.origin}|${req.sessionHash}`);
    if (!challenge)
      return res.status(400).json({ message: 'Phiên tạo khóa đã hết hạn. Hãy thử lại.' });
    const result = await verifyRegistrationResponse({
      response: input.credential,
      expectedChallenge: challenge,
      expectedRPID: site.hostname,
      expectedOrigin: site.origin,
      requireUserVerification: true,
    }).catch(() => null);
    if (!result?.verified)
      return res.status(400).json({ message: 'Không xác minh được khóa truy cập.' });
    const { id, publicKey, counter, transports } = result.registrationInfo.credential;
    const createdAt = new Date().toISOString();
    const saved = db
      .prepare('INSERT INTO passkeys VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
      .run(
        id,
        req.user.id,
        site.hostname,
        publicKey,
        counter,
        JSON.stringify(transports || []),
        createdAt,
      );
    if (!saved.changes)
      return res.status(409).json({ message: 'Khóa truy cập này đã được sử dụng.' });
    res.status(201).json({ id, createdAt });
  });

  router.post('/passkey/login-options', limit, requirePasskeyOrigin, async (req, res) => {
    const site = req.passkeySite;
    const options = await generateAuthenticationOptions({
      rpID: site.hostname,
      userVerification: 'required',
    });
    res.json({ options, flow: saveFlow('passkey-login', site.origin, options.challenge) });
  });

  router.post('/passkey/login', limit, requirePasskeyOrigin, async (req, res) => {
    const input = validate(verificationSchema, req.body);
    const site = req.passkeySite;
    const challenge = takeFlow(input.flow, 'passkey-login', site.origin);
    const key =
      challenge &&
      db
        .prepare('SELECT * FROM passkeys WHERE id=? AND rp_id=?')
        .get(input.credential.id, site.hostname);
    const user =
      key && db.prepare("SELECT * FROM users WHERE id=? AND role='customer'").get(key.user_id);
    const invalid = () =>
      res
        .status(401)
        .json({ message: 'Không xác minh được khóa truy cập. Hãy thử lại hoặc dùng mật khẩu.' });
    if (!user) return invalid();
    const result = await verifyAuthenticationResponse({
      response: input.credential,
      expectedChallenge: challenge,
      expectedRPID: site.hostname,
      expectedOrigin: site.origin,
      requireUserVerification: true,
      credential: {
        id: key.id,
        publicKey: key.public_key,
        counter: key.counter,
        transports: JSON.parse(key.transports),
      },
    }).catch(() => null);
    if (!result?.verified) return invalid();
    const updated = db
      .prepare('UPDATE passkeys SET counter=? WHERE id=? AND counter=?')
      .run(result.authenticationInfo.newCounter, key.id, key.counter);
    if (!updated.changes) return invalid();
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(req.sessionHash);
    createSession(db, user.id, res, input.remember);
    res.json(safeUser(user));
  });

  if (google) {
    const cookie = {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.protocol === 'https:',
      path: '/api/auth/google',
    };
    router.get('/google/start', limit, (req, res) => {
      if (req.get('host') !== origin.host) return res.redirect('/tai-khoan?authError=google');
      const verifier = randomToken();
      const nonce = randomToken();
      const state = saveFlow('google', origin.origin, { verifier, nonce });
      res.cookie('honviet_google', state, { ...cookie, maxAge: flowLifetime });
      res.redirect(
        google.generateAuthUrl({
          scope: ['openid', 'email', 'profile'],
          state,
          nonce,
          code_challenge_method: CodeChallengeMethod.S256,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        }),
      );
    });

    router.get('/google/callback', limit, async (req, res) => {
      const { state, code } = req.query;
      const cookieState = req.get('cookie')?.match(/(?:^|; *)honviet_google=([\w-]+)(?=;|$)/)?.[1];
      res.clearCookie('honviet_google', cookie);
      const failed = () => res.redirect('/tai-khoan?authError=google');
      if (
        req.get('host') !== origin.host ||
        !tokenSchema.safeParse(state).success ||
        !safeEqual(state, cookieState)
      )
        return failed();
      const flow = takeFlow(state, 'google', origin.origin);
      if (!flow || typeof code !== 'string' || !code || code.length > 2048) return failed();
      let payload;
      try {
        const { tokens } = await google.getToken({ code, codeVerifier: flow.verifier });
        const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
        payload = ticket.getPayload();
      } catch {
        return failed();
      }
      if (
        !payload?.sub ||
        !payload.email_verified ||
        payload.nonce !== flow.nonce ||
        !z.email().max(254).safeParse(payload.email).success
      )
        return failed();
      const user = resolveGoogleUser(db, payload);
      if (!user) return res.redirect('/tai-khoan?authError=email');
      createSession(db, user.id, res);
      res.redirect('/tai-khoan');
    });
  }

  return router;
}
