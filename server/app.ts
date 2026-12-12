import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  CardStatus,
  CardTemplate,
  InstitutionSettings,
  Member,
  MemberCard,
  UserRole,
} from '../src/types';
import {
  canPerformAction,
  computeDashboardMetrics,
  generateMemberCode,
  mapCardStatusToVerificationCode,
  normalizeWhatsapp,
  type PermissionAction,
  validateAppsScriptUrl,
  validateMemberInput,
  validateSixDigitPin,
} from '../src/utils/domain';
import {
  buildCardSnapshot,
  cleanupExpiredMfaChallenges,
  ensureDbReady,
  getAppsScriptPublicConfig,
  getAppsScriptServerConfig,
  getDb,
  getDbEngine,
  getMfaSecuritySummary,
  getSettings,
  isVercelRuntime,
  listTemplatesFromDb,
  logActivity,
  mapMemberRow,
  runSafeMigration,
  saveAppsScriptServerConfig,
  saveMfaSecurityConfig,
  saveSettings,
  saveTemplateToDb,
  verifyAdminMfaCredentials,
} from './db';
import {
  generateId,
  generateVerificationToken,
  hashPassword,
  hashSessionToken,
  sanitizeText,
  signAuthToken,
  timingSafeStringEqual,
  validateImagePayload,
  verifyAuthToken,
  verifyPassword,
} from './security';
import type { SqliteDatabase } from './sqliteAdapter';

interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  memberId: string | null;
}

interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  sessionTokenHash?: string;
  sessionExpiresAt?: string;
}

const SESSION_DURATION_MS = 1000 * 60 * 60 * 12; // 12 hours
const MFA_CHALLENGE_DURATION_MS = 1000 * 60 * 10; // 10 minutes

function createSessionForUser(user: AuthenticatedUser): string {
  const db = getDb();
  const now = new Date();
  const expiresMs = now.getTime() + SESSION_DURATION_MS;
  const expiresAt = new Date(expiresMs).toISOString();
  const token = signAuthToken({
    type: 'session',
    uid: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    memberId: user.memberId,
    exp: expiresMs,
  });
  const tokenHash = hashSessionToken(token);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, user.id, expiresAt, now.toISOString());
  return token;
}

function createMfaChallengeForUser(user: AuthenticatedUser): string {
  const db = getDb();
  cleanupExpiredMfaChallenges(db);
  const now = new Date();
  const expiresMs = now.getTime() + MFA_CHALLENGE_DURATION_MS;
  const expiresAt = new Date(expiresMs).toISOString();
  const token = signAuthToken({
    type: 'mfa',
    uid: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    memberId: user.memberId,
    exp: expiresMs,
  });
  const tokenHash = hashSessionToken(token);
  db.prepare(
    'INSERT INTO mfa_challenges (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, user.id, expiresAt, now.toISOString());
  return token;
}

function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  const rawToken = header.slice(7).trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Token sesi tidak valid.' });
    return;
  }

  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const revoked = db
    .prepare('SELECT token_hash FROM revoked_tokens WHERE token_hash = ?')
    .get(tokenHash) as { token_hash: string } | undefined;
  if (revoked) {
    res.status(401).json({ error: 'Sesi telah keluar. Silakan masuk kembali.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT s.token_hash, s.expires_at, u.id, u.username, u.full_name, u.role, u.member_id, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        expires_at: string;
        id: string;
        username: string;
        full_name: string;
        role: UserRole;
        member_id: string | null;
        is_active: number;
      }
    | undefined;

  if (row) {
    if (!row.is_active) {
      res.status(401).json({ error: 'Sesi tidak valid atau akun dinonaktifkan.' });
      return;
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      res.status(401).json({ error: 'Sesi telah berakhir. Silakan masuk kembali.' });
      return;
    }
    req.user = {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      role: row.role,
      memberId: row.member_id,
    };
    req.sessionTokenHash = tokenHash;
    req.sessionExpiresAt = row.expires_at;
    next();
    return;
  }

  // Stateless HMAC fallback for multi-instance serverless environments
  const verifiedPayload = verifyAuthToken(rawToken, 'session');
  if (!verifiedPayload) {
    res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
    return;
  }

  const dbUser = db
    .prepare('SELECT id, username, full_name, role, member_id, is_active FROM users WHERE id = ?')
    .get(verifiedPayload.uid) as
    | {
        id: string;
        username: string;
        full_name: string;
        role: UserRole;
        member_id: string | null;
        is_active: number;
      }
    | undefined;

  if (dbUser) {
    if (!dbUser.is_active) {
      res.status(401).json({ error: 'Sesi tidak valid atau akun dinonaktifkan.' });
      return;
    }
    req.user = {
      id: dbUser.id,
      username: dbUser.username,
      fullName: dbUser.full_name,
      role: dbUser.role,
      memberId: dbUser.member_id,
    };
  } else {
    req.user = {
      id: verifiedPayload.uid,
      username: verifiedPayload.username,
      fullName: verifiedPayload.fullName,
      role: verifiedPayload.role,
      memberId: verifiedPayload.memberId,
    };
  }
  req.sessionTokenHash = tokenHash;
  req.sessionExpiresAt = new Date(verifiedPayload.exp).toISOString();
  next();
}

function requireAction(action: PermissionAction) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !canPerformAction(req.user.role, action)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

function getAllMembersWithLatestCard(): Member[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.*,
              mc.id AS card_id,
              mc.status AS card_status,
              mc.verification_token AS card_token,
              mc.version AS card_version
       FROM members m
       LEFT JOIN member_cards mc ON mc.id = (
         SELECT id FROM member_cards WHERE member_id = m.id ORDER BY updated_at DESC LIMIT 1
       )
       ORDER BY m.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapMemberRow);
}

function getAllCardsWithMembers(): MemberCard[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT mc.*, ct.name AS template_name, m.member_code AS m_code, m.full_name AS m_name,
              m.category AS m_category, m.status AS m_status, m.photo_url AS m_photo,
              m.class_name AS m_class, m.position AS m_position, m.division AS m_division
       FROM member_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN card_templates ct ON ct.id = mc.template_id
       ORDER BY mc.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    templateId: String(r.template_id),
    verificationToken: String(r.verification_token),
    status: String(r.status) as CardStatus,
    version: Number(r.version),
    issuedAt: r.issued_at ? String(r.issued_at) : null,
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    snapshot: JSON.parse(String(r.snapshot_json)),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    templateName: r.template_name ? String(r.template_name) : 'Template',
  }));
}

function buildAppsScriptSyncPayload(db: SqliteDatabase) {
  const settings = getSettings(db);
  const members = getAllMembersWithLatestCard();
  const cards = getAllCardsWithMembers();
  const templates = listTemplatesFromDb(db);
  const announcements = db
    .prepare('SELECT * FROM announcements ORDER BY is_pinned DESC, created_at DESC LIMIT 100')
    .all()
    .map((r: any) => ({
      id: r.id,
      title: r.title,
      content: r.content,
      targetCategory: r.target_category,
      isPinned: Boolean(r.is_pinned),
      createdBy: r.created_by,
      createdAt: r.created_at,
    }));
  const verifications = db
    .prepare('SELECT * FROM verifications ORDER BY verified_at DESC LIMIT 150')
    .all()
    .map((r: any) => ({
      id: r.id,
      cardId: r.card_id,
      token: r.token,
      resultStatus: r.result_status,
      userAgent: r.user_agent,
      verifiedAt: r.verified_at,
    }));
  const activityLogs = db
    .prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 150')
    .all()
    .map((r: any) => ({
      id: r.id,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      detail: r.detail,
      createdAt: r.created_at,
    }));

  return {
    settings,
    members,
    cards,
    templates: templates.map((t) => ({
      id: t.id,
      name: t.name,
      categoryTarget: t.categoryTarget,
      orientation: t.orientation,
      widthMm: t.widthMm,
      heightMm: t.heightMm,
      isDefault: t.isDefault,
      updatedAt: t.updatedAt,
    })),
    announcements,
    verifications,
    activityLogs,
  };
}

async function invokeAppsScript(
  webAppUrl: string,
  secret: string,
  action: 'ping' | 'sync_all' | 'pull_all',
  data?: unknown
): Promise<Record<string, any>> {
  const urlCheck = validateAppsScriptUrl(webAppUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || 'URL Web App Google Apps Script belum diisi.');
  }

  const response = await fetch(urlCheck.normalizedUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      action,
      secret,
      data,
    }),
    redirect: 'follow',
    signal: AbortSignal.timeout(9000),
  });

  if (response.url) {
    const finalParsed = new URL(response.url);
    const finalHost = finalParsed.hostname.toLowerCase();
    if (
      finalParsed.protocol !== 'https:' ||
      (finalHost !== 'script.google.com' && finalHost !== 'script.googleusercontent.com')
    ) {
      throw new Error('Redirect tujuan Apps Script berada di luar domain resmi Google.');
    }
  }

  const rawText = await response.text();
  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      `Respon Apps Script bukan JSON valid (HTTP ${response.status}). Pastikan akses Web App disetel ke "Anyone".`
    );
  }

  if (!response.ok || parsed.ok === false) {
    throw new Error(parsed.error || `Gagal sinkronisasi ke Apps Script (HTTP ${response.status}).`);
  }

  return parsed;
}

function scheduleAppsScriptAutoSync(): void {
  setTimeout(() => {
    void (async () => {
      try {
        const db = getDb();
        const cfg = getAppsScriptServerConfig(db);
        if (!cfg.autoSync || !cfg.webAppUrl) return;
        const urlCheck = validateAppsScriptUrl(cfg.webAppUrl);
        if (!urlCheck.valid || !urlCheck.normalizedUrl) return;

        const payload = buildAppsScriptSyncPayload(db);
        await invokeAppsScript(urlCheck.normalizedUrl, cfg.secret, 'sync_all', payload);
        saveAppsScriptServerConfig(db, {
          lastSyncAt: new Date().toISOString(),
          lastSyncStatus: 'Sinkronisasi otomatis berhasil',
        });
      } catch (err: any) {
        try {
          const db = getDb();
          saveAppsScriptServerConfig(db, {
            lastSyncStatus: `Gagal sinkron otomatis: ${sanitizeText(err?.message || 'Timeout', 120)}`,
          });
        } catch {
          // Ignore background error
        }
      }
    })();
  }, 15);
}

const PERMANENT_ADMIN_GATE_CODE = '2026';
const GATE_TOKEN_DURATION_MS = 1000 * 60 * 60 * 4; // 4 hours

function pullAppsScriptDataIntoDb(
  db: SqliteDatabase,
  remoteResult: Record<string, any>
): number {
  const remoteMembers: Array<Record<string, any>> = Array.isArray(remoteResult.members)
    ? remoteResult.members
    : [];
  const remoteAnnouncements: Array<Record<string, any>> = Array.isArray(remoteResult.announcements)
    ? remoteResult.announcements
    : [];
  const now = new Date().toISOString();
  let importedCount = 0;

  const upsertMember = db.prepare(`
    INSERT INTO members (
      id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
      address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
      student_status, position, teaching_field, teacher_status, division, service_period,
      join_date, admin_notes, status, created_at, updated_at
    ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(member_code) DO UPDATE SET
      full_name = excluded.full_name,
      category = excluded.category,
      gender = excluded.gender,
      whatsapp = excluded.whatsapp,
      email = excluded.email,
      class_name = excluded.class_name,
      position = excluded.position,
      division = excluded.division,
      status = excluded.status,
      updated_at = excluded.updated_at
  `);

  const upsertAnn = db.prepare(`
    INSERT INTO announcements (id, title, content, target_category, is_pinned, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      target_category = excluded.target_category,
      is_pinned = excluded.is_pinned
  `);

  const tx = db.transaction(() => {
    for (const rm of remoteMembers.slice(0, 1000)) {
      const code = sanitizeText(rm.memberCode, 60);
      const fullName = sanitizeText(rm.fullName, 140);
      if (!code || !fullName) continue;
      const id = sanitizeText(rm.id, 80) || generateId('mem');
      const category = sanitizeText(rm.category || 'Santri', 60);
      const gender = rm.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki';
      const status = ['Aktif', 'Nonaktif', 'Lulus', 'Mengundurkan diri'].includes(rm.status)
        ? rm.status
        : 'Aktif';

      upsertMember.run(
        id,
        code,
        fullName,
        category,
        gender,
        sanitizeText(rm.birthPlace, 80),
        sanitizeText(rm.birthDate, 20),
        sanitizeText(rm.address, 300),
        normalizeWhatsapp(sanitizeText(rm.whatsapp, 30)),
        sanitizeText(rm.email, 120),
        sanitizeText(rm.className, 100),
        sanitizeText(rm.entryYear || String(new Date().getFullYear()), 10),
        sanitizeText(rm.guardianName, 120),
        normalizeWhatsapp(sanitizeText(rm.guardianWhatsapp, 30)),
        category === 'Santri' ? 'Aktif' : '',
        sanitizeText(rm.position, 100),
        sanitizeText(rm.teachingField, 120),
        category === 'Pengajar' ? 'Tetap' : '',
        sanitizeText(rm.division, 100),
        sanitizeText(rm.servicePeriod, 60),
        sanitizeText(rm.joinDate || now.slice(0, 10), 20),
        sanitizeText(rm.adminNotes, 400),
        status,
        now,
        now
      );
      importedCount += 1;
    }

    for (const ra of remoteAnnouncements.slice(0, 100)) {
      const id = sanitizeText(ra.id, 80);
      const title = sanitizeText(ra.title, 140);
      const content = sanitizeText(ra.content, 1500);
      if (!id || !title || !content) continue;
      upsertAnn.run(
        id,
        title,
        content,
        sanitizeText(ra.targetCategory || 'Semua', 50),
        ra.isPinned ? 1 : 0,
        sanitizeText(ra.createdBy || 'Google Sheets', 100),
        sanitizeText(ra.createdAt || now, 40)
      );
    }
  });
  tx();

  return importedCount;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ---- PUBLIC ROUTES ----

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      engine: getDbEngine(),
      vercel: isVercelRuntime(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/public/settings', (_req, res) => {
    const db = getDb();
    const s = getSettings(db);
    res.json({
      name: s.name,
      tagline: s.tagline,
      logoUrl: s.logoUrl,
      address: s.address,
      whatsapp: s.whatsapp,
      website: s.website,
    });
  });

  router.get('/auth/status', (_req, res) => {
    const db = getDb();
    const superAdminCount = (
      db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number }
    ).cnt;
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const settings = getSettings(db);
    const mfaSummary = getMfaSecuritySummary(db);
    const appsCfg = getAppsScriptPublicConfig(db);
    res.json({
      needsSetup: superAdminCount === 0 && !hasEnvPasscode,
      hasEnvPasscode,
      mfaEnabled: mfaSummary.mfaEnabled,
      adminGateRequired: true,
      appsScriptConnected: Boolean(appsCfg.webAppUrl),
      institutionName: settings.name,
      institutionLogo: settings.logoUrl,
      institutionTagline: settings.tagline,
    });
  });

  // Permanent Admin Padlock Gate verification (Code: 2026)
  router.post('/auth/unlock-gate', (req, res) => {
    const db = getDb();
    const gateCode = typeof req.body?.gateCode === 'string' ? req.body.gateCode.trim() : '';
    if (!gateCode) {
      res.status(400).json({ error: 'Masukkan Kode Gembok Login Admin terlebih dahulu.' });
      return;
    }
    if (!timingSafeStringEqual(gateCode, PERMANENT_ADMIN_GATE_CODE)) {
      logActivity(db, 'Anonim', 'guest', 'ADMIN_GATE_FAILED', 'auth', 'gate', 'Percobaan kode gembok Login Admin gagal.');
      res.status(401).json({ error: 'Kode Gembok salah. Akses halaman Login Admin ditolak.' });
      return;
    }

    const gateToken = signAuthToken({
      type: 'gate',
      uid: 'admin-gate',
      username: 'admin-gate',
      fullName: 'Admin Gate',
      role: 'super_admin',
      memberId: null,
      exp: Date.now() + GATE_TOKEN_DURATION_MS,
    });

    res.json({
      ok: true,
      gateToken,
      appsScript: getAppsScriptPublicConfig(db),
    });
  });

  // Gate-protected pre-login Apps Script /exec connection & sync inside Login Admin
  router.post('/auth/apps-script/connect', async (req, res) => {
    const db = getDb();
    const gateToken = typeof req.body?.gateToken === 'string' ? req.body.gateToken.trim() : '';
    if (!verifyAuthToken(gateToken, 'gate')) {
      res.status(403).json({ error: 'Kunci Gembok Login Admin wajib dibuka terlebih dahulu.' });
      return;
    }

    const current = getAppsScriptServerConfig(db);
    const webAppUrlInput = typeof req.body?.webAppUrl === 'string' ? req.body.webAppUrl.trim() : current.webAppUrl;
    const secretInput = typeof req.body?.secret === 'string' ? req.body.secret.trim() : '';
    const autoSync = req.body?.autoSync !== undefined ? Boolean(req.body.autoSync) : current.autoSync;
    const mode = req.body?.mode === 'push' ? 'push' : req.body?.mode === 'pull' ? 'pull' : 'connect';

    const urlCheck = validateAppsScriptUrl(webAppUrlInput);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.error || 'Masukkan URL Web App Apps Script (/exec) yang valid.' });
      return;
    }

    const effectiveSecret = secretInput || current.secret;

    try {
      saveAppsScriptServerConfig(db, {
        webAppUrl: urlCheck.normalizedUrl,
        secret: effectiveSecret,
        autoSync,
      });

      const pingResult = await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, 'ping');
      const spreadsheetName = sanitizeText(pingResult.spreadsheetName || 'Google Sheets', 80);
      const now = new Date().toISOString();

      let syncAction: 'pulled' | 'pushed_initial' | 'pushed' = 'pulled';
      let importedCount = 0;

      if (mode === 'push') {
        const payload = buildAppsScriptSyncPayload(db);
        await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, 'sync_all', payload);
        syncAction = 'pushed';
        saveAppsScriptServerConfig(db, {
          lastSyncAt: now,
          lastSyncStatus: `Terkoneksi · Push ${payload.members.length} anggota ke ${spreadsheetName}`,
        });
      } else {
        const pullResult = await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, 'pull_all');
        const remoteMembers = Array.isArray(pullResult.members) ? pullResult.members : [];
        const remoteAnnouncements = Array.isArray(pullResult.announcements) ? pullResult.announcements : [];

        if (remoteMembers.length > 0 || remoteAnnouncements.length > 0 || mode === 'pull') {
          importedCount = pullAppsScriptDataIntoDb(db, pullResult);
          syncAction = 'pulled';
          saveAppsScriptServerConfig(db, {
            lastSyncAt: now,
            lastSyncStatus: `Terkoneksi (${spreadsheetName}) · ${importedCount} data ditarik`,
          });
        } else {
          const payload = buildAppsScriptSyncPayload(db);
          await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, 'sync_all', payload);
          syncAction = 'pushed_initial';
          saveAppsScriptServerConfig(db, {
            lastSyncAt: now,
            lastSyncStatus: `Terkoneksi (${spreadsheetName}) · Sinkron awal ${payload.members.length} anggota`,
          });
        }
      }

      logActivity(
        db,
        'Portal Login Admin',
        'super_admin',
        'APPS_SCRIPT_LOGIN_SYNC',
        'integration',
        'apps_script',
        `Menghubungkan & sinkronisasi Apps Script (${spreadsheetName}, mode: ${syncAction}).`
      );

      const appsScriptSyncToken = signAuthToken({
        type: 'apps_script',
        uid: 'apps-script-sync',
        username: 'apps-script-sync',
        fullName: 'Apps Script Sync',
        role: 'super_admin',
        memberId: null,
        exp: Date.now() + 1000 * 60 * 60 * 12,
        meta: {
          webAppUrl: urlCheck.normalizedUrl,
          secret: effectiveSecret,
          autoSync,
        },
      });

      res.json({
        ok: true,
        spreadsheetName,
        syncAction,
        importedCount,
        config: getAppsScriptPublicConfig(db),
        appsScriptSyncToken,
      });
    } catch (err: any) {
      const config = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal koneksi: ${sanitizeText(err?.message || 'Timeout', 120)}`,
      });
      res.status(400).json({
        error: err?.message || 'Gagal menghubungkan ke URL /exec Google Apps Script.',
        config,
      });
    }
  });

  // One-time atomic first-run Super Admin claim route
  router.post('/auth/setup', (req, res) => {
    const db = getDb();
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (hasEnvPasscode) {
      res.status(409).json({ error: 'Konfigurasi sandi server sudah aktif. Silakan masuk langsung.' });
      return;
    }

    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName || 'Super Admin Al Bayan', 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      res.status(400).json({ error: 'Username minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah).' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
      return;
    }

    const userId = generateId('usr');
    const now = new Date().toISOString();
    const passHash = hashPassword(password);

    const claimTx = db.transaction(() => {
      const existingSuper = (
        db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number }
      ).cnt;
      if (existingSuper > 0) {
        return false;
      }
      db.prepare(
        `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, last_login_at, created_at)
         VALUES (?, ?, ?, ?, 'super_admin', NULL, 1, ?, ?)`
      ).run(userId, username, passHash, fullName, now, now);
      return true;
    });

    const claimed = claimTx();
    if (!claimed) {
      res.status(409).json({ error: 'Akun Super Admin sudah dibuat sebelumnya. Silakan login.' });
      return;
    }

    logActivity(db, fullName, 'super_admin', 'SETUP_ADMIN', 'user', userId, `Aktivasi akun Super Admin (${username}).`);

    const mfaSummary = getMfaSecuritySummary(db);
    const createdUser: AuthenticatedUser = { id: userId, username, fullName, role: 'super_admin', memberId: null };
    if (mfaSummary.mfaEnabled) {
      const mfaToken = createMfaChallengeForUser(createdUser);
      res.status(201).json({
        mfaRequired: true,
        mfaToken,
        user: createdUser,
      });
      return;
    }

    const token = createSessionForUser(createdUser);
    res.status(201).json({
      token,
      user: createdUser,
    });
  });

  router.post('/auth/login', (req, res) => {
    const db = getDb();
    const identifier = sanitizeText(req.body?.identifier || req.body?.username, 80);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const portalType = req.body?.portal === 'member' ? 'member' : 'admin';

    if (portalType === 'admin') {
      const gateToken = typeof req.body?.gateToken === 'string' ? req.body.gateToken.trim() : '';
      if (!verifyAuthToken(gateToken, 'gate')) {
        res.status(403).json({ error: 'Kunci Gembok Login Admin wajib dibuka dengan kode akses yang benar.' });
        return;
      }

      const appsSyncToken =
        typeof req.body?.appsScriptSyncToken === 'string' ? req.body.appsScriptSyncToken.trim() : '';
      if (appsSyncToken && !getAppsScriptServerConfig(db).webAppUrl) {
        const verifiedSync = verifyAuthToken(appsSyncToken, 'apps_script');
        const meta = verifiedSync?.meta;
        if (meta && typeof meta.webAppUrl === 'string' && meta.webAppUrl) {
          saveAppsScriptServerConfig(db, {
            webAppUrl: meta.webAppUrl,
            secret: typeof meta.secret === 'string' ? meta.secret : '',
            autoSync: Boolean(meta.autoSync),
            lastSyncStatus: 'Terkoneksi via sesi Login Admin',
          });
        }
      }
    }

    if (!identifier || !password) {
      res.status(400).json({ error: 'ID/Username dan kata sandi wajib diisi.' });
      return;
    }

    const mfaSummary = getMfaSecuritySummary(db);

    // Check env ADMIN_PASSCODE override for admin portal
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (portalType === 'admin' && envPasscode && envPasscode.length > 0) {
      if (
        (identifier.toLowerCase() === 'admin' || identifier.toLowerCase() === 'superadmin') &&
        timingSafeStringEqual(password, envPasscode)
      ) {
        let envAdmin = db
          .prepare("SELECT * FROM users WHERE role = 'super_admin' ORDER BY created_at ASC LIMIT 1")
          .get() as { id: string; username: string; full_name: string; role: UserRole; member_id: string | null } | undefined;

        const now = new Date().toISOString();
        if (!envAdmin) {
          const id = generateId('usr');
          db.prepare(
            `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, last_login_at, created_at)
             VALUES (?, 'superadmin', ?, 'Super Admin Al Bayan', 'super_admin', NULL, 1, ?, ?)`
          ).run(id, hashPassword(envPasscode), now, now);
          envAdmin = { id, username: 'superadmin', full_name: 'Super Admin Al Bayan', role: 'super_admin', member_id: null };
        }

        const userDto: AuthenticatedUser = {
          id: envAdmin.id,
          username: envAdmin.username,
          fullName: envAdmin.full_name,
          role: envAdmin.role,
          memberId: envAdmin.member_id,
        };

        if (mfaSummary.mfaEnabled) {
          const mfaToken = createMfaChallengeForUser(userDto);
          res.json({ mfaRequired: true, mfaToken, user: userDto });
          return;
        }

        db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, envAdmin.id);
        const token = createSessionForUser(userDto);
        logActivity(db, envAdmin.full_name, 'super_admin', 'LOGIN', 'auth', envAdmin.id, 'Login Super Admin berhasil.');
        res.json({ token, user: userDto });
        return;
      }
    }

    // Lookup user by username or linked member_code
    let userRow = db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
      .get(identifier) as
      | {
          id: string;
          username: string;
          password_hash: string;
          full_name: string;
          role: UserRole;
          member_id: string | null;
          is_active: number;
        }
      | undefined;

    if (!userRow && portalType === 'member') {
      userRow = db
        .prepare(
          `SELECT u.* FROM users u
           JOIN members m ON m.id = u.member_id
           WHERE LOWER(m.member_code) = LOWER(?)`
        )
        .get(identifier) as typeof userRow;
    }

    if (!userRow || !userRow.is_active) {
      res.status(401).json({ error: 'ID/Username atau kata sandi tidak sesuai.' });
      return;
    }

    if (portalType === 'admin' && userRow.role === 'member') {
      res.status(403).json({ error: 'Akun anggota silakan masuk melalui tab Portal Anggota.' });
      return;
    }
    if (portalType === 'member' && userRow.role !== 'member') {
      res.status(403).json({ error: 'Akun pengelola silakan masuk melalui tab Login Admin.' });
      return;
    }

    if (!verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'ID/Username atau kata sandi tidak sesuai.' });
      return;
    }

    const userDto: AuthenticatedUser = {
      id: userRow.id,
      username: userRow.username,
      fullName: userRow.full_name,
      role: userRow.role,
      memberId: userRow.member_id,
    };

    if (portalType === 'admin' && mfaSummary.mfaEnabled) {
      const mfaToken = createMfaChallengeForUser(userDto);
      res.json({ mfaRequired: true, mfaToken, user: userDto });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, userRow.id);
    const token = createSessionForUser(userDto);
    logActivity(
      db,
      userRow.full_name,
      userRow.role,
      'LOGIN',
      'auth',
      userRow.id,
      `Login berhasil ke ${portalType === 'member' ? 'Portal Anggota' : 'Dashboard Admin'}.`
    );

    res.json({ token, user: userDto });
  });

  // Step 2 MFA verification for Admin Portal
  router.post('/auth/verify-mfa', (req, res) => {
    const db = getDb();
    cleanupExpiredMfaChallenges(db);

    const mfaToken = typeof req.body?.mfaToken === 'string' ? req.body.mfaToken.trim() : '';
    const mfaPassword = typeof req.body?.mfaPassword === 'string' ? req.body.mfaPassword.trim() : '';
    const mfaPin = typeof req.body?.mfaPin === 'string' ? req.body.mfaPin.trim() : '';

    if (!mfaToken) {
      res.status(401).json({ error: 'Sesi verifikasi MFA telah berakhir. Silakan login ulang.' });
      return;
    }
    if (!mfaPassword || !mfaPin) {
      res.status(400).json({ error: 'Password MFA dan Kode PIN Keamanan 6 digit wajib diisi.' });
      return;
    }
    if (!validateSixDigitPin(mfaPin)) {
      res.status(400).json({ error: 'Kode PIN Keamanan harus tepat 6 digit angka.' });
      return;
    }

    const tokenHash = hashSessionToken(mfaToken);
    const revokedMfa = db
      .prepare('SELECT token_hash FROM revoked_tokens WHERE token_hash = ?')
      .get(tokenHash) as { token_hash: string } | undefined;
    if (revokedMfa) {
      res.status(401).json({ error: 'Sesi tantangan MFA sudah digunakan. Silakan login ulang.' });
      return;
    }

    const challenge = db
      .prepare(
        `SELECT mc.token_hash, mc.expires_at, u.id, u.username, u.full_name, u.role, u.member_id, u.is_active
         FROM mfa_challenges mc
         JOIN users u ON u.id = mc.user_id
         WHERE mc.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          token_hash: string;
          expires_at: string;
          id: string;
          username: string;
          full_name: string;
          role: UserRole;
          member_id: string | null;
          is_active: number;
        }
      | undefined;

    let resolvedUser: AuthenticatedUser | null = null;
    let challengeExpiresAt = '';

    if (challenge) {
      if (!challenge.is_active || new Date(challenge.expires_at).getTime() < Date.now()) {
        db.prepare('DELETE FROM mfa_challenges WHERE token_hash = ?').run(tokenHash);
        res.status(401).json({ error: 'Sesi tantangan MFA tidak valid atau kedaluwarsa. Silakan ulangi login.' });
        return;
      }
      resolvedUser = {
        id: challenge.id,
        username: challenge.username,
        fullName: challenge.full_name,
        role: challenge.role,
        memberId: challenge.member_id,
      };
      challengeExpiresAt = challenge.expires_at;
    } else {
      const signedMfa = verifyAuthToken(mfaToken, 'mfa');
      if (!signedMfa) {
        res.status(401).json({ error: 'Sesi tantangan MFA tidak valid atau kedaluwarsa. Silakan ulangi login.' });
        return;
      }
      const dbUser = db
        .prepare('SELECT id, username, full_name, role, member_id, is_active FROM users WHERE id = ?')
        .get(signedMfa.uid) as
        | {
            id: string;
            username: string;
            full_name: string;
            role: UserRole;
            member_id: string | null;
            is_active: number;
          }
        | undefined;
      if (dbUser && !dbUser.is_active) {
        res.status(401).json({ error: 'Akun pengelola tidak aktif.' });
        return;
      }
      resolvedUser = dbUser
        ? {
            id: dbUser.id,
            username: dbUser.username,
            fullName: dbUser.full_name,
            role: dbUser.role,
            memberId: dbUser.member_id,
          }
        : {
            id: signedMfa.uid,
            username: signedMfa.username,
            fullName: signedMfa.fullName,
            role: signedMfa.role,
            memberId: signedMfa.memberId,
          };
      challengeExpiresAt = new Date(signedMfa.exp).toISOString();
    }

    if (resolvedUser.role === 'member') {
      res.status(403).json({ error: 'Portal Admin hanya tersedia untuk akun pengelola.' });
      return;
    }

    if (!verifyAdminMfaCredentials(db, mfaPassword, mfaPin)) {
      logActivity(
        db,
        resolvedUser.fullName,
        resolvedUser.role,
        'MFA_FAILED',
        'auth',
        resolvedUser.id,
        'Percobaan verifikasi MFA Portal Admin gagal (Password/PIN tidak sesuai).'
      );
      res.status(401).json({ error: 'Password MFA Portal Admin atau Kode PIN 6 digit tidak sesuai.' });
      return;
    }

    db.prepare('DELETE FROM mfa_challenges WHERE token_hash = ?').run(tokenHash);
    db.prepare(
      'INSERT OR IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)'
    ).run(tokenHash, challengeExpiresAt || new Date(Date.now() + MFA_CHALLENGE_DURATION_MS).toISOString());

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, resolvedUser.id);
    const token = createSessionForUser(resolvedUser);

    logActivity(
      db,
      resolvedUser.fullName,
      resolvedUser.role,
      'LOGIN_MFA',
      'auth',
      resolvedUser.id,
      'Verifikasi MFA & Login Portal Admin berhasil.'
    );

    res.json({
      token,
      user: resolvedUser,
    });
  });

  // PUBLIC QR VERIFICATION ENDPOINT (Returns strictly public-safe fields only)
  router.get('/verify/:token', (req, res) => {
    const db = getDb();
    const token = sanitizeText(req.params.token, 128);
    if (!token || !/^[a-f0-9]+$/i.test(token)) {
      res.status(404).json({ valid: false, error: 'Token verifikasi tidak ditemukan atau format tidak valid.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT mc.*, m.member_code, m.full_name, m.photo_url, m.category,
                m.class_name, m.position, m.division, m.status AS member_status
         FROM member_cards mc
         JOIN members m ON m.id = mc.member_id
         WHERE mc.verification_token = ?`
      )
      .get(token) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    const ua = sanitizeText(req.headers['user-agent'] || '', 180);

    if (!row) {
      db.prepare(
        'INSERT INTO verifications (id, card_id, token, result_status, user_agent, verified_at) VALUES (?, NULL, ?, ?, ?, ?)'
      ).run(generateId('vrf'), token, 'NOT_FOUND', ua, now);
      res.status(404).json({ valid: false, error: 'Kartu identitas tidak terdaftar dalam sistem TPQ Tahfidz Al Bayan.' });
      return;
    }

    const settings = getSettings(db);
    const cardStatus = String(row.status) as CardStatus;
    const memberStatus = String(row.member_status);
    const expiresAt = row.expires_at ? String(row.expires_at) : null;
    const statusCode = mapCardStatusToVerificationCode(cardStatus, memberStatus, expiresAt, now);

    db.prepare(
      'INSERT INTO verifications (id, card_id, token, result_status, user_agent, verified_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(generateId('vrf'), String(row.id), token, statusCode, ua, now);

    const snapshot = JSON.parse(String(row.snapshot_json));

    res.json({
      valid: statusCode === 'ACTIVE',
      statusCode,
      cardStatus,
      memberStatus,
      memberCode: String(row.member_code),
      fullName: String(row.full_name),
      photoUrl: String(row.photo_url || snapshot.photoUrl || ''),
      category: String(row.category),
      classOrRole:
        row.category === 'Santri'
          ? String(row.class_name || snapshot.classOrRole || 'Santri')
          : String(row.position || snapshot.classOrRole || row.category),
      issuedAt: row.issued_at ? String(row.issued_at) : null,
      expiresAt,
      version: Number(row.version),
      institutionName: settings.name,
      institutionLogo: settings.logoUrl,
      institutionAddress: settings.address,
      institutionWhatsapp: settings.whatsapp,
      verifiedAt: now,
    });
  });

  // ---- AUTHENTICATED ROUTES ----
  router.use(authMiddleware);

  router.get('/auth/me', (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  router.post('/auth/logout', (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
      db.prepare(
        'INSERT OR IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)'
      ).run(
        req.sessionTokenHash,
        req.sessionExpiresAt || new Date(Date.now() + SESSION_DURATION_MS).toISOString()
      );
    }
    res.json({ ok: true });
  });

  router.post('/auth/change-password', (req: AuthedRequest, res) => {
    const db = getDb();
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
      | { password_hash: string }
      | undefined;
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
    logActivity(db, req.user!.fullName, req.user!.role, 'CHANGE_PASSWORD', 'user', req.user!.id, 'Mengubah kata sandi akun.');
    res.json({ ok: true });
  });

  // ---- DASHBOARD ----
  router.get('/dashboard', requireAction('view_dashboard'), (_req, res) => {
    const db = getDb();
    const members = getAllMembersWithLatestCard();
    const cards = getAllCardsWithMembers();
    const metrics = computeDashboardMetrics(members, cards);
    const recentMembers = members.slice(0, 6);
    const recentActivity = db
      .prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 12')
      .all()
      .map((r: any) => ({
        id: r.id,
        actorName: r.actor_name,
        actorRole: r.actor_role,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        detail: r.detail,
        createdAt: r.created_at,
      }));
    const pendingChangeRequests = (
      db.prepare("SELECT COUNT(*) as cnt FROM change_requests WHERE status = 'Menunggu'").get() as { cnt: number }
    ).cnt;

    res.json({ metrics, recentMembers, recentActivity, pendingChangeRequests });
  });

  // ---- MEMBERS CRUD ----
  router.get('/members', requireAction('view_members'), (_req, res) => {
    res.json({ members: getAllMembersWithLatestCard() });
  });

  router.get('/members/:id', requireAction('view_members'), (req, res) => {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT m.*, mc.id AS card_id, mc.status AS card_status, mc.verification_token AS card_token, mc.version AS card_version
         FROM members m
         LEFT JOIN member_cards mc ON mc.id = (
           SELECT id FROM member_cards WHERE member_id = m.id ORDER BY updated_at DESC LIMIT 1
         )
         WHERE m.id = ?`
      )
      .get(req.params.id) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
      return;
    }
    res.json({ member: mapMemberRow(row) });
  });

  router.post('/members', requireAction('create_member'), (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const settings = getSettings(db);
      const body = req.body || {};

      const payload: Partial<Member> = {
        fullName: sanitizeText(body.fullName, 140),
        photoUrl: validateImagePayload(body.photoUrl),
        category: sanitizeText(body.category || 'Santri', 60),
        gender: body.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        birthPlace: sanitizeText(body.birthPlace, 80),
        birthDate: sanitizeText(body.birthDate, 20),
        address: sanitizeText(body.address, 300),
        whatsapp: normalizeWhatsapp(sanitizeText(body.whatsapp, 30)),
        email: sanitizeText(body.email, 120),
        className: sanitizeText(body.className, 100),
        entryYear: sanitizeText(body.entryYear || String(new Date().getFullYear()), 10),
        guardianName: sanitizeText(body.guardianName, 120),
        guardianWhatsapp: normalizeWhatsapp(sanitizeText(body.guardianWhatsapp, 30)),
        studentStatus: sanitizeText(body.studentStatus || 'Aktif', 40),
        position: sanitizeText(body.position, 100),
        teachingField: sanitizeText(body.teachingField, 120),
        teacherStatus: sanitizeText(body.teacherStatus || 'Tetap', 40),
        division: sanitizeText(body.division, 100),
        servicePeriod: sanitizeText(body.servicePeriod, 60),
        joinDate: sanitizeText(body.joinDate || new Date().toISOString().slice(0, 10), 20),
        adminNotes: sanitizeText(body.adminNotes, 500),
        status: (['Aktif', 'Nonaktif', 'Lulus', 'Mengundurkan diri'].includes(body.status)
          ? body.status
          : 'Aktif') as Member['status'],
      };

      const validation = validateMemberInput(payload);
      if (!validation.valid) {
        res.status(400).json({ error: Object.values(validation.errors)[0], errors: validation.errors });
        return;
      }

      const existingCodes = (db.prepare('SELECT member_code FROM members').all() as Array<{ member_code: string }>).map(
        (r) => r.member_code
      );
      const yearNum = Number(payload.entryYear) || new Date().getFullYear();
      const memberCode = generateMemberCode(settings.memberIdFormat, payload.category!, yearNum, existingCodes);
      const id = generateId('mem');
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO members (
          id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
          address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
          student_status, position, teaching_field, teacher_status, division, service_period,
          join_date, admin_notes, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        memberCode,
        payload.fullName,
        payload.photoUrl,
        payload.category,
        payload.gender,
        payload.birthPlace,
        payload.birthDate,
        payload.address,
        payload.whatsapp,
        payload.email,
        payload.className,
        payload.entryYear,
        payload.guardianName,
        payload.guardianWhatsapp,
        payload.studentStatus,
        payload.position,
        payload.teachingField,
        payload.teacherStatus,
        payload.division,
        payload.servicePeriod,
        payload.joinDate,
        payload.adminNotes,
        payload.status,
        now,
        now
      );

      logActivity(
        db,
        req.user!.fullName,
        req.user!.role,
        'CREATE_MEMBER',
        'member',
        id,
        `Menambahkan anggota ${payload.fullName} (${memberCode} · ${payload.category}).`
      );
      scheduleAppsScriptAutoSync();

      const created = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(201).json({ member: mapMemberRow(created) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Gagal menyimpan data anggota.' });
    }
  });

  router.put('/members/:id', requireAction('edit_member'), (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
        return;
      }

      const body = req.body || {};
      const payload: Partial<Member> = {
        fullName: sanitizeText(body.fullName ?? existing.full_name, 140),
        photoUrl:
          body.photoUrl !== undefined ? validateImagePayload(body.photoUrl) : String(existing.photo_url || ''),
        category: sanitizeText(body.category ?? existing.category, 60),
        gender: (body.gender ?? existing.gender) === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        birthPlace: sanitizeText(body.birthPlace ?? existing.birth_place, 80),
        birthDate: sanitizeText(body.birthDate ?? existing.birth_date, 20),
        address: sanitizeText(body.address ?? existing.address, 300),
        whatsapp: normalizeWhatsapp(sanitizeText(body.whatsapp ?? existing.whatsapp, 30)),
        email: sanitizeText(body.email ?? existing.email, 120),
        className: sanitizeText(body.className ?? existing.class_name, 100),
        entryYear: sanitizeText(body.entryYear ?? existing.entry_year, 10),
        guardianName: sanitizeText(body.guardianName ?? existing.guardian_name, 120),
        guardianWhatsapp: normalizeWhatsapp(sanitizeText(body.guardianWhatsapp ?? existing.guardian_whatsapp, 30)),
        studentStatus: sanitizeText(body.studentStatus ?? existing.student_status, 40),
        position: sanitizeText(body.position ?? existing.position, 100),
        teachingField: sanitizeText(body.teachingField ?? existing.teaching_field, 120),
        teacherStatus: sanitizeText(body.teacherStatus ?? existing.teacher_status, 40),
        division: sanitizeText(body.division ?? existing.division, 100),
        servicePeriod: sanitizeText(body.servicePeriod ?? existing.service_period, 60),
        joinDate: sanitizeText(body.joinDate ?? existing.join_date, 20),
        adminNotes: sanitizeText(body.adminNotes ?? existing.admin_notes, 500),
        status: (['Aktif', 'Nonaktif', 'Lulus', 'Mengundurkan diri'].includes(body.status)
          ? body.status
          : existing.status) as Member['status'],
      };

      const validation = validateMemberInput(payload);
      if (!validation.valid) {
        res.status(400).json({ error: Object.values(validation.errors)[0], errors: validation.errors });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE members SET
          full_name = ?, photo_url = ?, category = ?, gender = ?, birth_place = ?, birth_date = ?,
          address = ?, whatsapp = ?, email = ?, class_name = ?, entry_year = ?, guardian_name = ?,
          guardian_whatsapp = ?, student_status = ?, position = ?, teaching_field = ?, teacher_status = ?,
          division = ?, service_period = ?, join_date = ?, admin_notes = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        payload.fullName,
        payload.photoUrl,
        payload.category,
        payload.gender,
        payload.birthPlace,
        payload.birthDate,
        payload.address,
        payload.whatsapp,
        payload.email,
        payload.className,
        payload.entryYear,
        payload.guardianName,
        payload.guardianWhatsapp,
        payload.studentStatus,
        payload.position,
        payload.teachingField,
        payload.teacherStatus,
        payload.division,
        payload.servicePeriod,
        payload.joinDate,
        payload.adminNotes,
        payload.status,
        now,
        req.params.id
      );

      logActivity(
        db,
        req.user!.fullName,
        req.user!.role,
        'UPDATE_MEMBER',
        'member',
        req.params.id,
        `Memperbarui data anggota ${payload.fullName} (${existing.member_code}).`
      );
      scheduleAppsScriptAutoSync();

      const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id) as Record<string, unknown>;
      res.json({ member: mapMemberRow(updated) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Gagal memperbarui anggota.' });
    }
  });

  router.delete('/members/:id', requireAction('delete_member'), (req: AuthedRequest, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT full_name, member_code FROM members WHERE id = ?').get(req.params.id) as
      | { full_name: string; member_code: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
      return;
    }
    db.prepare('DELETE FROM members WHERE id = ?').run(req.params.id);
    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'DELETE_MEMBER',
      'member',
      req.params.id,
      `Menghapus anggota ${existing.full_name} (${existing.member_code}).`
    );
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });

  router.post('/members/import', requireAction('create_member'), (req: AuthedRequest, res) => {
    const db = getDb();
    const settings = getSettings(db);
    const items = Array.isArray(req.body?.members) ? req.body.members : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris valid untuk diimpor.' });
      return;
    }

    const existingCodes = (db.prepare('SELECT member_code FROM members').all() as Array<{ member_code: string }>).map(
      (r) => r.member_code
    );
    const now = new Date().toISOString();
    const inserted: Member[] = [];

    const insStmt = db.prepare(`
      INSERT INTO members (
        id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
        address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
        student_status, position, teaching_field, teacher_status, division, service_period,
        join_date, admin_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Hasil import Excel/CSV', 'Aktif', ?, ?)
    `);

    const tx = db.transaction(() => {
      for (const raw of items.slice(0, 500)) {
        const fullName = sanitizeText(raw.fullName, 140);
        const category = sanitizeText(raw.category || 'Santri', 60);
        if (!fullName || fullName.length < 2) continue;

        const yearNum = Number(raw.entryYear) || new Date().getFullYear();
        let code = sanitizeText(raw.memberCode, 50);
        if (!code || existingCodes.some((c) => c.toLowerCase() === code.toLowerCase())) {
          code = generateMemberCode(settings.memberIdFormat, category, yearNum, existingCodes);
        }
        existingCodes.push(code);

        const id = generateId('mem');
        insStmt.run(
          id,
          code,
          fullName,
          category,
          raw.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
          sanitizeText(raw.birthPlace, 80),
          sanitizeText(raw.birthDate, 20),
          sanitizeText(raw.address, 300),
          normalizeWhatsapp(sanitizeText(raw.whatsapp, 30)),
          sanitizeText(raw.email, 120),
          sanitizeText(raw.className, 100),
          sanitizeText(raw.entryYear || String(yearNum), 10),
          sanitizeText(raw.guardianName, 120),
          normalizeWhatsapp(sanitizeText(raw.guardianWhatsapp, 30)),
          category === 'Santri' ? 'Aktif' : '',
          sanitizeText(raw.position, 100),
          sanitizeText(raw.teachingField, 120),
          category === 'Pengajar' ? 'Tetap' : '',
          sanitizeText(raw.division, 100),
          sanitizeText(raw.servicePeriod, 60),
          sanitizeText(raw.joinDate || now.slice(0, 10), 20),
          now,
          now
        );
        const created = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as Record<string, unknown>;
        inserted.push(mapMemberRow(created));
      }
    });
    tx();

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'IMPORT_MEMBERS',
      'member',
      'batch',
      `Mengimpor ${inserted.length} data anggota baru.`
    );
    scheduleAppsScriptAutoSync();
    res.status(201).json({ importedCount: inserted.length, members: inserted });
  });

  // ---- CARD TEMPLATES ----
  router.get('/templates', requireAction('manage_cards'), (_req, res) => {
    const db = getDb();
    res.json({ templates: listTemplatesFromDb(db) });
  });

  router.post('/templates', requireAction('design_cards'), (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const body = req.body || {};
      const now = new Date().toISOString();
      const id = generateId('tpl');

      if (body.frontBackground?.imageUrl) validateImagePayload(body.frontBackground.imageUrl);
      if (body.backBackground?.imageUrl) validateImagePayload(body.backBackground.imageUrl);

      const tpl: CardTemplate = {
        id,
        name: sanitizeText(body.name || 'Template Baru', 80),
        description: sanitizeText(body.description || '', 240),
        categoryTarget: sanitizeText(body.categoryTarget || 'Semua', 50),
        orientation: ['landscape', 'portrait', 'custom'].includes(body.orientation)
          ? body.orientation
          : 'landscape',
        widthMm: Number(body.widthMm) || 85.6,
        heightMm: Number(body.heightMm) || 53.98,
        frontBackground: body.frontBackground,
        backBackground: body.backBackground,
        elements: Array.isArray(body.elements) ? body.elements : [],
        isDefault: Boolean(body.isDefault),
        createdAt: now,
        updatedAt: now,
      };

      saveTemplateToDb(db, tpl);
      logActivity(
        db,
        req.user!.fullName,
        req.user!.role,
        'CREATE_TEMPLATE',
        'template',
        id,
        `Membuat template desain kartu "${tpl.name}".`
      );
      scheduleAppsScriptAutoSync();
      res.status(201).json({ template: tpl });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Gagal menyimpan template.' });
    }
  });

  router.put('/templates/:id', requireAction('design_cards'), (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const existing = db.prepare('SELECT created_at FROM card_templates WHERE id = ?').get(req.params.id) as
        | { created_at: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Template tidak ditemukan.' });
        return;
      }

      const body = req.body || {};
      if (body.frontBackground?.imageUrl) validateImagePayload(body.frontBackground.imageUrl);
      if (body.backBackground?.imageUrl) validateImagePayload(body.backBackground.imageUrl);

      const now = new Date().toISOString();
      const tpl: CardTemplate = {
        id: req.params.id,
        name: sanitizeText(body.name || 'Template', 80),
        description: sanitizeText(body.description || '', 240),
        categoryTarget: sanitizeText(body.categoryTarget || 'Semua', 50),
        orientation: ['landscape', 'portrait', 'custom'].includes(body.orientation)
          ? body.orientation
          : 'landscape',
        widthMm: Number(body.widthMm) || 85.6,
        heightMm: Number(body.heightMm) || 53.98,
        frontBackground: body.frontBackground,
        backBackground: body.backBackground,
        elements: Array.isArray(body.elements) ? body.elements : [],
        isDefault: Boolean(body.isDefault),
        createdAt: existing.created_at,
        updatedAt: now,
      };

      saveTemplateToDb(db, tpl);
      logActivity(
        db,
        req.user!.fullName,
        req.user!.role,
        'UPDATE_TEMPLATE',
        'template',
        tpl.id,
        `Menyimpan pembaruan desain template "${tpl.name}".`
      );
      scheduleAppsScriptAutoSync();
      res.json({ template: tpl });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Gagal memperbarui template.' });
    }
  });

  router.post('/templates/:id/duplicate', requireAction('design_cards'), (req: AuthedRequest, res) => {
    const db = getDb();
    const all = listTemplatesFromDb(db);
    const source = all.find((t) => t.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: 'Template sumber tidak ditemukan.' });
      return;
    }
    const now = new Date().toISOString();
    const copy: CardTemplate = {
      ...source,
      id: generateId('tpl'),
      name: `${source.name} (Salinan)`,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    };
    saveTemplateToDb(db, copy);
    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'DUPLICATE_TEMPLATE',
      'template',
      copy.id,
      `Menggandakan template "${source.name}" menjadi "${copy.name}".`
    );
    scheduleAppsScriptAutoSync();
    res.status(201).json({ template: copy });
  });

  router.delete('/templates/:id', requireAction('manage_templates'), (req: AuthedRequest, res) => {
    const db = getDb();
    const inUse = (
      db.prepare('SELECT COUNT(*) as cnt FROM member_cards WHERE template_id = ?').get(req.params.id) as { cnt: number }
    ).cnt;
    if (inUse > 0) {
      res.status(400).json({ error: `Template masih digunakan oleh ${inUse} kartu anggota dan tidak dapat dihapus.` });
      return;
    }
    const tplCount = (db.prepare('SELECT COUNT(*) as cnt FROM card_templates').get() as { cnt: number }).cnt;
    if (tplCount <= 1) {
      res.status(400).json({ error: 'Minimal satu template desain harus tersedia.' });
      return;
    }
    db.prepare('DELETE FROM card_templates WHERE id = ?').run(req.params.id);
    logActivity(db, req.user!.fullName, req.user!.role, 'DELETE_TEMPLATE', 'template', req.params.id, 'Menghapus template kartu.');
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });

  // ---- MEMBER CARDS ----
  router.get('/cards', requireAction('manage_cards'), (_req, res) => {
    res.json({ cards: getAllCardsWithMembers() });
  });

  router.post('/cards/generate', requireAction('manage_cards'), (req: AuthedRequest, res) => {
    const db = getDb();
    const memberId = sanitizeText(req.body?.memberId, 80);
    const templateId = sanitizeText(req.body?.templateId, 80);
    const requestedStatus = sanitizeText(req.body?.status || 'Aktif', 40) as CardStatus;

    const finalStatus: CardStatus =
      requestedStatus === 'Aktif' && !canPerformAction(req.user!.role, 'issue_cards')
        ? 'Menunggu Verifikasi'
        : (['Draft', 'Menunggu Verifikasi', 'Aktif'].includes(requestedStatus) ? requestedStatus : 'Draft') as CardStatus;

    const memberRow = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as
      | Record<string, unknown>
      | undefined;
    if (!memberRow) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    const tplRow = db.prepare('SELECT id FROM card_templates WHERE id = ?').get(templateId) as { id: string } | undefined;
    if (!tplRow) {
      res.status(404).json({ error: 'Template desain tidak ditemukan.' });
      return;
    }

    const settings = getSettings(db);
    const member = mapMemberRow(memberRow);
    const snapshot = buildCardSnapshot(member, settings);
    const now = new Date();
    const nowIso = now.toISOString();
    const expDate = new Date(now);
    expDate.setFullYear(expDate.getFullYear() + (settings.cardValidityYears || 3));
    const expiresAt = expDate.toISOString();
    const issuedAt = finalStatus === 'Aktif' ? nowIso : null;

    const existingCard = db.prepare('SELECT * FROM member_cards WHERE member_id = ?').get(memberId) as
      | { id: string; version: number; verification_token: string }
      | undefined;

    let cardId: string;
    let version: number;
    let token: string;

    const tx = db.transaction(() => {
      if (existingCard) {
        cardId = existingCard.id;
        version = existingCard.version + 1;
        token = existingCard.verification_token;
        db.prepare(
          `UPDATE member_cards
           SET template_id = ?, status = ?, version = ?, issued_at = COALESCE(?, issued_at),
               expires_at = ?, snapshot_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(templateId, finalStatus, version, issuedAt, expiresAt, JSON.stringify(snapshot), nowIso, cardId);
      } else {
        cardId = generateId('crd');
        version = 1;
        token = generateVerificationToken();
        db.prepare(
          `INSERT INTO member_cards (
            id, member_id, template_id, verification_token, status, version,
            issued_at, expires_at, snapshot_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          cardId,
          memberId,
          templateId,
          token,
          finalStatus,
          version,
          issuedAt,
          expiresAt,
          JSON.stringify(snapshot),
          nowIso,
          nowIso
        );
      }

      db.prepare(
        `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId('ver'),
        cardId,
        version,
        templateId,
        finalStatus,
        JSON.stringify(snapshot),
        existingCard ? 'Penerbitan ulang / pembaruan template kartu' : 'Penerbitan kartu identitas perdana',
        req.user!.fullName,
        nowIso
      );
    });
    tx();

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'GENERATE_CARD',
      'card',
      cardId!,
      `Menerbitkan kartu versi ${version!} untuk ${member.fullName} (${finalStatus}).`
    );
    scheduleAppsScriptAutoSync();

    const card = getAllCardsWithMembers().find((c) => c.id === cardId!);
    res.status(201).json({ card });
  });

  router.post('/cards/bulk-generate', requireAction('issue_cards'), (req: AuthedRequest, res) => {
    const db = getDb();
    const memberIds: string[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const templateId = sanitizeText(req.body?.templateId, 80);
    const status = (req.body?.status === 'Aktif' ? 'Aktif' : 'Menunggu Verifikasi') as CardStatus;

    if (memberIds.length === 0 || !templateId) {
      res.status(400).json({ error: 'Pilih minimal satu anggota dan template desain.' });
      return;
    }

    const settings = getSettings(db);
    const now = new Date();
    const nowIso = now.toISOString();
    const expDate = new Date(now);
    expDate.setFullYear(expDate.getFullYear() + (settings.cardValidityYears || 3));
    const expiresAt = expDate.toISOString();
    let count = 0;

    const tx = db.transaction(() => {
      for (const mid of memberIds) {
        const mRow = db.prepare('SELECT * FROM members WHERE id = ?').get(mid) as Record<string, unknown> | undefined;
        if (!mRow) continue;
        const member = mapMemberRow(mRow);
        const snapshot = buildCardSnapshot(member, settings);
        const existing = db.prepare('SELECT id, version FROM member_cards WHERE member_id = ?').get(mid) as
          | { id: string; version: number }
          | undefined;

        if (existing) {
          const nextVer = existing.version + 1;
          db.prepare(
            `UPDATE member_cards SET template_id = ?, status = ?, version = ?, issued_at = COALESCE(issued_at, ?),
             expires_at = ?, snapshot_json = ?, updated_at = ? WHERE id = ?`
          ).run(templateId, status, nextVer, status === 'Aktif' ? nowIso : null, expiresAt, JSON.stringify(snapshot), nowIso, existing.id);
          db.prepare(
            `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(generateId('ver'), existing.id, nextVer, templateId, status, JSON.stringify(snapshot), 'Generate kartu massal', req.user!.fullName, nowIso);
        } else {
          const cardId = generateId('crd');
          const token = generateVerificationToken();
          db.prepare(
            `INSERT INTO member_cards (id, member_id, template_id, verification_token, status, version, issued_at, expires_at, snapshot_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
          ).run(cardId, mid, templateId, token, status, status === 'Aktif' ? nowIso : null, expiresAt, JSON.stringify(snapshot), nowIso, nowIso);
          db.prepare(
            `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
             VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`
          ).run(generateId('ver'), cardId, templateId, status, JSON.stringify(snapshot), 'Generate kartu massal', req.user!.fullName, nowIso);
        }
        count += 1;
      }
    });
    tx();

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'BULK_GENERATE_CARDS',
      'card',
      'batch',
      `Menerbitkan ${count} kartu identitas secara massal.`
    );
    scheduleAppsScriptAutoSync();
    res.status(201).json({ generatedCount: count });
  });

  router.post('/cards/:id/sync', requireAction('issue_cards'), (req: AuthedRequest, res) => {
    const db = getDb();
    const cardRow = db.prepare('SELECT * FROM member_cards WHERE id = ?').get(req.params.id) as
      | { id: string; member_id: string; template_id: string; status: CardStatus; version: number }
      | undefined;
    if (!cardRow) {
      res.status(404).json({ error: 'Kartu tidak ditemukan.' });
      return;
    }

    const memberRow = db.prepare('SELECT * FROM members WHERE id = ?').get(cardRow.member_id) as
      | Record<string, unknown>
      | undefined;
    if (!memberRow) {
      res.status(404).json({ error: 'Data anggota terkait tidak ditemukan.' });
      return;
    }

    const settings = getSettings(db);
    const member = mapMemberRow(memberRow);
    const snapshot = buildCardSnapshot(member, settings);
    const nextVersion = cardRow.version + 1;
    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare('UPDATE member_cards SET version = ?, snapshot_json = ?, updated_at = ? WHERE id = ?').run(
        nextVersion,
        JSON.stringify(snapshot),
        now,
        cardRow.id
      );
      db.prepare(
        `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId('ver'),
        cardRow.id,
        nextVersion,
        cardRow.template_id,
        cardRow.status,
        JSON.stringify(snapshot),
        'Sinkronisasi data terbaru anggota & lembaga',
        req.user!.fullName,
        now
      );
    });
    tx();

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'SYNC_CARD',
      'card',
      cardRow.id,
      `Sinkronisasi kartu ${member.fullName} ke versi ${nextVersion}.`
    );
    scheduleAppsScriptAutoSync();
    const card = getAllCardsWithMembers().find((c) => c.id === cardRow.id);
    res.json({ card });
  });

  router.patch('/cards/:id/status', requireAction('revoke_cards'), (req: AuthedRequest, res) => {
    const db = getDb();
    const status = sanitizeText(req.body?.status, 40) as CardStatus;
    const allowed: CardStatus[] = ['Draft', 'Menunggu Verifikasi', 'Aktif', 'Nonaktif', 'Kadaluarsa', 'Dicabut'];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Status kartu tidak valid.' });
      return;
    }

    const cardRow = db.prepare('SELECT * FROM member_cards WHERE id = ?').get(req.params.id) as
      | { id: string; version: number; template_id: string; snapshot_json: string; issued_at: string | null }
      | undefined;
    if (!cardRow) {
      res.status(404).json({ error: 'Kartu tidak ditemukan.' });
      return;
    }

    const now = new Date().toISOString();
    const issuedAt = status === 'Aktif' && !cardRow.issued_at ? now : cardRow.issued_at;
    const note = sanitizeText(req.body?.note || `Perubahan status kartu menjadi ${status}`, 200);

    const tx = db.transaction(() => {
      db.prepare('UPDATE member_cards SET status = ?, issued_at = ?, updated_at = ? WHERE id = ?').run(
        status,
        issuedAt,
        now,
        cardRow.id
      );
      db.prepare(
        `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId('ver'),
        cardRow.id,
        cardRow.version,
        cardRow.template_id,
        status,
        cardRow.snapshot_json,
        note,
        req.user!.fullName,
        now
      );
    });
    tx();

    logActivity(db, req.user!.fullName, req.user!.role, 'UPDATE_CARD_STATUS', 'card', cardRow.id, note);
    scheduleAppsScriptAutoSync();
    const card = getAllCardsWithMembers().find((c) => c.id === cardRow.id);
    res.json({ card });
  });

  router.get('/cards/:id/versions', requireAction('manage_cards'), (req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM card_versions WHERE card_id = ? ORDER BY created_at DESC')
      .all(req.params.id) as Array<Record<string, unknown>>;
    res.json({
      versions: rows.map((r) => ({
        id: r.id,
        cardId: r.card_id,
        version: r.version,
        templateId: r.template_id,
        status: r.status,
        snapshot: JSON.parse(String(r.snapshot_json)),
        changeNote: r.change_note,
        createdBy: r.created_by,
        createdAt: r.created_at,
      })),
    });
  });

  // ---- VERIFICATION MANAGEMENT ----
  router.get('/verifications', requireAction('manage_cards'), (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT v.*, mc.member_id, m.full_name, m.member_code, m.category
         FROM verifications v
         LEFT JOIN member_cards mc ON mc.id = v.card_id
         LEFT JOIN members m ON m.id = mc.member_id
         ORDER BY v.verified_at DESC
         LIMIT 100`
      )
      .all();
    res.json({ logs: rows });
  });

  // ---- ANNOUNCEMENTS ----
  router.get('/announcements', requireAction('view_dashboard'), (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM announcements ORDER BY is_pinned DESC, created_at DESC').all();
    res.json({
      announcements: rows.map((r: any) => ({
        id: r.id,
        title: r.title,
        content: r.content,
        targetCategory: r.target_category,
        isPinned: Boolean(r.is_pinned),
        createdBy: r.created_by,
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/announcements', requireAction('manage_announcements'), (req: AuthedRequest, res) => {
    const db = getDb();
    const title = sanitizeText(req.body?.title, 140);
    const content = sanitizeText(req.body?.content, 1500);
    const targetCategory = sanitizeText(req.body?.targetCategory || 'Semua', 50);
    const isPinned = Boolean(req.body?.isPinned);

    if (!title || !content) {
      res.status(400).json({ error: 'Judul dan isi pengumuman wajib diisi.' });
      return;
    }

    const id = generateId('ann');
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO announcements (id, title, content, target_category, is_pinned, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, title, content, targetCategory, isPinned ? 1 : 0, req.user!.fullName, now);

    logActivity(db, req.user!.fullName, req.user!.role, 'CREATE_ANNOUNCEMENT', 'announcement', id, `Menerbitkan pengumuman "${title}".`);
    scheduleAppsScriptAutoSync();
    res.status(201).json({
      announcement: { id, title, content, targetCategory, isPinned, createdBy: req.user!.fullName, createdAt: now },
    });
  });

  router.delete('/announcements/:id', requireAction('manage_announcements'), (req: AuthedRequest, res) => {
    const db = getDb();
    db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
    logActivity(db, req.user!.fullName, req.user!.role, 'DELETE_ANNOUNCEMENT', 'announcement', req.params.id, 'Menghapus pengumuman.');
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });

  // ---- SETTINGS, MFA SECURITY, APPS SCRIPT & SAFE MIGRATION ----
  router.get('/settings', requireAction('view_dashboard'), (_req, res) => {
    const db = getDb();
    res.json({ settings: getSettings(db) });
  });

  router.put('/settings', requireAction('manage_settings'), (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const current = getSettings(db);
      const body = req.body || {};

      const nextSettings: InstitutionSettings = {
        name: sanitizeText(body.name ?? current.name, 120) || current.name,
        tagline: sanitizeText(body.tagline ?? current.tagline, 180),
        logoUrl: body.logoUrl !== undefined ? validateImagePayload(body.logoUrl) : current.logoUrl,
        address: sanitizeText(body.address ?? current.address, 300),
        whatsapp: sanitizeText(body.whatsapp ?? current.whatsapp, 40),
        email: sanitizeText(body.email ?? current.email, 120),
        website: sanitizeText(body.website ?? current.website, 120),
        leaderName: sanitizeText(body.leaderName ?? current.leaderName, 120),
        leaderTitle: sanitizeText(body.leaderTitle ?? current.leaderTitle, 120),
        signatureUrl: body.signatureUrl !== undefined ? validateImagePayload(body.signatureUrl) : current.signatureUrl,
        stampUrl: body.stampUrl !== undefined ? validateImagePayload(body.stampUrl) : current.stampUrl,
        cardValidityYears: Math.max(1, Math.min(10, Number(body.cardValidityYears) || current.cardValidityYears)),
        memberIdFormat: sanitizeText(body.memberIdFormat ?? current.memberIdFormat, 60) || 'ALB-{CAT}-{YEAR}-{SEQ}',
        categories: Array.isArray(body.categories) && body.categories.length > 0
          ? body.categories.map((c: unknown) => sanitizeText(c, 40)).filter(Boolean)
          : current.categories,
        usageInfo: sanitizeText(body.usageInfo ?? current.usageInfo, 800),
        returnInfo: sanitizeText(body.returnInfo ?? current.returnInfo, 400),
      };

      saveSettings(db, nextSettings);
      logActivity(db, req.user!.fullName, req.user!.role, 'UPDATE_SETTINGS', 'settings', 'institution', 'Memperbarui pengaturan identitas lembaga.');
      scheduleAppsScriptAutoSync();
      res.json({ settings: nextSettings });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Gagal memperbarui pengaturan lembaga.' });
    }
  });

  router.get('/settings/mfa', requireAction('manage_settings'), (_req, res) => {
    const db = getDb();
    res.json({ mfa: getMfaSecuritySummary(db) });
  });

  router.put('/settings/mfa', requireAction('manage_settings'), (req: AuthedRequest, res) => {
    const db = getDb();
    const mfaEnabled = req.body?.mfaEnabled !== false;
    const newMfaPassword = typeof req.body?.newMfaPassword === 'string' ? req.body.newMfaPassword.trim() : '';
    const newMfaPin = typeof req.body?.newMfaPin === 'string' ? req.body.newMfaPin.trim() : '';

    if (newMfaPassword && newMfaPassword.length < 6) {
      res.status(400).json({ error: 'Password MFA Portal Admin minimal 6 karakter.' });
      return;
    }
    if (newMfaPin && !validateSixDigitPin(newMfaPin)) {
      res.status(400).json({ error: 'Kode PIN Keamanan harus tepat 6 digit angka.' });
      return;
    }

    const summary = saveMfaSecurityConfig(db, {
      mfaEnabled,
      newMfaPassword: newMfaPassword || undefined,
      newMfaPin: newMfaPin || undefined,
    });
    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'UPDATE_MFA_SETTINGS',
      'security',
      'mfa',
      `Memperbarui keamanan MFA Portal Admin (Aktif: ${mfaEnabled}).`
    );
    res.json({ mfa: summary });
  });

  router.get('/integrations/apps-script', requireAction('manage_settings'), (_req, res) => {
    const db = getDb();
    res.json({ config: getAppsScriptPublicConfig(db) });
  });

  router.put('/integrations/apps-script', requireAction('manage_settings'), (req: AuthedRequest, res) => {
    const db = getDb();
    const webAppUrlRaw = typeof req.body?.webAppUrl === 'string' ? req.body.webAppUrl.trim() : '';
    const check = validateAppsScriptUrl(webAppUrlRaw);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const secretInput = typeof req.body?.secret === 'string' ? req.body.secret.trim() : '';
    const clearSecret = Boolean(req.body?.clearSecret);
    const autoSync = Boolean(req.body?.autoSync);

    const config = saveAppsScriptServerConfig(db, {
      webAppUrl: check.normalizedUrl || '',
      secret: clearSecret ? '' : secretInput ? secretInput : undefined,
      autoSync,
    });

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'UPDATE_APPS_SCRIPT',
      'integration',
      'apps_script',
      `Memperbarui konfigurasi Google Apps Script (Auto-Sync: ${autoSync ? 'Aktif' : 'Nonaktif'}).`
    );
    res.json({ config });
  });

  router.post('/integrations/apps-script/test', requireAction('manage_settings'), async (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const current = getAppsScriptServerConfig(db);
      const overrideUrl = typeof req.body?.webAppUrl === 'string' ? req.body.webAppUrl.trim() : current.webAppUrl;
      const overrideSecret =
        typeof req.body?.secret === 'string' && req.body.secret.trim().length > 0
          ? req.body.secret.trim()
          : current.secret;

      const check = validateAppsScriptUrl(overrideUrl);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.error || 'Masukkan URL Web App Apps Script terlebih dahulu.' });
        return;
      }

      const result = await invokeAppsScript(check.normalizedUrl, overrideSecret, 'ping');
      const config = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Terhubung · ${sanitizeText(result.spreadsheetName || 'Google Sheets', 80)}`,
      });
      res.json({ ok: true, result, config });
    } catch (err: any) {
      const db = getDb();
      const config = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal uji koneksi: ${sanitizeText(err?.message || 'Tidak terjangkau', 120)}`,
      });
      res.status(400).json({ error: err?.message || 'Gagal menghubungi Google Apps Script.', config });
    }
  });

  router.post('/integrations/apps-script/sync', requireAction('manage_settings'), async (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const cfg = getAppsScriptServerConfig(db);
      const check = validateAppsScriptUrl(cfg.webAppUrl);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.error || 'Simpan URL Web App Apps Script terlebih dahulu.' });
        return;
      }

      const payload = buildAppsScriptSyncPayload(db);
      const result = await invokeAppsScript(check.normalizedUrl, cfg.secret, 'sync_all', payload);
      const now = new Date().toISOString();
      const config = saveAppsScriptServerConfig(db, {
        lastSyncAt: now,
        lastSyncStatus: `Sinkronisasi Push berhasil (${payload.members.length} anggota, ${payload.cards.length} kartu)`,
      });

      logActivity(
        db,
        req.user!.fullName,
        req.user!.role,
        'APPS_SCRIPT_PUSH',
        'integration',
        'apps_script',
        `Mengirim ${payload.members.length} anggota & ${payload.cards.length} kartu ke Google Sheets.`
      );
      res.json({ ok: true, result, config });
    } catch (err: any) {
      const db = getDb();
      const config = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal Push: ${sanitizeText(err?.message || 'Error', 120)}`,
      });
      res.status(400).json({ error: err?.message || 'Gagal mengirim data ke Google Sheets.', config });
    }
  });

  router.post('/integrations/apps-script/pull', requireAction('manage_settings'), async (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const cfg = getAppsScriptServerConfig(db);
      const check = validateAppsScriptUrl(cfg.webAppUrl);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.error || 'Simpan URL Web App Apps Script terlebih dahulu.' });
        return;
      }

      const result = await invokeAppsScript(check.normalizedUrl, cfg.secret, 'pull_all');
      const now = new Date().toISOString();
      const importedCount = pullAppsScriptDataIntoDb(db, result);

      const config = saveAppsScriptServerConfig(db, {
        lastSyncAt: now,
        lastSyncStatus: `Sinkronisasi Pull berhasil (${importedCount} baris anggota diperbarui)`,
      });

      logActivity(
        db,
        req.user!.fullName,
        req.user!.role,
        'APPS_SCRIPT_PULL',
        'integration',
        'apps_script',
        `Mengambil ${importedCount} data anggota dari Google Sheets.`
      );
      res.json({ ok: true, importedCount, config });
    } catch (err: any) {
      const db = getDb();
      const config = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal Pull: ${sanitizeText(err?.message || 'Error', 120)}`,
      });
      res.status(400).json({ error: err?.message || 'Gagal mengambil data dari Google Sheets.', config });
    }
  });

  router.post('/settings/migrate', requireAction('manage_settings'), (req: AuthedRequest, res) => {
    const db = getDb();
    const report = runSafeMigration(db);
    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'SAFE_MIGRATION',
      'database',
      'albayan.db',
      `Safe Migration selesai memeriksa ${report.checkedTables.length} tabel tanpa menghapus data.`
    );
    res.json({ report });
  });

  // ---- USER ACCOUNTS & RBAC ----
  router.get('/users', requireAction('manage_accounts'), (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.full_name, u.role, u.member_id, u.is_active, u.last_login_at, u.created_at,
                m.member_code
         FROM users u
         LEFT JOIN members m ON m.id = u.member_id
         ORDER BY u.created_at DESC`
      )
      .all();
    res.json({
      users: rows.map((r: any) => ({
        id: r.id,
        username: r.username,
        fullName: r.full_name,
        role: r.role,
        memberId: r.member_id,
        memberCode: r.member_code || null,
        isActive: Boolean(r.is_active),
        lastLoginAt: r.last_login_at,
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/users', requireAction('manage_accounts'), (req: AuthedRequest, res) => {
    const db = getDb();
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = sanitizeText(req.body?.role, 30) as UserRole;
    const memberId = req.body?.memberId ? sanitizeText(req.body.memberId, 80) : null;

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      res.status(400).json({ error: 'Username tidak valid (minimal 3 karakter alfanumerik/titik/garis bawah).' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
      return;
    }
    if (!['super_admin', 'admin', 'operator', 'member'].includes(role)) {
      res.status(400).json({ error: 'Role tidak valid.' });
      return;
    }
    if (role === 'member' && !memberId) {
      res.status(400).json({ error: 'Akun dengan role Member wajib dihubungkan ke data anggota.' });
      return;
    }

    const exists = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username);
    if (exists) {
      res.status(409).json({ error: 'Username sudah digunakan.' });
      return;
    }

    const id = generateId('usr');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, username, hashPassword(password), fullName || username, role, memberId, now);

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'CREATE_USER',
      'user',
      id,
      `Membuat akun ${username} (${role}).`
    );
    res.status(201).json({
      user: { id, username, fullName: fullName || username, role, memberId, isActive: true, lastLoginAt: null, createdAt: now },
    });
  });

  router.patch('/users/:id', requireAction('manage_accounts'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id) as
      | { id: string; username: string; role: UserRole; is_active: number }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    if (target.id === req.user!.id && req.body?.isActive === false) {
      res.status(400).json({ error: 'Tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }

    const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : target.is_active;
    const role = ['super_admin', 'admin', 'operator', 'member'].includes(req.body?.role)
      ? req.body.role
      : target.role;

    db.prepare('UPDATE users SET is_active = ?, role = ? WHERE id = ?').run(isActive, role, target.id);
    if (!isActive) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
    }
    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'UPDATE_USER',
      'user',
      target.id,
      `Memperbarui akun ${target.username} (role: ${role}, aktif: ${Boolean(isActive)}).`
    );
    res.json({ ok: true });
  });

  router.post('/users/:id/reset-password', requireAction('manage_accounts'), (req: AuthedRequest, res) => {
    const db = getDb();
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }
    const target = db.prepare('SELECT username FROM users WHERE id = ?').get(req.params.id) as
      | { username: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.params.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'RESET_PASSWORD',
      'user',
      req.params.id,
      `Mereset kata sandi akun ${target.username}.`
    );
    res.json({ ok: true });
  });

  router.delete('/users/:id', requireAction('manage_accounts'), (req: AuthedRequest, res) => {
    const db = getDb();
    if (req.params.id === req.user!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang aktif digunakan.' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
    logActivity(db, req.user!.fullName, req.user!.role, 'DELETE_USER', 'user', req.params.id, 'Menghapus akun pengguna.');
    res.json({ ok: true });
  });

  // ---- PROFILE CHANGE REQUESTS ----
  router.get('/change-requests', requireAction('edit_member'), (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT cr.*, m.full_name AS member_name, m.member_code
         FROM change_requests cr
         JOIN members m ON m.id = cr.member_id
         ORDER BY cr.created_at DESC`
      )
      .all();
    res.json({
      requests: rows.map((r: any) => ({
        id: r.id,
        memberId: r.member_id,
        memberName: r.member_name,
        memberCode: r.member_code,
        requestedFields: JSON.parse(r.requested_fields_json),
        reason: r.reason,
        status: r.status,
        adminNote: r.admin_note,
        createdAt: r.created_at,
        reviewedAt: r.reviewed_at,
      })),
    });
  });

  router.patch('/change-requests/:id', requireAction('edit_member'), (req: AuthedRequest, res) => {
    const db = getDb();
    const status = req.body?.status === 'Disetujui' ? 'Disetujui' : 'Ditolak';
    const adminNote = sanitizeText(req.body?.adminNote, 240);
    const cr = db.prepare('SELECT * FROM change_requests WHERE id = ?').get(req.params.id) as
      | { id: string; member_id: string; requested_fields_json: string }
      | undefined;
    if (!cr) {
      res.status(404).json({ error: 'Permintaan perubahan tidak ditemukan.' });
      return;
    }

    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare('UPDATE change_requests SET status = ?, admin_note = ?, reviewed_at = ? WHERE id = ?').run(
        status,
        adminNote,
        now,
        cr.id
      );

      if (status === 'Disetujui') {
        const fields = JSON.parse(cr.requested_fields_json) as Record<string, string>;
        if (fields.whatsapp) {
          db.prepare('UPDATE members SET whatsapp = ?, updated_at = ? WHERE id = ?').run(
            normalizeWhatsapp(sanitizeText(fields.whatsapp, 30)),
            now,
            cr.member_id
          );
        }
        if (fields.address) {
          db.prepare('UPDATE members SET address = ?, updated_at = ? WHERE id = ?').run(
            sanitizeText(fields.address, 300),
            now,
            cr.member_id
          );
        }
        if (fields.email) {
          db.prepare('UPDATE members SET email = ?, updated_at = ? WHERE id = ?').run(
            sanitizeText(fields.email, 120),
            now,
            cr.member_id
          );
        }
      }
    });
    tx();

    logActivity(
      db,
      req.user!.fullName,
      req.user!.role,
      'REVIEW_CHANGE_REQUEST',
      'change_request',
      cr.id,
      `${status} pengajuan perubahan data anggota.`
    );
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });

  // ---- MEMBER PORTAL (STRICT OWNERSHIP) ----
  router.get('/member-portal/overview', requireAction('member_portal'), (req: AuthedRequest, res) => {
    const db = getDb();
    const memberId = req.user!.memberId;
    if (!memberId) {
      res.status(404).json({ error: 'Akun ini belum terhubung ke profil anggota.' });
      return;
    }

    const memberRow = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as
      | Record<string, unknown>
      | undefined;
    if (!memberRow) {
      res.status(404).json({ error: 'Profil anggota tidak ditemukan.' });
      return;
    }

    const member = mapMemberRow(memberRow);
    const settings = getSettings(db);
    const cardRow = db
      .prepare('SELECT * FROM member_cards WHERE member_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(memberId) as Record<string, unknown> | undefined;

    let card: MemberCard | null = null;
    let template: CardTemplate | null = null;

    if (cardRow) {
      card = {
        id: String(cardRow.id),
        memberId: String(cardRow.member_id),
        templateId: String(cardRow.template_id),
        verificationToken: String(cardRow.verification_token),
        status: String(cardRow.status) as CardStatus,
        version: Number(cardRow.version),
        issuedAt: cardRow.issued_at ? String(cardRow.issued_at) : null,
        expiresAt: cardRow.expires_at ? String(cardRow.expires_at) : null,
        snapshot: JSON.parse(String(cardRow.snapshot_json)),
        createdAt: String(cardRow.created_at),
        updatedAt: String(cardRow.updated_at),
      };
      const allTpls = listTemplatesFromDb(db);
      template = allTpls.find((t) => t.id === card!.templateId) || allTpls[0] || null;
    }

    const announcements = db
      .prepare(
        `SELECT * FROM announcements
         WHERE target_category = 'Semua' OR target_category = ?
         ORDER BY is_pinned DESC, created_at DESC LIMIT 10`
      )
      .all(member.category)
      .map((r: any) => ({
        id: r.id,
        title: r.title,
        content: r.content,
        targetCategory: r.target_category,
        isPinned: Boolean(r.is_pinned),
        createdBy: r.created_by,
        createdAt: r.created_at,
      }));

    const changeRequests = db
      .prepare('SELECT * FROM change_requests WHERE member_id = ? ORDER BY created_at DESC LIMIT 10')
      .all(memberId)
      .map((r: any) => ({
        id: r.id,
        memberId: r.member_id,
        requestedFields: JSON.parse(r.requested_fields_json),
        reason: r.reason,
        status: r.status,
        adminNote: r.admin_note,
        createdAt: r.created_at,
        reviewedAt: r.reviewed_at,
      }));

    res.json({ member, card, template, settings, announcements, changeRequests });
  });

  router.post('/member-portal/change-requests', requireAction('member_portal'), (req: AuthedRequest, res) => {
    const db = getDb();
    const memberId = req.user!.memberId;
    if (!memberId) {
      res.status(403).json({ error: 'Akun anggota tidak valid.' });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 300);
    const rawFields = req.body?.requestedFields || {};
    const requestedFields: Record<string, string> = {};
    if (rawFields.whatsapp) requestedFields.whatsapp = normalizeWhatsapp(sanitizeText(rawFields.whatsapp, 30));
    if (rawFields.address) requestedFields.address = sanitizeText(rawFields.address, 300);
    if (rawFields.email) requestedFields.email = sanitizeText(rawFields.email, 120);

    if (Object.keys(requestedFields).length === 0 || !reason) {
      res.status(400).json({ error: 'Isi minimal satu data yang diajukan beserta alasannya.' });
      return;
    }

    const id = generateId('req');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO change_requests (id, member_id, requested_fields_json, reason, status, admin_note, created_at)
       VALUES (?, ?, ?, ?, 'Menunggu', '', ?)`
    ).run(id, memberId, JSON.stringify(requestedFields), reason, now);

    logActivity(
      db,
      req.user!.fullName,
      'member',
      'SUBMIT_CHANGE_REQUEST',
      'change_request',
      id,
      'Mengajukan permohonan pembaruan data pribadi.'
    );
    res.status(201).json({ id, status: 'Menunggu' });
  });

  // ---- ACTIVITY LOGS ----
  router.get('/activity-logs', requireAction('view_reports'), (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 100').all();
    res.json({
      logs: rows.map((r: any) => ({
        id: r.id,
        actorName: r.actor_name,
        actorRole: r.actor_role,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        detail: r.detail,
        createdAt: r.created_at,
      })),
    });
  });

  return router;
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      await ensureDbReady();
      next();
    } catch (err) {
      next(err);
    }
  });
  app.use('/api', createApiRouter());
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[AL BAYAN API Error]', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err?.message || 'Terjadi kesalahan internal pada server API.',
      });
    }
  });
  return app;
}
