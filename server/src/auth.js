import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

const DEV_FALLBACK_SECRET = 'agronote-dev-secret-change-in-production';
const DEV_FALLBACK_ADMIN_KEY = 'agronote-admin-dev';

export function isProductionEnv() {
  return process.env.NODE_ENV === 'production';
}

export function validateSecurityConfig() {
  if (!isProductionEnv()) return;
  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  const adminKey = (process.env.ADMIN_KEY || '').trim();
  if (!jwtSecret || jwtSecret === DEV_FALLBACK_SECRET || jwtSecret.length < 32) {
    throw new Error(
      'SECURITY ERROR: JWT_SECRET wajib diset di environment variable production (minimal 32 karakter, bukan default).'
    );
  }
  if (!adminKey || adminKey === DEV_FALLBACK_ADMIN_KEY || adminKey.length < 16) {
    throw new Error(
      'SECURITY ERROR: ADMIN_KEY wajib diset di environment variable production (minimal 16 karakter, bukan default).'
    );
  }
}

export function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (isProductionEnv() && (!secret || secret === DEV_FALLBACK_SECRET)) {
    throw new Error('JWT_SECRET belum dikonfigurasi untuk production.');
  }
  return secret || DEV_FALLBACK_SECRET;
}

export function getAdminKey() {
  const key = (process.env.ADMIN_KEY || '').trim();
  if (isProductionEnv() && (!key || key === DEV_FALLBACK_ADMIN_KEY)) {
    throw new Error('ADMIN_KEY belum dikonfigurasi untuk production.');
  }
  return key || DEV_FALLBACK_ADMIN_KEY;
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, originalHex] = (stored || '').split(':');
  if (!salt || !originalHex) return false;
  const derived = scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return timingSafeEqual(derived, original);
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signToken(payload, expiresInSeconds = 60 * 60 * 24 * 30) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  }));
  const signature = createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(base64UrlDecode(body));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function extractBearerUser(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

export function encryptSecret(plainText) {
  const key = createHash('sha256').update(getJwtSecret()).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload) {
  const parts = String(payload || '').split('.');
  if (parts.length !== 3) return null;
  try {
    const key = createHash('sha256').update(getJwtSecret()).digest();
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export async function verifyBearerWithDb(db, req) {
  const user = extractBearerUser(req);
  if (!user || !user.id) return null;
  const row = await db.get('SELECT id, email, role, token_version FROM users WHERE id = ?', [user.id]);
  if (!row) return null;
  const dbVersion = Number(row.token_version || 1);
  // Safe transition: legacy tokens without `tv` claim are valid only while token_version === 1
  if (user.tv === undefined) {
    if (dbVersion !== 1) return null;
  } else if (Number(user.tv) !== dbVersion) {
    return null;
  }
  return { ...user, tokenVersion: dbVersion };
}

export function requireAuth(req, res, next) {
  const user = extractBearerUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Autentikasi diperlukan. Silakan login terlebih dahulu.' });
  }
  req.user = user;
  next();
}

export function createRequireAuthWithDb(db) {
  return async (req, res, next) => {
    try {
      const user = await verifyBearerWithDb(db, req);
      if (!user) {
        return res.status(401).json({ error: 'Sesi tidak valid atau telah dicabut. Silakan login ulang.' });
      }
      req.user = user;
      return next();
    } catch {
      return res.status(401).json({ error: 'Autentikasi gagal.' });
    }
  };
}
