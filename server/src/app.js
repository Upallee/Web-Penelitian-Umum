import { randomBytes, randomUUID, createHash } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { createDatabase } from './db.js';
import { seedOfficialTemplates } from './seed.js';
import { sendPasswordResetOtp, sendProPurchaseReceipt } from './emailService.js';
import {
  createRequireAuthWithDb,
  decryptSecret,
  encryptSecret,
  extractBearerUser,
  getAdminKey,
  hashPassword,
  signToken,
  validateSecurityConfig,
  verifyBearerWithDb,
  verifyPassword,
  verifyToken,
} from './auth.js';

function normalizeUnitText(unit) {
  const u = String(unit || '').trim().toLowerCase();
  const unitAliases = {
    gram: 'g',
    gr: 'g',
    cm2: 'cm²',
    'cm^2': 'cm²',
    us: 'µs/cm',
    'us/cm': 'µs/cm',
    'µs': 'µs/cm',
    persen: '%',
    pct: '%',
    celcius: '°c',
    celsius: '°c',
    c: '°c',
  };
  return unitAliases[u] || u;
}

function normalizeParamName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeFingerprint(name, schema) {
  const normalized = JSON.stringify({
    name: normalizeParamName(name),
    scope: schema.scope || 'per_sampel',
    inputType: schema.inputType || 'number',
    unit: normalizeUnitText(schema.unit),
    subSampleCount: schema.subSampleCount || 1,
    metrics: (schema.metrics || []).map((m) => m.key),
    categories: (schema.categories || []).map((c) => c.key),
  });
  return createHash('sha256').update(normalized).digest('hex').slice(0, 24);
}

export async function createApp({ dbUrl, authToken } = {}) {
  validateSecurityConfig();
  const db = await createDatabase({ dbUrl, authToken });
  await seedOfficialTemplates(db);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  const adminKey = getAdminKey();
  const requireAuth = createRequireAuthWithDb(db);

  // Lightweight in-memory rate limiter for auth and collab endpoints
  const rateBuckets = new Map();
  function createRateLimiter(maxRequests, windowMs) {
    return (req, res, next) => {
      const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
      const key = `${req.path}:${ip}`;
      const now = Date.now();
      const entry = rateBuckets.get(key);
      if (!entry || now > entry.resetAt) {
        rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
        return next();
      }
      entry.count += 1;
      if (entry.count > maxRequests) {
        return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
      }
      return next();
    };
  }
  const authLimiter = createRateLimiter(30, 60_000);
  const collabLimiter = createRateLimiter(60, 60_000);

  app.get('/api/health', async (_req, res) => {
    await db.get('SELECT 1 AS ok');
    res.json({ ok: true, service: 'agronote-server', timestamp: new Date().toISOString() });
  });

  app.get('/oauth-bridge.html', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AgroNote OAuth</title></head>
<body style="font-family:system-ui,sans-serif;background:#F3F4EE;color:#23281F;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;">
  <div><h2>Mengalihkan ke AgroNote...</h2><a id="l" href="id.agronote.app://oauth">Buka AgroNote</a></div>
  <script>
    var h = window.location.hash || '';
    var s = window.location.search || '';
    var target = 'id.agronote.app://oauth' + s + h;
    document.getElementById('l').href = target;
    window.location.replace(target);
  </script>
</body></html>`);
  });

  // ──────────────────────────────────────────────────
  // Auth & User Telemetry (Login tracking)
  // ──────────────────────────────────────────────────
  app.post('/api/auth/register', authLimiter, async (req, res) => {
    const { email, username = '', password, name, institution = '', platform = 'web', appVersion = '1.0.0' } = req.body || {};
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Nama lengkap, email, dan password wajib diisi.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password minimal 6 karakter.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanUsername = String(username || '').trim().toLowerCase();
    if (cleanUsername && !/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'Username harus 3–30 karakter (huruf, angka, titik, garis bawah, atau strip).' });
    }

    const existing = await db.get('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan login.' });
    }
    if (cleanUsername) {
      const existingUsername = await db.get('SELECT id FROM users WHERE LOWER(username) = ?', [cleanUsername]);
      if (existingUsername) {
        return res.status(409).json({ error: 'Username sudah dipakai. Pilih username lain.' });
      }
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(String(password));

    await db.run(
      `INSERT INTO users (id, email, username, name, institution, password_hash, auth_provider, role, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, 'server', 'researcher', ?, ?)`,
      [id, cleanEmail, cleanUsername || null, String(name).trim(), String(institution).trim(), passwordHash, now, now]
    );

    await db.run(
      `INSERT INTO login_events (id, user_id, platform, app_version, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), id, String(platform), String(appVersion), now]
    );

    const user = { id, email: cleanEmail, username: cleanUsername || undefined, name: String(name).trim(), institution: String(institution).trim(), role: 'researcher' };
    const token = signToken({ ...user, tv: 1 });
    return res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { identifier, email, password, platform = 'web', appVersion = '1.0.0' } = req.body || {};
    const loginKey = String(identifier || email || '').trim().toLowerCase();
    if (!loginKey || !password) {
      return res.status(400).json({ error: 'Username/email dan password wajib diisi.' });
    }

    const row = await db.get(
      'SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?',
      [loginKey, loginKey]
    );
    if (!row || !verifyPassword(String(password), String(row.password_hash))) {
      return res.status(401).json({ error: 'Username/email atau password salah.' });
    }

    const now = new Date().toISOString();
    await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now, row.id]);
    await db.run(
      `INSERT INTO login_events (id, user_id, platform, app_version, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), row.id, String(platform), String(appVersion), now]
    );

    const user = {
      id: row.id,
      email: row.email,
      username: row.username || undefined,
      name: row.name,
      institution: row.institution,
      role: row.role,
    };
    const tokenVersion = Number(row.token_version || 1);
    const token = signToken({ ...user, tv: tokenVersion });
    return res.json({ token, user });
  });

  app.post('/api/auth/logout', requireAuth, async (req, res) => {
    await db.run('UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?', [req.user.id]);
    if (req.body?.revokeGoogleRefresh && req.user.email) {
      await db.run('DELETE FROM google_refresh_tokens WHERE email = ?', [
        String(req.user.email).trim().toLowerCase(),
      ]);
    }
    return res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, authLimiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Password lama dan password baru (minimal 6 karakter) wajib diisi.' });
    }
    const row = await db.get('SELECT id, password_hash, auth_provider FROM users WHERE id = ?', [req.user.id]);
    if (!row || !row.password_hash) {
      return res.status(400).json({ error: 'Akun ini tidak menggunakan password lokal server.' });
    }
    if (!verifyPassword(String(currentPassword), String(row.password_hash))) {
      return res.status(401).json({ error: 'Password lama tidak sesuai.' });
    }
    const nextHash = hashPassword(String(newPassword));
    await db.run(
      'UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
      [nextHash, row.id]
    );
    const updated = await db.get('SELECT id, email, username, name, institution, role, token_version FROM users WHERE id = ?', [row.id]);
    const user = {
      id: updated.id,
      email: updated.email,
      username: updated.username || undefined,
      name: updated.name,
      institution: updated.institution,
      role: updated.role,
    };
    const token = signToken({ ...user, tv: Number(updated.token_version || 1) });
    return res.json({ ok: true, token, user });
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    const row = await db.get(
      'SELECT id, email, name, institution, role, avatar_url, hide_avatar, created_at, last_login_at FROM users WHERE id = ?',
      [req.user.id]
    );
    if (!row) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return res.json({ user: row });
  });

  app.patch('/api/auth/profile', requireAuth, async (req, res) => {
    const { name, institution, avatarUrl, hideAvatar } = req.body || {};
    const existing = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!existing) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
    const nextInst = typeof institution === 'string' ? institution.trim() : existing.institution;
    const nextHide = typeof hideAvatar === 'boolean' ? (hideAvatar ? 1 : 0) : Number(existing.hide_avatar || 0);
    const nextAvatar = nextHide ? null : (typeof avatarUrl === 'string' ? avatarUrl.trim() || null : existing.avatar_url);

    await db.run(
      'UPDATE users SET name = ?, institution = ?, avatar_url = ?, hide_avatar = ? WHERE id = ?',
      [nextName, nextInst, nextAvatar, nextHide, req.user.id]
    );
    const updated = await db.get(
      'SELECT id, email, username, name, institution, role, avatar_url, hide_avatar FROM users WHERE id = ?',
      [req.user.id]
    );
    return res.json({ ok: true, user: updated });
  });

  app.post('/api/auth/forgot-password', authLimiter, async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!cleanEmail) return res.status(400).json({ error: 'Email wajib diisi.' });

    const user = await db.get('SELECT id, email, name FROM users WHERE LOWER(email) = ?', [cleanEmail]);
    if (!user) {
      // Jangan membocorkan apakah email terdaftar
      return res.json({ ok: true, message: 'Jika email terdaftar, kode OTP telah dikirim.' });
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = createHash('sha256').update(otp).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60_000).toISOString();

    await db.run(
      'INSERT INTO password_resets (id, email, otp_hash, expires_at, used, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      [randomUUID(), cleanEmail, otpHash, expiresAt, now.toISOString()]
    );

    try {
      const mailRes = await sendPasswordResetOtp({ email: cleanEmail, name: user.name, otp });
      return res.json({
        ok: true,
        sent: mailRes.sent,
        message: mailRes.sent
          ? 'Kode OTP reset password telah dikirim ke email Anda.'
          : 'OTP dibuat (Brevo belum dikonfigurasi di server).',
      });
    } catch (err) {
      return res.status(500).json({ error: `Gagal mengirim email OTP: ${err.message}` });
    }
  });

  app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!cleanEmail || !otp || newPassword.length < 6) {
      return res.status(400).json({ error: 'Email, OTP, dan password baru (min. 6 karakter) wajib diisi.' });
    }

    const otpHash = createHash('sha256').update(otp).digest('hex');
    const row = await db.get(
      'SELECT * FROM password_resets WHERE LOWER(email) = ? AND otp_hash = ? AND used = 0 ORDER BY created_at DESC LIMIT 1',
      [cleanEmail, otpHash]
    );
    if (!row || new Date(String(row.expires_at)).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Kode OTP tidak valid atau sudah kedaluwarsa.' });
    }

    const user = await db.get('SELECT id, token_version FROM users WHERE LOWER(email) = ?', [cleanEmail]);
    if (!user) return res.status(404).json({ error: 'Akun tidak ditemukan.' });

    await db.run('UPDATE password_resets SET used = 1 WHERE id = ?', [row.id]);
    await db.run('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?', [
      hashPassword(newPassword),
      Number(user.token_version || 1) + 1,
      user.id,
    ]);
    return res.json({ ok: true, message: 'Password berhasil direset. Silakan login kembali.' });
  });

  app.post('/api/auth/setup-credentials', authLimiter, async (req, res) => {
    const {
      email,
      name,
      username,
      password,
      googleAccessToken,
      refreshSessionToken,
    } = req.body || {};

    let verifiedEmail = '';
    const bearer = await verifyBearerWithDb(db, req);
    if (bearer?.email) {
      verifiedEmail = String(bearer.email).trim().toLowerCase();
    } else if (refreshSessionToken) {
      const parsed = verifyToken(String(refreshSessionToken));
      if (parsed?.type === 'google_refresh' && parsed.email) {
        verifiedEmail = String(parsed.email).trim().toLowerCase();
      }
    } else if (googleAccessToken) {
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${googleAccessToken}` },
      }).catch(() => null);
      if (infoRes?.ok) {
        const info = await infoRes.json().catch(() => null);
        if (info?.email) verifiedEmail = String(info.email).trim().toLowerCase();
      }
    }

    const targetEmail = verifiedEmail || String(email || '').trim().toLowerCase();
    if (!targetEmail || (!verifiedEmail && !bearer)) {
      return res.status(401).json({ error: 'Sesi Google tidak valid atau kedaluwarsa. Silakan login Google ulang.' });
    }

    const cleanUsername = String(username || '').trim();
    const cleanName = String(name || '').trim();
    const cleanPassword = String(password || '');
    if (!cleanUsername || !/^[a-zA-Z0-9_.-]{3,30}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'Username harus 3–30 karakter (huruf, angka, titik, underscore, atau strip).' });
    }
    if (cleanPassword.length < 6) {
      return res.status(400).json({ error: 'Password minimal 6 karakter.' });
    }

    const existing = await db.get('SELECT * FROM users WHERE LOWER(email) = ?', [targetEmail]);
    if (!existing) {
      return res.status(404).json({ error: 'Akun belum terdaftar di server. Coba sinkronkan ulang.' });
    }

    const usernameOwner = await db.get(
      'SELECT id FROM users WHERE LOWER(username) = ? AND id != ?',
      [cleanUsername.toLowerCase(), existing.id]
    );
    if (usernameOwner) {
      return res.status(409).json({ error: 'Username sudah dipakai akun lain. Pilih username berbeda.' });
    }

    const nextName = cleanName || existing.name;
    const nextHash = hashPassword(cleanPassword);
    await db.run(
      'UPDATE users SET name = ?, username = ?, password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
      [nextName, cleanUsername, nextHash, existing.id]
    );
    const updated = await db.get(
      'SELECT id, email, username, name, institution, role, token_version FROM users WHERE id = ?',
      [existing.id]
    );
    const user = {
      id: updated.id,
      email: updated.email,
      username: updated.username || undefined,
      name: updated.name,
      institution: updated.institution,
      role: updated.role,
    };
    const token = signToken({ ...user, tv: Number(updated.token_version || 1) });
    return res.json({ ok: true, token, user });
  });

  // Auto-telemetry for Local Profile & Google Sign-In users (protected against overwriting server accounts)
  app.post('/api/auth/identify', authLimiter, async (req, res) => {
    const {
      deviceUserId,
      name,
      email = '',
      institution = '',
      authProvider = 'local',
      googleAccessToken,
      refreshSessionToken,
      platform = 'web',
      appVersion = '1.0.0',
    } = req.body || {};

    if (!name) {
      return res.status(400).json({ error: 'Nama pengguna wajib diisi.' });
    }

    const now = new Date().toISOString();
    const bearerUser = await verifyBearerWithDb(db, req);

    // 1. Registered server account telemetry requires a valid Bearer JWT
    if (bearerUser) {
      await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now, bearerUser.id]);
      await db.run(
        `INSERT INTO login_events (id, user_id, platform, app_version, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [randomUUID(), bearerUser.id, String(platform), String(appVersion), now]
      );
      return res.json({ ok: true, userId: bearerUser.id });
    }

    // 2. Google account telemetry: verify token if provided, never overwrite 'server' accounts
    let verifiedEmail = '';
    if (authProvider === 'google') {
      if (googleAccessToken) {
        const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${googleAccessToken}` },
        }).catch(() => null);
        if (infoRes?.ok) {
          const info = await infoRes.json().catch(() => ({}));
          if (info.email) verifiedEmail = String(info.email).trim().toLowerCase();
        }
      } else if (refreshSessionToken) {
        const decoded = verifyToken(refreshSessionToken);
        if (decoded?.kind === 'google_refresh' && decoded.email) {
          verifiedEmail = String(decoded.email).trim().toLowerCase();
        }
      }
      if (!verifiedEmail) {
        return res.status(401).json({ error: 'Token Google tidak valid untuk identifikasi akun.' });
      }
    }

    const cleanEmail =
      authProvider === 'google'
        ? verifiedEmail
        : `${String(deviceUserId || randomUUID())
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '_')}@local.agronote`;

    const existing = await db.get('SELECT id, auth_provider FROM users WHERE LOWER(email) = ?', [cleanEmail]);
    let userId = existing?.id ? String(existing.id) : null;

    if (userId) {
      if (existing.auth_provider === 'server') {
        // Never overwrite registered server account name/institution from /identify
        await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now, userId]);
      } else {
        await db.run(
          'UPDATE users SET name = ?, institution = ?, last_login_at = ? WHERE id = ?',
          [String(name).trim(), String(institution).trim(), now, userId]
        );
      }
    } else {
      userId = randomUUID();
      const safeProvider = authProvider === 'google' ? 'google' : 'local';
      await db.run(
        `INSERT INTO users (id, email, name, institution, password_hash, auth_provider, role, created_at, last_login_at)
         VALUES (?, ?, ?, ?, '', ?, 'researcher', ?, ?)`,
        [userId, cleanEmail, String(name).trim(), String(institution).trim(), safeProvider, now, now]
      );
    }

    await db.run(
      `INSERT INTO login_events (id, user_id, platform, app_version, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), userId, String(platform), String(appVersion), now]
    );

    return res.json({ ok: true, userId });
  });

  // ──────────────────────────────────────────────────
  // Community Parameter Template Bank
  // ──────────────────────────────────────────────────
  app.get('/api/templates/parameters', async (req, res) => {
    const { q = '', category = '', commodity = '' } = req.query;
    const clauses = [];
    const params = [];

    if (category && category !== 'all') {
      clauses.push('category = ?');
      params.push(String(category));
    }
    if (commodity && commodity !== 'all') {
      clauses.push('LOWER(commodity) LIKE ?');
      params.push(`%${String(commodity).toLowerCase()}%`);
    }
    if (q) {
      clauses.push('(LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(commodity) LIKE ?)');
      const term = `%${String(q).toLowerCase()}%`;
      params.push(term, term, term);
    }

    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await db.all(
      `SELECT id, name, category, commodity, description, schema_json, author_name, is_official, usage_count, created_at
       FROM parameter_templates
       ${whereSql}
       ORDER BY usage_count DESC, created_at DESC
       LIMIT 150`,
      params
    );

    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      commodity: r.commodity,
      description: r.description,
      schema: JSON.parse(String(r.schema_json)),
      authorName: r.author_name,
      isOfficial: Boolean(r.is_official),
      usageCount: Number(r.usage_count),
      createdAt: r.created_at,
    }));

    res.json({ items });
  });

  app.post('/api/templates/parameters', async (req, res) => {
    const user = extractBearerUser(req);
    const { name, category = 'pertumbuhan', commodity = 'Umum', description = '', schema } = req.body || {};

    if (!name || !schema || typeof schema !== 'object') {
      return res.status(400).json({ error: 'Nama parameter dan schema wajib diisi.' });
    }

    const cleanName = String(name).trim();
    const fingerprint = computeFingerprint(cleanName, schema);
    const now = new Date().toISOString();

    const existing = await db.get(
      'SELECT id, usage_count FROM parameter_templates WHERE fingerprint = ?',
      [fingerprint]
    );
    if (existing) {
      await db.run(
        'UPDATE parameter_templates SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?',
        [now, existing.id]
      );
      return res.json({
        id: existing.id,
        duplicated: true,
        usageCount: Number(existing.usage_count) + 1,
      });
    }

    const id = `tpl-${randomUUID().slice(0, 12)}`;
    const authorId = user?.id || null;
    const authorName = user?.name || String(req.body?.authorName || 'Peneliti Anonim').trim();

    await db.run(
      `INSERT INTO parameter_templates
        (id, fingerprint, name, category, commodity, description, schema_json, author_id, author_name, is_official, usage_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
      [
        id,
        fingerprint,
        cleanName,
        String(category).trim(),
        String(commodity).trim() || 'Umum',
        String(description).trim(),
        JSON.stringify(schema),
        authorId,
        authorName,
        now,
        now,
      ]
    );

    return res.status(201).json({
      id,
      duplicated: false,
      name: cleanName,
      category,
      commodity,
      description,
      schema,
      authorName,
      isOfficial: false,
      usageCount: 1,
      createdAt: now,
    });
  });

  app.post('/api/templates/parameters/:id/use', async (req, res) => {
    const { id } = req.params;
    const result = await db.run(
      'UPDATE parameter_templates SET usage_count = usage_count + 1 WHERE id = ?',
      [id]
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Template parameter tidak ditemukan.' });
    }
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────
  // Community Research Templates
  // ──────────────────────────────────────────────────
  app.get('/api/templates/researches', async (_req, res) => {
    const rows = await db.all(
      `SELECT id, name, commodity, design_type, description, config_json, parameters_json, author_name, is_official, usage_count, created_at
       FROM research_templates
       ORDER BY usage_count DESC, created_at DESC
       LIMIT 100`
    );

    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      commodity: r.commodity,
      designType: r.design_type,
      description: r.description,
      config: JSON.parse(String(r.config_json)),
      parameters: JSON.parse(String(r.parameters_json)),
      authorName: r.author_name,
      isOfficial: Boolean(r.is_official),
      usageCount: Number(r.usage_count),
      createdAt: r.created_at,
    }));

    res.json({ items });
  });

  app.post('/api/templates/researches', async (req, res) => {
    const user = extractBearerUser(req);
    const { name, commodity = 'Umum', designType = 'RAKL_2F', description = '', config, parameters } = req.body || {};
    if (!name || !config || !Array.isArray(parameters)) {
      return res.status(400).json({ error: 'Nama, config rancangan, dan daftar parameter wajib diisi.' });
    }
    const id = `res-${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const authorId = user?.id || null;
    const authorName = user?.name || String(req.body?.authorName || 'Peneliti Anonim').trim();

    await db.run(
      `INSERT INTO research_templates
        (id, name, commodity, design_type, description, config_json, parameters_json, author_id, author_name, is_official, usage_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
      [
        id,
        String(name).trim(),
        String(commodity).trim() || 'Umum',
        String(designType),
        String(description).trim(),
        JSON.stringify(config),
        JSON.stringify(parameters),
        authorId,
        authorName,
        now,
      ]
    );

    res.status(201).json({ id, ok: true });
  });

  app.post('/api/templates/researches/:id/use', async (req, res) => {
    const result = await db.run(
      'UPDATE research_templates SET usage_count = usage_count + 1 WHERE id = ?',
      [req.params.id]
    );
    if (result.changes === 0) return res.status(404).json({ error: 'Template penelitian tidak ditemukan.' });
    res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────
  // Team Collaboration Rooms (Join by Code + Sync)
  // ──────────────────────────────────────────────────
  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    return `AGRO-${suffix}`;
  }

  function mergeByIdAndUpdatedAt(existingList = [], incomingList = []) {
    const map = new Map();
    for (const item of existingList) {
      if (item && item.id) map.set(item.id, item);
    }
    for (const item of incomingList) {
      if (!item || !item.id) continue;
      const prev = map.get(item.id);
      if (!prev || String(item.updatedAt || '') >= String(prev.updatedAt || '')) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }

  app.post('/api/collab/rooms', async (req, res) => {
    const { ownerName = 'Peneliti', project, parameters = [], entries = [], plantStatuses = [], existingCode } = req.body || {};
    if (!project || !project.id) {
      return res.status(400).json({ error: 'Data proyek wajib dikirim.' });
    }

    const now = new Date().toISOString();
    const existingRow = existingCode
      ? await db.get('SELECT * FROM collab_rooms WHERE code = ?', [String(existingCode).trim().toUpperCase()])
      : await db.get('SELECT * FROM collab_rooms WHERE project_id = ?', [project.id]);

    if (existingRow) {
      const mergedParams = mergeByIdAndUpdatedAt(JSON.parse(String(existingRow.parameters_json)), parameters);
      const mergedEntries = mergeByIdAndUpdatedAt(JSON.parse(String(existingRow.entries_json)), entries);
      const mergedStatuses = mergeByIdAndUpdatedAt(JSON.parse(String(existingRow.plant_statuses_json)), plantStatuses);
      const members = JSON.parse(String(existingRow.members_json));
      await db.run(
        `UPDATE collab_rooms
         SET project_json = ?, parameters_json = ?, entries_json = ?, plant_statuses_json = ?, updated_at = ?
         WHERE code = ?`,
        [
          JSON.stringify(project),
          JSON.stringify(mergedParams),
          JSON.stringify(mergedEntries),
          JSON.stringify(mergedStatuses),
          now,
          existingRow.code,
        ]
      );
      return res.json({
        code: existingRow.code,
        members,
        updatedAt: now,
        entriesCount: mergedEntries.length,
      });
    }

    let code = generateRoomCode();
    while (await db.get('SELECT code FROM collab_rooms WHERE code = ?', [code])) {
      code = generateRoomCode();
    }

    const members = [{ name: String(ownerName).trim() || 'Peneliti', role: 'owner', joinedAt: now }];
    await db.run(
      `INSERT INTO collab_rooms (code, project_id, owner_name, project_json, parameters_json, entries_json, plant_statuses_json, members_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        project.id,
        String(ownerName).trim() || 'Peneliti',
        JSON.stringify(project),
        JSON.stringify(parameters),
        JSON.stringify(entries),
        JSON.stringify(plantStatuses),
        JSON.stringify(members),
        now,
      ]
    );

    return res.status(201).json({
      code,
      members,
      updatedAt: now,
      entriesCount: entries.length,
    });
  });

  app.post('/api/collab/rooms/:code/join', collabLimiter, async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const memberName = String(req.body?.memberName || '').trim();
    if (!memberName) {
      return res.status(400).json({ error: 'Nama rekan wajib diisi.' });
    }

    const row = await db.get('SELECT * FROM collab_rooms WHERE code = ?', [code]);
    if (!row) {
      return res.status(404).json({ error: `Kode penelitian "${code}" tidak ditemukan.` });
    }

    const now = new Date().toISOString();
    const project = JSON.parse(String(row.project_json));
    const parameters = JSON.parse(String(row.parameters_json));
    const entries = JSON.parse(String(row.entries_json));
    const plantStatuses = JSON.parse(String(row.plant_statuses_json));
    const members = JSON.parse(String(row.members_json));
    const existingMember = members.find((m) => m.name.toLowerCase() === memberName.toLowerCase());
    if (existingMember) {
      existingMember.lastSeenAt = now;
    } else {
      members.push({ name: memberName, role: 'member', joinedAt: now, lastSeenAt: now });
    }
    if (!Array.isArray(project.surveyors)) project.surveyors = [];
    if (!project.surveyors.some((s) => s.toLowerCase() === memberName.toLowerCase())) {
      project.surveyors.push(memberName);
    }

    await db.run(
      'UPDATE collab_rooms SET project_json = ?, members_json = ?, updated_at = ? WHERE code = ?',
      [JSON.stringify(project), JSON.stringify(members), now, code]
    );

    return res.json({
      code,
      project,
      parameters,
      entries,
      plantStatuses,
      members,
      updatedAt: now,
    });
  });

  app.get('/api/collab/rooms/:code/members', async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const row = await db.get('SELECT members_json, updated_at FROM collab_rooms WHERE code = ?', [code]);
    if (!row) return res.status(404).json({ error: 'Kode kolaborasi tidak ditemukan atau sudah dinonaktifkan.' });
    return res.json({ members: JSON.parse(String(row.members_json || '[]')), updatedAt: row.updated_at });
  });

  app.delete('/api/collab/rooms/:code', async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    await db.run('DELETE FROM collab_rooms WHERE code = ?', [code]);
    return res.json({ ok: true });
  });

  app.post('/api/collab/rooms/:code/sync', collabLimiter, async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const row = await db.get('SELECT * FROM collab_rooms WHERE code = ?', [code]);
    if (!row) {
      return res.status(404).json({ error: `Kode penelitian "${code}" tidak ditemukan.` });
    }

    const { project: incomingProject, parameters: incomingParams = [], entries: incomingEntries = [], plantStatuses: incomingStatuses = [] } = req.body || {};
    const now = new Date().toISOString();

    const storedProject = JSON.parse(String(row.project_json));
    const mergedSurveyors = Array.from(
      new Set([...(storedProject.surveyors || []), ...(incomingProject?.surveyors || [])])
    );
    const nextProject =
      incomingProject && String(incomingProject.updatedAt || '') > String(storedProject.updatedAt || '')
        ? { ...incomingProject, surveyors: mergedSurveyors }
        : { ...storedProject, surveyors: mergedSurveyors };

    const mergedParams = mergeByIdAndUpdatedAt(JSON.parse(String(row.parameters_json)), incomingParams);
    const mergedEntries = mergeByIdAndUpdatedAt(JSON.parse(String(row.entries_json)), incomingEntries);
    const mergedStatuses = mergeByIdAndUpdatedAt(JSON.parse(String(row.plant_statuses_json)), incomingStatuses);
    const members = JSON.parse(String(row.members_json));
    const syncMember = String(req.body?.memberName || '').trim();
    if (syncMember) {
      const found = members.find((m) => m.name.toLowerCase() === syncMember.toLowerCase());
      if (found) found.lastSeenAt = now;
    }

    await db.run(
      `UPDATE collab_rooms
       SET project_json = ?, parameters_json = ?, entries_json = ?, plant_statuses_json = ?, members_json = ?, updated_at = ?
       WHERE code = ?`,
      [
        JSON.stringify(nextProject),
        JSON.stringify(mergedParams),
        JSON.stringify(mergedEntries),
        JSON.stringify(mergedStatuses),
        JSON.stringify(members),
        now,
        code,
      ]
    );

    return res.json({
      code,
      project: nextProject,
      parameters: mergedParams,
      entries: mergedEntries,
      plantStatuses: mergedStatuses,
      members,
      updatedAt: now,
    });
  });

  app.get('/api/collab/rooms/:code/members', async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const row = await db.get('SELECT members_json, updated_at FROM collab_rooms WHERE code = ?', [code]);
    if (!row) return res.status(404).json({ error: 'Kode kolaborasi tidak ditemukan atau sudah dinonaktifkan.' });
    return res.json({ members: JSON.parse(String(row.members_json || '[]')), updatedAt: row.updated_at });
  });

  app.delete('/api/collab/rooms/:code', async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    await db.run('DELETE FROM collab_rooms WHERE code = ?', [code]);
    return res.json({ ok: true });
  });

  // ──────────────────────────────────────────────────
  // Google OAuth Authorization Code Exchange & Refresh
  // ──────────────────────────────────────────────────
  app.post('/api/google/exchange', authLimiter, async (req, res) => {
    const { code, redirectUri } = req.body || {};
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.status(503).json({
        error: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET belum dikonfigurasi di server.',
      });
    }
    if (!code || !redirectUri) {
      return res.status(400).json({ error: 'Authorization code dan redirectUri wajib diisi.' });
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: String(redirectUri),
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      return res.status(400).json({
        error: tokenData.error_description || tokenData.error || 'Gagal menukar kode OAuth Google.',
      });
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = userRes.ok ? await userRes.json().catch(() => ({})) : {};
    const cleanEmail = String(profile.email || '').trim().toLowerCase();
    const now = new Date().toISOString();

    let refreshSessionToken = null;
    if (cleanEmail && tokenData.refresh_token) {
      await db.run(
        `INSERT INTO google_refresh_tokens (email, refresh_token_enc, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET refresh_token_enc = excluded.refresh_token_enc, updated_at = excluded.updated_at`,
        [cleanEmail, encryptSecret(tokenData.refresh_token), now]
      );
      refreshSessionToken = signToken({ email: cleanEmail, kind: 'google_refresh' }, 60 * 60 * 24 * 180);
    } else if (cleanEmail) {
      const existing = await db.get('SELECT email FROM google_refresh_tokens WHERE email = ?', [cleanEmail]);
      if (existing) {
        refreshSessionToken = signToken({ email: cleanEmail, kind: 'google_refresh' }, 60 * 60 * 24 * 180);
      }
    }

    return res.json({
      accessToken: tokenData.access_token,
      expiresIn: Number(tokenData.expires_in || 3500),
      refreshSessionToken,
      profile: {
        name: profile.name || cleanEmail || 'Pengguna Google',
        email: cleanEmail,
      },
    });
  });

  app.post('/api/google/refresh', authLimiter, async (req, res) => {
    const { refreshSessionToken } = req.body || {};
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.status(503).json({ error: 'Konfigurasi Google server belum lengkap.' });
    }
    const decoded = verifyToken(refreshSessionToken);
    if (!decoded || decoded.kind !== 'google_refresh' || !decoded.email) {
      return res.status(401).json({ error: 'Sesi refresh Google tidak valid. Silakan masuk ulang.' });
    }

    const row = await db.get('SELECT refresh_token_enc FROM google_refresh_tokens WHERE email = ?', [
      String(decoded.email).toLowerCase(),
    ]);
    const refreshToken = row ? decryptSecret(row.refresh_token_enc) : null;
    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token tidak ditemukan. Silakan masuk ulang.' });
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      return res.status(401).json({ error: 'Izin Google perlu diperbarui. Ketuk Backup ke Drive.' });
    }

    return res.json({
      accessToken: tokenData.access_token,
      expiresIn: Number(tokenData.expires_in || 3500),
    });
  });

  // ──────────────────────────────────────────────────
  // Lightweight Per-Account Sync Bridge (90-day TTL, no full-size photos)
  // ──────────────────────────────────────────────────
  async function resolveSyncUserKey(req) {
    const bearerUser = await verifyBearerWithDb(db, req);
    if (bearerUser?.email) return String(bearerUser.email).trim().toLowerCase();
    const googleToken = req.body?.googleAccessToken;
    if (googleToken) {
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${googleToken}` },
      }).catch(() => null);
      if (infoRes?.ok) {
        const info = await infoRes.json().catch(() => ({}));
        if (info.email) return String(info.email).trim().toLowerCase();
      }
    }
    const refreshTok = req.body?.refreshSessionToken;
    if (refreshTok) {
      const decoded = verifyToken(refreshTok);
      if (decoded?.kind === 'google_refresh' && decoded.email) {
        return String(decoded.email).trim().toLowerCase();
      }
    }
    return null;
  }

  function sanitizeEntriesForBridge(entries = []) {
    return entries.map((e) => {
      if (!e || typeof e !== 'object') return e;
      if (e.driveFileId && e.photoDataUrl) {
        const { photoDataUrl: _omit, ...rest } = e;
        return rest;
      }
      return e;
    });
  }

  app.post('/api/sync/user', collabLimiter, async (req, res) => {
    const userKey = await resolveSyncUserKey(req);
    if (!userKey) {
      return res.status(401).json({ error: 'Sesi sinkronisasi akun tidak valid.' });
    }

    const now = new Date().toISOString();
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    await db.run('DELETE FROM user_sync_projects WHERE last_synced_at < ?', [cutoff]);

    const incomingBundles = Array.isArray(req.body?.projects) ? req.body.projects : [];
    for (const bundle of incomingBundles) {
      const proj = bundle?.project;
      if (!proj?.id) continue;

      const existingRow = await db.get(
        'SELECT * FROM user_sync_projects WHERE user_key = ? AND project_id = ?',
        [userKey, proj.id]
      );
      const cleanIncomingEntries = sanitizeEntriesForBridge(bundle.entries || []);

      if (existingRow) {
        const storedProj = JSON.parse(String(existingRow.project_json));
        const nextProj =
          String(proj.updatedAt || '') >= String(storedProj.updatedAt || '') ? proj : storedProj;
        const mergedParams = mergeByIdAndUpdatedAt(
          JSON.parse(String(existingRow.parameters_json)),
          bundle.parameters || []
        );
        const mergedEntries = sanitizeEntriesForBridge(
          mergeByIdAndUpdatedAt(JSON.parse(String(existingRow.entries_json)), cleanIncomingEntries)
        );
        const mergedStatuses = mergeByIdAndUpdatedAt(
          JSON.parse(String(existingRow.plant_statuses_json)),
          bundle.plantStatuses || []
        );

        await db.run(
          `UPDATE user_sync_projects
           SET project_json = ?, parameters_json = ?, entries_json = ?, plant_statuses_json = ?, updated_at = ?, last_synced_at = ?
           WHERE user_key = ? AND project_id = ?`,
          [
            JSON.stringify(nextProj),
            JSON.stringify(mergedParams),
            JSON.stringify(mergedEntries),
            JSON.stringify(mergedStatuses),
            nextProj.updatedAt || now,
            now,
            userKey,
            proj.id,
          ]
        );
      } else {
        await db.run(
          `INSERT INTO user_sync_projects
            (user_key, project_id, project_json, parameters_json, entries_json, plant_statuses_json, updated_at, last_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userKey,
            proj.id,
            JSON.stringify(proj),
            JSON.stringify(bundle.parameters || []),
            JSON.stringify(cleanIncomingEntries),
            JSON.stringify(bundle.plantStatuses || []),
            proj.updatedAt || now,
            now,
          ]
        );
      }
    }

    const allRows = await db.all(
      'SELECT * FROM user_sync_projects WHERE user_key = ? ORDER BY updated_at DESC',
      [userKey]
    );
    const projects = allRows.map((r) => ({
      project: JSON.parse(String(r.project_json)),
      parameters: JSON.parse(String(r.parameters_json)),
      entries: JSON.parse(String(r.entries_json)),
      plantStatuses: JSON.parse(String(r.plant_statuses_json)),
    }));

    return res.json({ ok: true, syncedAt: now, projects });
  });

  // ──────────────────────────────────────────────────
  // Pro License & Mayar Webhook (Feature-Flagged)
  // ──────────────────────────────────────────────────
  const PRO_PAYWALL_ENABLED = process.env.PRO_PAYWALL_ENABLED === 'true';
  const MAYAR_CHECKOUT_URL = (process.env.MAYAR_CHECKOUT_URL || '').trim();
  const FREE_PRO_QUOTA = Math.max(0, Number(process.env.FREE_PRO_QUOTA ?? 20));

  function formatLicenseResponse(row) {
    let unlocked = [];
    try {
      unlocked = JSON.parse(String(row.unlocked_project_ids || '[]'));
    } catch {
      unlocked = [];
    }
    const isExpired = row.expires_at ? new Date(String(row.expires_at)).getTime() < Date.now() : false;
    return {
      isPro: row.status === 'active' && !isExpired,
      code: row.code,
      source: row.source,
      plan: row.plan,
      projectQuota: Number(row.project_quota || 1),
      unlockedProjectIds: Array.isArray(unlocked) ? unlocked : [],
      expiresAt: row.expires_at || null,
      email: row.email || null,
    };
  }

  app.get('/api/license/status', async (req, res) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    const deviceId = String(req.query.deviceId || '').trim();

    let row = null;
    if (email) {
      row = await db.get(
        `SELECT * FROM licenses WHERE LOWER(email) = ? AND status = 'active' ORDER BY redeemed_at DESC LIMIT 1`,
        [email]
      );
    }
    if (!row && deviceId) {
      row = await db.get(
        `SELECT * FROM licenses WHERE device_id = ? AND status = 'active' ORDER BY redeemed_at DESC LIMIT 1`,
        [deviceId]
      );
    }

    const promoUsed = Number(
      (await db.get(`SELECT COUNT(*) AS c FROM licenses WHERE source = 'promo_launch'`))?.c || 0
    );
    const userClaimedPromo = email
      ? Boolean(await db.get(`SELECT id FROM licenses WHERE source = 'promo_launch' AND LOWER(email) = ?`, [email]))
      : false;
    const claimAvailable = promoUsed < FREE_PRO_QUOTA && !userClaimedPromo;

    if (!row) {
      return res.json({
        paywallEnabled: PRO_PAYWALL_ENABLED,
        mayarCheckoutUrl: MAYAR_CHECKOUT_URL,
        claimAvailable,
        license: null,
      });
    }
    const license = formatLicenseResponse(row);
    const licenseToken = signToken({ type: 'pro_license', ...license }, 60 * 60 * 24 * 365);
    return res.json({
      paywallEnabled: PRO_PAYWALL_ENABLED,
      mayarCheckoutUrl: MAYAR_CHECKOUT_URL,
      claimAvailable,
      license,
      licenseToken,
    });
  });

  app.post('/api/license/claim-free', authLimiter, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const deviceId = String(req.body?.deviceId || '').trim() || null;
    const projectId = String(req.body?.projectId || '').trim();
    if (!email) {
      return res.status(400).json({ error: 'Silakan login atau isi email akun terlebih dahulu untuk Claim Pro.' });
    }

    const alreadyClaimed = await db.get(
      `SELECT * FROM licenses WHERE source = 'promo_launch' AND LOWER(email) = ? LIMIT 1`,
      [email]
    );
    if (alreadyClaimed) {
      return res.status(409).json({ error: 'Akun ini sudah pernah mengklaim Pro gratis (1 akun = 1 proyek).' });
    }

    const promoUsed = Number(
      (await db.get(`SELECT COUNT(*) AS c FROM licenses WHERE source = 'promo_launch'`))?.c || 0
    );
    if (promoUsed >= FREE_PRO_QUOTA) {
      return res.status(409).json({ error: 'Kuota Claim Pro gratis sudah habis. Silakan lanjutkan melalui Buy Pro.' });
    }

    const nowIso = new Date().toISOString();
    const code = `FREE-${randomBytes(3).toString('hex').toUpperCase()}`;
    const unlocked = projectId ? [projectId] : [];
    await db.run(
      `INSERT INTO licenses (id, code, source, plan, project_quota, unlocked_project_ids, email, device_id, status, redeemed_at, created_at)
       VALUES (?, ?, 'promo_launch', 'pro_per_project', 1, ?, ?, ?, 'active', ?, ?)`,
      [randomUUID(), code, JSON.stringify(unlocked), email, deviceId, nowIso, nowIso]
    );

    const created = await db.get('SELECT * FROM licenses WHERE code = ?', [code]);
    const license = formatLicenseResponse(created);
    const licenseToken = signToken({ type: 'pro_license', ...license }, 60 * 60 * 24 * 365);
    return res.status(201).json({
      ok: true,
      paywallEnabled: PRO_PAYWALL_ENABLED,
      claimAvailable: false,
      license,
      licenseToken,
    });
  });

  app.post('/api/license/redeem', authLimiter, async (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const email = String(req.body?.email || '').trim().toLowerCase() || null;
    const deviceId = String(req.body?.deviceId || '').trim() || null;
    if (!code) return res.status(400).json({ error: 'Kode lisensi wajib diisi.' });

    const row = await db.get('SELECT * FROM licenses WHERE UPPER(code) = ?', [code]);
    if (!row) return res.status(404).json({ error: 'Kode lisensi tidak ditemukan.' });
    if (row.status === 'revoked') return res.status(403).json({ error: 'Kode lisensi sudah dibekukan.' });

    if (row.status === 'active') {
      const sameOwner = (email && row.email && String(row.email).toLowerCase() === email)
        || (deviceId && row.device_id && String(row.device_id) === deviceId);
      if (!sameOwner) {
        return res.status(409).json({ error: 'Kode lisensi sudah digunakan pada akun/perangkat lain.' });
      }
    }

    const nowIso = new Date().toISOString();
    let nextExpires = row.expires_at;
    if (!nextExpires && row.plan === 'pro_6m') {
      nextExpires = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
    } else if (!nextExpires && row.plan === 'pro_12m') {
      nextExpires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    }

    await db.run(
      `UPDATE licenses SET status = 'active', email = COALESCE(?, email), device_id = COALESCE(?, device_id), expires_at = ?, redeemed_at = COALESCE(redeemed_at, ?) WHERE id = ?`,
      [email, deviceId, nextExpires, nowIso, row.id]
    );
    const updated = await db.get('SELECT * FROM licenses WHERE id = ?', [row.id]);
    const license = formatLicenseResponse(updated);
    const licenseToken = signToken({ type: 'pro_license', ...license }, 60 * 60 * 24 * 365);
    return res.json({ ok: true, paywallEnabled: PRO_PAYWALL_ENABLED, license, licenseToken });
  });

  app.post('/api/license/unlock-project', authLimiter, async (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const projectId = String(req.body?.projectId || '').trim();
    if (!code || !projectId) return res.status(400).json({ error: 'Kode dan projectId wajib diisi.' });

    const row = await db.get(`SELECT * FROM licenses WHERE UPPER(code) = ? AND status = 'active'`, [code]);
    if (!row) return res.status(404).json({ error: 'Lisensi aktif tidak ditemukan.' });

    const license = formatLicenseResponse(row);
    if (!license.unlockedProjectIds.includes(projectId)) {
      if (row.plan === 'pro_per_project' && license.unlockedProjectIds.length >= license.projectQuota) {
        return res.status(403).json({ error: 'Kuota proyek untuk lisensi ini sudah penuh.' });
      }
      const nextList = [...license.unlockedProjectIds, projectId];
      await db.run('UPDATE licenses SET unlocked_project_ids = ? WHERE id = ?', [JSON.stringify(nextList), row.id]);
    }
    const updated = await db.get('SELECT * FROM licenses WHERE id = ?', [row.id]);
    const finalLicense = formatLicenseResponse(updated);
    const licenseToken = signToken({ type: 'pro_license', ...finalLicense }, 60 * 60 * 24 * 365);
    return res.json({ ok: true, license: finalLicense, licenseToken });
  });

  app.post('/api/webhooks/mayar', async (req, res) => {
    const secret = (process.env.MAYAR_WEBHOOK_SECRET || '').trim();
    const incomingToken = String(req.headers['x-callback-token'] || req.headers['x-mayar-signature'] || '').trim();
    if (secret && incomingToken !== secret) {
      return res.status(403).json({ error: 'Webhook signature tidak valid.' });
    }

    const body = req.body || {};
    const event = String(body.event || '');
    if (event !== 'payment.received') {
      return res.json({ ok: true, ignored: true });
    }

    const data = body.data || {};
    const buyerEmail = String(data.customerEmail || data.email || '').trim().toLowerCase();
    const buyerName = String(data.customerName || data.name || buyerEmail).trim();
    const productName = String(data.productName || data.productTitle || '').toLowerCase();
    const amount = Number(data.amount || 0);
    const plan = (productName.includes('unlimited') || productName.includes('12') || productName.includes('dosen') || amount >= 45000)
      ? 'pro_12m'
      : 'pro_per_project';
    const expiresAt = plan === 'pro_12m' ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString() : null;
    const code = `AGRO-${randomBytes(3).toString('hex').toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();

    await db.run(
      `INSERT INTO licenses (id, code, source, plan, project_quota, unlocked_project_ids, email, status, expires_at, redeemed_at, created_at)
       VALUES (?, ?, 'mayar', ?, 1, '[]', ?, ?, ?, ?, ?)`,
      [randomUUID(), code, plan, buyerEmail || null, buyerEmail ? 'active' : 'unused', expiresAt, buyerEmail ? nowIso : null, nowIso]
    );

    if (buyerEmail) {
      sendProPurchaseReceipt({ email: buyerEmail, name: buyerName, code, plan, expiresAt }).catch((e) => {
        console.warn('Gagal kirim email bukti pembelian Pro:', e.message);
      });
    }
    return res.json({ ok: true, code, plan });
  });

  app.post('/api/admin/licenses', async (req, res) => {
    const key = req.headers['x-admin-key'] || req.query.key;
    const user = await verifyBearerWithDb(db, req);
    if (key !== adminKey && user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin key tidak valid.' });
    }
    const { plan = 'pro_per_project', source = 'lynk', count = 1, projectQuota = 1 } = req.body || {};
    const n = Math.min(50, Math.max(1, Number(count) || 1));
    const nowIso = new Date().toISOString();
    const codes = [];
    for (let i = 0; i < n; i++) {
      const code = `AGRO-${randomBytes(3).toString('hex').toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
      await db.run(
        `INSERT INTO licenses (id, code, source, plan, project_quota, unlocked_project_ids, status, created_at)
         VALUES (?, ?, ?, ?, ?, '[]', 'unused', ?)`,
        [randomUUID(), code, source, plan, Number(projectQuota) || 1, nowIso]
      );
      codes.push(code);
    }
    return res.status(201).json({ ok: true, codes });
  });

  // ──────────────────────────────────────────────────
  // User Count & Developer Telemetry Endpoints
  // ──────────────────────────────────────────────────
  app.get('/api/stats/summary', async (_req, res) => {
    const users = Number((await db.get('SELECT COUNT(*) AS count FROM users'))?.count || 0);
    const paramTemplates = Number((await db.get('SELECT COUNT(*) AS count FROM parameter_templates'))?.count || 0);
    const communityParams = Number((await db.get('SELECT COUNT(*) AS count FROM parameter_templates WHERE is_official = 0'))?.count || 0);
    const researchTemplates = Number((await db.get('SELECT COUNT(*) AS count FROM research_templates'))?.count || 0);
    res.json({ users, paramTemplates, communityParams, researchTemplates });
  });

  app.get('/api/admin/stats', async (req, res) => {
    const key = req.headers['x-admin-key'] || req.query.key;
    const user = await verifyBearerWithDb(db, req);
    if (key !== adminKey && user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin key tidak valid.' });
    }

    const totalUsers = Number((await db.get('SELECT COUNT(*) AS c FROM users'))?.c || 0);
    const totalLogins = Number((await db.get('SELECT COUNT(*) AS c FROM login_events'))?.c || 0);
    const activeSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const activeUsers30d = Number((await db.get('SELECT COUNT(DISTINCT user_id) AS c FROM login_events WHERE created_at >= ?', [activeSince]))?.c || 0);
    const loginsByPlatform = (await db.all('SELECT platform, COUNT(*) AS count FROM login_events GROUP BY platform ORDER BY count DESC'))
      .map((r) => ({ platform: r.platform, count: Number(r.count) }));
    const recentUsers = await db.all('SELECT id, name, email, institution, auth_provider, created_at, last_login_at FROM users ORDER BY created_at DESC LIMIT 30');
    const topParameters = (await db.all('SELECT id, name, category, commodity, author_name, is_official, usage_count, created_at FROM parameter_templates ORDER BY usage_count DESC, created_at DESC LIMIT 30'))
      .map((p) => ({ ...p, usage_count: Number(p.usage_count) }));

    res.json({
      totalUsers,
      activeUsers30d,
      totalLogins,
      loginsByPlatform,
      recentUsers,
      topParameters,
    });
  });

  app.get('/admin', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>AgroNote Server Admin</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #F3F4EE; color: #23281F; margin: 0; padding: 24px; }
    .wrap { max-width: 960px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #DCDFD3; border-radius: 10px; padding: 16px 20px; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .stat { font-size: 28px; font-weight: 700; color: #3F7D4A; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid #DCDFD3; }
    input, button { padding: 8px 12px; border-radius: 6px; border: 1px solid #B8BCAD; }
    button { background: #3F7D4A; color: #fff; border: none; cursor: pointer; font-weight: 600; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>AgroNote Server — Statistik Pengguna & Bank Template</h1>
    <div class="card">
      <input id="key" type="password" placeholder="Masukkan ADMIN_KEY (dev: agronote-admin-dev)" style="width:280px" />
      <button onclick="load()">Muat Statistik</button>
    </div>
    <div id="out"></div>
  </div>
  <script>
    async function load() {
      const key = document.getElementById('key').value;
      const res = await fetch('/api/admin/stats', { headers: { 'x-admin-key': key } });
      const data = await res.json();
      if (!res.ok) { document.getElementById('out').innerHTML = '<div class="card">' + data.error + '</div>'; return; }
      document.getElementById('out').innerHTML = \`
        <div class="grid">
          <div class="card"><div>Total Pengguna</div><div class="stat">\${data.totalUsers}</div></div>
          <div class="card"><div>Aktif 30 Hari</div><div class="stat">\${data.activeUsers30d}</div></div>
          <div class="card"><div>Total Login</div><div class="stat">\${data.totalLogins}</div></div>
          <div class="card"><div>Platform</div><div>\${data.loginsByPlatform.map(p => p.platform + ': ' + p.count).join('<br>') || '-'}</div></div>
        </div>
        <div class="card">
          <h3>Pengguna Terbaru</h3>
          <table><tr><th>Nama</th><th>Email / ID</th><th>Instansi</th><th>Metode</th><th>Login Terakhir</th></tr>
          \${data.recentUsers.map(u => '<tr><td>'+u.name+'</td><td>'+u.email+'</td><td>'+(u.institution||'-')+'</td><td>'+(u.auth_provider||'-')+'</td><td>'+String(u.last_login_at).slice(0,10)+'</td></tr>').join('')}
          </table>
        </div>
        <div class="card">
          <h3>Bank Parameter Terpopuler</h3>
          <table><tr><th>Parameter</th><th>Kategori</th><th>Komoditas</th><th>Pembuat</th><th>Dipakai</th></tr>
          \${data.topParameters.map(p => '<tr><td>'+p.name+'</td><td>'+p.category+'</td><td>'+p.commodity+'</td><td>'+p.author_name+'</td><td>'+p.usage_count+'x</td></tr>').join('')}
          </table>
        </div>\`;
    }
  </script>
</body>
</html>`);
  });

  app.locals.db = db;
  return app;
}
