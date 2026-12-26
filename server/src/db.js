import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createClient } from '@libsql/client';

export async function createDatabase({
  dbUrl = process.env.TURSO_DATABASE_URL || process.env.DB_PATH || 'file:./data/agronote.db',
  authToken = process.env.TURSO_AUTH_TOKEN || undefined,
} = {}) {
  let normalizedUrl = dbUrl;
  if (normalizedUrl === ':memory:') {
    normalizedUrl = ':memory:';
  } else if (!normalizedUrl.includes('://') && !normalizedUrl.startsWith('file:')) {
    normalizedUrl = `file:${normalizedUrl}`;
  }

  if (normalizedUrl.startsWith('file:') && normalizedUrl !== 'file::memory:') {
    const filePath = normalizedUrl.slice(5);
    mkdirSync(dirname(filePath), { recursive: true });
  }

  const client = createClient({
    url: normalizedUrl,
    authToken: authToken || undefined,
  });

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      username TEXT,
      name TEXT NOT NULL,
      institution TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      auth_provider TEXT NOT NULL DEFAULT 'server',
      role TEXT NOT NULL DEFAULT 'researcher',
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'web',
      app_version TEXT DEFAULT '1.0.0',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS parameter_templates (
      id TEXT PRIMARY KEY,
      fingerprint TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      commodity TEXT NOT NULL DEFAULT 'Umum',
      description TEXT DEFAULT '',
      schema_json TEXT NOT NULL,
      author_id TEXT,
      author_name TEXT DEFAULT 'Komunitas',
      is_official INTEGER NOT NULL DEFAULT 0,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS research_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      commodity TEXT NOT NULL DEFAULT 'Umum',
      design_type TEXT NOT NULL,
      description TEXT DEFAULT '',
      config_json TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      author_id TEXT,
      author_name TEXT DEFAULT 'Komunitas',
      is_official INTEGER NOT NULL DEFAULT 0,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collab_rooms (
      code TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      project_json TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      entries_json TEXT NOT NULL DEFAULT '[]',
      plant_statuses_json TEXT NOT NULL DEFAULT '[]',
      members_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS google_refresh_tokens (
      email TEXT PRIMARY KEY,
      refresh_token_enc TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sync_projects (
      user_key TEXT NOT NULL,
      project_id TEXT NOT NULL,
      project_json TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      entries_json TEXT NOT NULL DEFAULT '[]',
      plant_statuses_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      last_synced_at TEXT NOT NULL,
      PRIMARY KEY (user_key, project_id)
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS licenses (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      source TEXT NOT NULL,
      plan TEXT NOT NULL,
      project_quota INTEGER NOT NULL DEFAULT 1,
      unlocked_project_ids TEXT NOT NULL DEFAULT '[]',
      email TEXT,
      device_id TEXT,
      status TEXT NOT NULL DEFAULT 'unused',
      expires_at TEXT,
      redeemed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_param_cat ON parameter_templates(category);
    CREATE INDEX IF NOT EXISTS idx_param_usage ON parameter_templates(usage_count DESC);
    CREATE INDEX IF NOT EXISTS idx_login_created ON login_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_sync_last ON user_sync_projects(last_synced_at);
    CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets(LOWER(email));
    CREATE INDEX IF NOT EXISTS idx_licenses_email ON licenses(LOWER(email));
  `);

  try {
    await client.execute(`ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'server'`);
  } catch {
    // Column already exists
  }
  try {
    await client.execute(`ALTER TABLE users ADD COLUMN username TEXT`);
  } catch {
    // Column already exists
  }
  try {
    await client.execute(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(LOWER(username)) WHERE username IS NOT NULL AND username != ''`);
  } catch {
    // Index already exists or unsupported partial index
  }
  try {
    await client.execute(`ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1`);
  } catch {
    // Column already exists
  }
  try {
    await client.execute(`ALTER TABLE users ADD COLUMN avatar_url TEXT`);
  } catch {
    // Column already exists
  }
  try {
    await client.execute(`ALTER TABLE users ADD COLUMN hide_avatar INTEGER NOT NULL DEFAULT 0`);
  } catch {
    // Column already exists
  }

  return {
    client,
    async get(sql, args = []) {
      const res = await client.execute({ sql, args });
      return res.rows[0] || null;
    },
    async all(sql, args = []) {
      const res = await client.execute({ sql, args });
      return res.rows;
    },
    async run(sql, args = []) {
      const res = await client.execute({ sql, args });
      return { changes: res.rowsAffected };
    },
  };
}
