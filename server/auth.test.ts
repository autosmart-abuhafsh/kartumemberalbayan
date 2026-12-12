import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApiApp } from './app';
import { signAuthToken, verifyAuthToken } from './security';
import { openSqliteDatabase } from './sqliteAdapter';
import { ensureDbReady, getDbEngine } from './db';

test('signAuthToken and verifyAuthToken validate payload, type, expiry, and tamper resistance', () => {
  const secret = 'test-albayan-secret';
  const valid = signAuthToken(
    {
      type: 'session',
      uid: 'usr-1',
      username: 'superadmin',
      fullName: 'Super Admin',
      role: 'super_admin',
      memberId: null,
      exp: Date.now() + 60_000,
    },
    secret
  );

  const decoded = verifyAuthToken(valid, 'session', secret);
  assert.ok(decoded);
  assert.equal(decoded.uid, 'usr-1');
  assert.equal(decoded.username, 'superadmin');
  assert.equal(decoded.role, 'super_admin');

  // Wrong expected type
  assert.equal(verifyAuthToken(valid, 'mfa', secret), null);

  // Tampered token
  const parts = valid.split('.');
  const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}xx`;
  assert.equal(verifyAuthToken(tampered, 'session', secret), null);

  // Expired token
  const expired = signAuthToken(
    {
      type: 'mfa',
      uid: 'usr-1',
      username: 'superadmin',
      fullName: 'Super Admin',
      role: 'super_admin',
      memberId: null,
      exp: Date.now() - 1000,
    },
    secret
  );
  assert.equal(verifyAuthToken(expired, 'mfa', secret), null);
});

test('sql.js adapter works without native bindings and persists writes to disk', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'albayan-sqljs-'));
  const dbPath = path.join(tmpDir, 'test.db');

  try {
    const first = await openSqliteDatabase(dbPath, { preferNative: false });
    assert.equal(first.engine, 'sql.js');
    first.db.exec('CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT NOT NULL)');
    const tx = first.db.transaction(() => {
      first.db.prepare('INSERT INTO items (id, name) VALUES (?, ?)').run('1', 'Al Bayan');
      first.db.prepare('INSERT INTO items (id, name) VALUES (?, ?)').run('2', 'Tahfidz');
    });
    tx();
    first.db.close();

    // Reopen from persisted file
    const second = await openSqliteDatabase(dbPath, { preferNative: false });
    const rows = second.db.prepare('SELECT * FROM items ORDER BY id ASC').all() as Array<{
      id: string;
      name: string;
    }>;
    assert.equal(rows.length, 2);
    assert.equal(rows[0].name, 'Al Bayan');
    assert.equal(rows[1].name, 'Tahfidz');
    second.db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ensureDbReady initializes database and seeds required tables cleanly', async () => {
  const db = await ensureDbReady();
  assert.ok(getDbEngine() === 'better-sqlite3' || getDbEngine() === 'sql.js');
  const mfaRow = db.prepare("SELECT value FROM settings WHERE key = 'mfa_security'").get() as
    | { value: string }
    | undefined;
  assert.ok(mfaRow);
  const superAdminCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number }
  ).cnt;
  assert.ok(superAdminCount >= 1);
});

test('Admin Padlock Gate (2026) protects admin login and pre-login Apps Script endpoint', async () => {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    // 1. Wrong gate code rejected
    const badGate = await fetch(`${base}/api/auth/unlock-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gateCode: '9999' }),
    });
    assert.equal(badGate.status, 401);

    // 2. Admin login blocked without gateToken
    const blockedLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'superadmin', password: 'albayan2026', portal: 'admin' }),
    });
    assert.equal(blockedLogin.status, 403);

    // 3. Pre-login Apps Script connect blocked without gateToken
    const blockedScript = await fetch(`${base}/api/auth/apps-script/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webAppUrl: 'https://script.google.com/macros/s/test/exec' }),
    });
    assert.equal(blockedScript.status, 403);

    // 4. Correct gate code '2026' unlocks gate
    const okGate = await fetch(`${base}/api/auth/unlock-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gateCode: '2026' }),
    });
    assert.equal(okGate.status, 200);
    const gateData = (await okGate.json()) as { ok: boolean; gateToken: string };
    assert.equal(gateData.ok, true);
    assert.ok(gateData.gateToken);

    // 5. SSRF URL rejected on gate-protected Apps Script endpoint
    const ssrfRes = await fetch(`${base}/api/auth/apps-script/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gateToken: gateData.gateToken,
        webAppUrl: 'http://127.0.0.1:8080/exec',
        autoSync: true,
      }),
    });
    assert.equal(ssrfRes.status, 400);

    // 6. Admin login succeeds with valid gateToken and completes MFA (292802)
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'superadmin',
        password: 'albayan2026',
        portal: 'admin',
        gateToken: gateData.gateToken,
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = (await loginRes.json()) as { mfaRequired?: boolean; mfaToken?: string };
    assert.equal(loginData.mfaRequired, true);
    assert.ok(loginData.mfaToken);

    const mfaRes = await fetch(`${base}/api/auth/verify-mfa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mfaToken: loginData.mfaToken,
        mfaPassword: process.env.ADMIN_MFA_PASSWORD?.trim() || '292802',
        mfaPin: process.env.ADMIN_MFA_PIN?.trim() || '292802',
      }),
    });
    assert.equal(mfaRes.status, 200);
    const mfaData = (await mfaRes.json()) as { token: string; user: { role: string } };
    assert.ok(mfaData.token);
    assert.equal(mfaData.user.role, 'super_admin');
  } finally {
    server.close();
  }
});

test('Apps Script templates operate without Secret Token requirement', async () => {
  const { generateCodeGs, generateSetupGs } = await import('../src/utils/appsScriptTemplates');
  const codeGs = generateCodeGs();
  const setupGs = generateSetupGs();
  assert.equal(codeGs.includes('ALBAYAN_SECRET'), false);
  assert.equal(codeGs.includes('verifySecret'), false);
  assert.equal(setupGs.includes('ALBAYAN_SECRET'), false);
});

test('Compiled Vercel serverless handler api/index.mjs runs in Node ESM and unlocks padlock 2026', async () => {
  const handlerPath = path.resolve(process.cwd(), 'api/index.mjs');
  assert.equal(fs.existsSync(handlerPath), true, 'api/index.mjs must be built before running test');
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';

  const mod = (await import(handlerPath)) as {
    default: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> | void;
  };
  const server = http.createServer((req, res) => {
    void mod.default(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const healthJson = (await health.json()) as { ok: boolean; engine: string; vercel: boolean };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.engine, 'sql.js');
    assert.equal(healthJson.vercel, true);

    const status = await fetch(`${base}/api/auth/status`);
    assert.equal(status.status, 200);

    const unlock = await fetch(`${base}/api/auth/unlock-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gateCode: '2026' }),
    });
    assert.equal(unlock.status, 200);
    const unlockJson = (await unlock.json()) as { ok: boolean; gateToken: string };
    assert.equal(unlockJson.ok, true);
    assert.ok(unlockJson.gateToken);
  } finally {
    server.close();
    if (prevVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = prevVercel;
    }
  }
});
