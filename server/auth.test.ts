import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
