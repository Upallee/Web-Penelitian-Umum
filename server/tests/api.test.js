import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { validateSecurityConfig } from '../src/auth.js';

describe('AgroNote Server API', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = await createApp({ dbUrl: ':memory:' });
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('registers, logs in, and tracks user telemetry', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Hafiz Peneliti',
        username: 'hafiz_p',
        email: 'hafiz@example.com',
        password: 'password123',
        institution: 'Fakultas Pertanian',
        platform: 'android',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.token);
    assert.equal(regData.user.email, 'hafiz@example.com');

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'hafiz_p',
        password: 'password123',
        platform: 'ios_pwa',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.ok(loginData.token);

    const adminRes = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { 'x-admin-key': 'agronote-admin-dev' },
    });
    assert.equal(adminRes.status, 200);
    const stats = await adminRes.json();
    assert.equal(stats.totalUsers, 1);
    assert.equal(stats.totalLogins, 2);
  });

  it('seeds official templates and saves community-created parameters', async () => {
    const listRes = await fetch(`${baseUrl}/api/templates/parameters`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.ok(listData.items.length >= 10);

    const createRes = await fetch(`${baseUrl}/api/templates/parameters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Diameter Batang',
        category: 'pertumbuhan',
        commodity: 'Cabai Rawit',
        description: 'Diukur 5 cm di atas permukaan tanah dengan jangka sorong',
        authorName: 'Peneliti Cabai',
        schema: {
          key: 'diameter_batang',
          name: 'Diameter Batang',
          category: 'pertumbuhan',
          scope: 'per_sampel',
          inputType: 'number',
          unit: 'mm',
          step: 0.1,
          decimals: 2,
          minWarning: 1,
          maxWarning: 50,
          subSampleCount: 1,
          scheduleMode: 'hst',
          hstSchedule: [14, 28, 42],
          allowPhoto: false,
          allowNote: true,
        },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.name, 'Diameter Batang');

    const searchRes = await fetch(`${baseUrl}/api/templates/parameters?q=diameter`);
    const searchData = await searchRes.json();
    assert.equal(searchData.items.length, 1);
    assert.equal(searchData.items[0].commodity, 'Cabai Rawit');

    // Near-duplicate with parenthetical unit & unit alias should merge, not create a new row
    const dupRes = await fetch(`${baseUrl}/api/templates/parameters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Diameter Batang (mm)',
        category: 'pertumbuhan',
        commodity: 'Tomat',
        schema: {
          key: 'diameter_batang',
          name: 'Diameter Batang (mm)',
          category: 'pertumbuhan',
          scope: 'per_sampel',
          inputType: 'number',
          unit: 'mm',
          step: 0.5,
          subSampleCount: 1,
          scheduleMode: 'hst',
          hstSchedule: [14, 21],
          allowPhoto: false,
          allowNote: true,
        },
      }),
    });
    assert.equal(dupRes.status, 200);
    const dupData = await dupRes.json();
    assert.equal(dupData.duplicated, true);
    assert.equal(dupData.usageCount, 2);
  });

  it('creates a collaboration room, allows teammate join by code, and merges entries', async () => {
    const createRoom = await fetch(`${baseUrl}/api/collab/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerName: 'Hafiz',
        project: { id: 'proj-collab-1', name: 'Penelitian Tim', surveyors: ['Hafiz'], updatedAt: '2026-12-06T10:00:00Z' },
        parameters: [{ id: 'p-1', name: 'Tinggi', createdAt: '2026-12-06T10:00:00Z' }],
        entries: [{ id: 'obs-1', primaryValue: 15, updatedAt: '2026-12-06T10:00:00Z' }],
        plantStatuses: [],
      }),
    });
    assert.equal(createRoom.status, 201);
    const room = await createRoom.json();
    assert.match(room.code, /^AGRO-[A-Z0-9]{4}$/);

    const joinRes = await fetch(`${baseUrl}/api/collab/rooms/${room.code}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberName: 'Budi' }),
    });
    assert.equal(joinRes.status, 200);
    const joined = await joinRes.json();
    assert.ok(joined.project.surveyors.includes('Budi'));
    assert.equal(joined.entries.length, 1);

    const syncRes = await fetch(`${baseUrl}/api/collab/rooms/${room.code}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entries: [{ id: 'obs-2', primaryValue: 22, updatedAt: '2026-12-06T11:00:00Z' }],
      }),
    });
    assert.equal(syncRes.status, 200);
    const synced = await syncRes.json();
    assert.equal(synced.entries.length, 2);
  });

  it('tracks local and google users via identify endpoint', async () => {
    const idRes = await fetch(`${baseUrl}/api/auth/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUserId: 'dev-123',
        name: 'Sari',
        institution: 'IPB',
        authProvider: 'local',
        platform: 'android',
      }),
    });
    assert.equal(idRes.status, 200);
    const data = await idRes.json();
    assert.equal(data.ok, true);
  });

  it('syncs per-user projects and strips photoDataUrl when driveFileId is present', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'hafiz_p', password: 'password123' }),
    });
    const { token } = await loginRes.json();

    const syncRes = await fetch(`${baseUrl}/api/sync/user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        projects: [
          {
            project: { id: 'p-sync-1', name: 'Sync Cabai', updatedAt: '2026-12-18T10:00:00Z' },
            parameters: [{ id: 'prm-1', name: 'Tinggi', updatedAt: '2026-12-18T10:00:00Z' }],
            entries: [
              {
                id: 'e-drive',
                driveFileId: 'drive_abc123',
                photoDataUrl: 'data:image/jpeg;base64,HUGE_BASE64',
                primaryValue: 25,
                updatedAt: '2026-12-18T10:00:00Z',
              },
            ],
            plantStatuses: [],
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 200);
    const synced = await syncRes.json();
    assert.equal(synced.projects.length, 1);
    assert.equal(synced.projects[0].entries[0].driveFileId, 'drive_abc123');
    assert.equal(synced.projects[0].entries[0].photoDataUrl, undefined);
  });

  it('rejects unauthenticated google identify and prevents overwriting server profiles', async () => {
    const fakeGoogleRes = await fetch(`${baseUrl}/api/auth/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUserId: 'x',
        name: 'Hacker',
        email: 'hafiz@example.com',
        authProvider: 'google',
      }),
    });
    assert.equal(fakeGoogleRes.status, 401);

    const localSpoofRes = await fetch(`${baseUrl}/api/auth/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceUserId: 'hafiz@example.com',
        name: 'Spoofed Name',
        email: 'hafiz@example.com',
        authProvider: 'local',
      }),
    });
    assert.equal(localSpoofRes.status, 200);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'hafiz_p', password: 'password123' }),
    });
    const loginData = await loginRes.json();
    assert.equal(loginData.user.name, 'Hafiz Peneliti');
  });

  it('revokes old JWT tokens on logout and password change via token_version', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'hafiz_p', password: 'password123' }),
    });
    const { token: token1 } = await loginRes.json();

    const meOk = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(meOk.status, 200);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(logoutRes.status, 200);

    // Old token must now be rejected
    const meRevoked = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(meRevoked.status, 401);

    // Re-login and change password
    const loginRes2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'hafiz_p', password: 'password123' }),
    });
    const { token: token2 } = await loginRes2.json();

    const cpRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
      body: JSON.stringify({ currentPassword: 'password123', newPassword: 'newpassword456' }),
    });
    assert.equal(cpRes.status, 200);
    const cpData = await cpRes.json();
    assert.ok(cpData.token);

    // token2 must be revoked, new token must work
    const oldAfterCp = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(oldAfterCp.status, 401);

    const newAfterCp = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${cpData.token}` },
    });
    assert.equal(newAfterCp.status, 200);
  });

  it('requires strong JWT_SECRET and ADMIN_KEY in production', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevJwt = process.env.JWT_SECRET;
    const prevAdmin = process.env.ADMIN_KEY;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      delete process.env.ADMIN_KEY;
      assert.throws(() => validateSecurityConfig(), /JWT_SECRET/);

      process.env.JWT_SECRET = 'a'.repeat(32);
      process.env.ADMIN_KEY = 'b'.repeat(16);
      assert.doesNotThrow(() => validateSecurityConfig());
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
      else delete process.env.JWT_SECRET;
      if (prevAdmin !== undefined) process.env.ADMIN_KEY = prevAdmin;
      else delete process.env.ADMIN_KEY;
    }
  });
});
