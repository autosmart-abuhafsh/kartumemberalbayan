import fs from 'node:fs';
import path from 'node:path';
import type {
  AppsScriptConfig,
  CardElement,
  CardSnapshotData,
  CardTemplate,
  InstitutionSettings,
  Member,
  MemberCard,
  MfaSecuritySummary,
} from '../src/types';
import { createStarterTemplates } from '../src/utils/defaultTemplates';
import { getMemberClassOrRole, OFFICIAL_LOGO_URL } from '../src/utils/domain';
import {
  generateId,
  generateVerificationToken,
  hashPassword,
  timingSafeStringEqual,
  verifyPassword,
} from './security';
import { openSqliteDatabase, type SqliteDatabase } from './sqliteAdapter';

const LEGACY_LOGO_URL = '/src/assets/images/albayan_logo_1796005074570.jpg';
export const DEFAULT_SUPERADMIN_USERNAME = 'superadmin';
export const DEFAULT_SUPERADMIN_PASSWORD_FALLBACK = 'albayan2026';

export function isVercelRuntime(): boolean {
  return (
    process.env.VERCEL === '1' ||
    process.env.VERCEL === 'true' ||
    Boolean(process.env.VERCEL_ENV)
  );
}

function resolveDataDir(): string {
  if (isVercelRuntime()) {
    return path.join('/tmp', 'albayan-data');
  }
  const preferred = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    return path.join('/tmp', 'albayan-data');
  }
}

let dbInstance: SqliteDatabase | null = null;
let dbEngine: 'better-sqlite3' | 'sql.js' | null = null;
let dbInitPromise: Promise<SqliteDatabase> | null = null;

export async function ensureDbReady(): Promise<SqliteDatabase> {
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    const dataDir = resolveDataDir();
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = path.join(dataDir, 'albayan.db');
    const opened = await openSqliteDatabase(dbPath, {
      preferNative: !isVercelRuntime(),
    });
    opened.db.pragma('journal_mode = WAL');
    opened.db.pragma('foreign_keys = ON');
    dbInstance = opened.db;
    dbEngine = opened.engine;
    runSafeMigration(opened.db);
    seedInitialData(opened.db);
    return opened.db;
  })();

  try {
    return await dbInitPromise;
  } catch (err) {
    dbInitPromise = null;
    throw err;
  }
}

export function getDb(): SqliteDatabase {
  if (!dbInstance) {
    throw new Error('Database belum diinisialisasi. Pastikan ensureDbReady() telah dijalankan.');
  }
  return dbInstance;
}

export function getDbEngine(): 'better-sqlite3' | 'sql.js' | null {
  return dbEngine;
}

export interface MigrationReport {
  checkedTables: string[];
  addedColumns: string[];
  timestamp: string;
}

function ensureColumns(
  db: SqliteDatabase,
  table: string,
  requiredColumns: Array<{ name: string; definition: string }>,
  addedColumns: string[]
) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  const existingNames = new Set(existing.map((c) => c.name));
  for (const col of requiredColumns) {
    if (!existingNames.has(col.name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col.name} ${col.definition}`);
      addedColumns.push(`${table}.${col.name}`);
    }
  }
}

/**
 * Safe Migration:
 * - Creates missing tables with CREATE TABLE IF NOT EXISTS.
 * - Verifies all columns exist and appends missing columns via ALTER TABLE.
 * - NEVER drops tables or clears existing records.
 */
export function runSafeMigration(db: SqliteDatabase): MigrationReport {
  const addedColumns: string[] = [];

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      member_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      category TEXT NOT NULL,
      gender TEXT DEFAULT 'Laki-laki',
      birth_place TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      address TEXT DEFAULT '',
      whatsapp TEXT DEFAULT '',
      email TEXT DEFAULT '',
      class_name TEXT DEFAULT '',
      entry_year TEXT DEFAULT '',
      guardian_name TEXT DEFAULT '',
      guardian_whatsapp TEXT DEFAULT '',
      student_status TEXT DEFAULT '',
      position TEXT DEFAULT '',
      teaching_field TEXT DEFAULT '',
      teacher_status TEXT DEFAULT '',
      division TEXT DEFAULT '',
      service_period TEXT DEFAULT '',
      join_date TEXT NOT NULL,
      admin_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Aktif',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      member_id TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mfa_challenges (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS card_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      category_target TEXT DEFAULT 'Semua',
      orientation TEXT NOT NULL DEFAULT 'landscape',
      width_mm REAL NOT NULL DEFAULT 85.6,
      height_mm REAL NOT NULL DEFAULT 53.98,
      front_background TEXT NOT NULL,
      back_background TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_elements (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      side TEXT NOT NULL,
      type TEXT NOT NULL,
      config_json TEXT NOT NULL,
      z_index INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (template_id) REFERENCES card_templates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS member_cards (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      verification_token TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft',
      version INTEGER NOT NULL DEFAULT 1,
      issued_at TEXT,
      expires_at TEXT,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
      FOREIGN KEY (template_id) REFERENCES card_templates(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS card_versions (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      template_id TEXT NOT NULL,
      status TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      change_note TEXT DEFAULT '',
      created_by TEXT DEFAULT 'Sistem',
      created_at TEXT NOT NULL,
      FOREIGN KEY (card_id) REFERENCES member_cards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      card_id TEXT,
      token TEXT NOT NULL,
      result_status TEXT NOT NULL,
      user_agent TEXT DEFAULT '',
      verified_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      target_category TEXT NOT NULL DEFAULT 'Semua',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS change_requests (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      requested_fields_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu',
      admin_note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      detail TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL
    );
  `);

  // Safe column migration checks (non-destructive)
  ensureColumns(db, 'members', [{ name: 'service_period', definition: "TEXT DEFAULT ''" }], addedColumns);
  ensureColumns(db, 'card_templates', [{ name: 'category_target', definition: "TEXT DEFAULT 'Semua'" }], addedColumns);

  return {
    checkedTables: [
      'settings',
      'members',
      'users',
      'sessions',
      'mfa_challenges',
      'revoked_tokens',
      'card_templates',
      'card_elements',
      'member_cards',
      'card_versions',
      'verifications',
      'announcements',
      'change_requests',
      'activity_log',
    ],
    addedColumns,
    timestamp: new Date().toISOString(),
  };
}

export const DEFAULT_SETTINGS: InstitutionSettings = {
  name: 'TPQ Tahfidz Al Bayan',
  tagline: 'Mencetak Generasi Qurani Berakhlak Mulia',
  logoUrl: OFFICIAL_LOGO_URL,
  address: 'Jl. Masjid Al-Bayan No. 14, Cilandak, Jakarta Selatan 12430',
  whatsapp: '0812-8840-2026',
  email: 'sekretariat@tpqalbayan.sch.id',
  website: 'www.tpqalbayan.sch.id',
  leaderName: 'Ust. H. Ahmad Fauzi, Lc., M.A.',
  leaderTitle: 'Pimpinan TPQ Tahfidz Al Bayan',
  signatureUrl: '',
  stampUrl: '',
  cardValidityYears: 3,
  memberIdFormat: 'ALB-{CAT}-{YEAR}-{SEQ}',
  categories: ['Santri', 'Pengajar', 'Pengurus'],
  usageInfo:
    '1. Kartu ini adalah identitas resmi anggota TPQ Tahfidz Al Bayan.\n2. Wajib dibawa saat kegiatan belajar, tahfidz, dan ujian munaqasyah.\n3. Tidak diperkenankan dipindahtangankan kepada pihak lain.',
  returnInfo:
    'Apabila menemukan kartu ini, mohon mengembalikannya ke Sekretariat TPQ Tahfidz Al Bayan atau hubungi nomor WhatsApp tertera.',
};

export function getSettings(db: SqliteDatabase): InstitutionSettings {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('institution') as
    | { value: string }
    | undefined;
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value) as Partial<InstitutionSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      logoUrl: !parsed.logoUrl || parsed.logoUrl === LEGACY_LOGO_URL ? OFFICIAL_LOGO_URL : parsed.logoUrl,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(db: SqliteDatabase, settings: InstitutionSettings): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run('institution', JSON.stringify(settings), now);
}

// ---- MFA SECURITY SETTINGS ----

interface MfaServerRecord {
  mfaEnabled: boolean;
  mfaPasswordHash: string;
  mfaPinHash: string;
  isDefaultUnifiedPin: boolean;
  updatedAt: string;
}

const DEFAULT_UNIFIED_MFA_CODE = '292802';

function getOrSeedMfaRecord(db: SqliteDatabase): MfaServerRecord {
  const row = db.prepare('SELECT value, updated_at FROM settings WHERE key = ?').get('mfa_security') as
    | { value: string; updated_at: string }
    | undefined;
  if (row) {
    try {
      const parsed = JSON.parse(row.value) as MfaServerRecord;
      return {
        mfaEnabled: parsed.mfaEnabled !== false,
        mfaPasswordHash: parsed.mfaPasswordHash || hashPassword(DEFAULT_UNIFIED_MFA_CODE),
        mfaPinHash: parsed.mfaPinHash || hashPassword(DEFAULT_UNIFIED_MFA_CODE),
        isDefaultUnifiedPin: Boolean(parsed.isDefaultUnifiedPin),
        updatedAt: parsed.updatedAt || row.updated_at,
      };
    } catch {
      // Fall through to re-seed defaults cleanly
    }
  }
  const now = new Date().toISOString();
  const initialPassword = process.env.ADMIN_MFA_PASSWORD?.trim() || DEFAULT_UNIFIED_MFA_CODE;
  const initialPin = process.env.ADMIN_MFA_PIN?.trim() || DEFAULT_UNIFIED_MFA_CODE;
  const record: MfaServerRecord = {
    mfaEnabled: true,
    mfaPasswordHash: hashPassword(initialPassword),
    mfaPinHash: hashPassword(initialPin),
    isDefaultUnifiedPin: initialPassword === DEFAULT_UNIFIED_MFA_CODE && initialPin === DEFAULT_UNIFIED_MFA_CODE,
    updatedAt: now,
  };
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run('mfa_security', JSON.stringify(record), now);
  return record;
}

export function getMfaSecuritySummary(db: SqliteDatabase): MfaSecuritySummary {
  const rec = getOrSeedMfaRecord(db);
  return {
    mfaEnabled: rec.mfaEnabled,
    isDefaultUnifiedPin: rec.isDefaultUnifiedPin,
    updatedAt: rec.updatedAt || null,
  };
}

export function verifyAdminMfaCredentials(
  db: SqliteDatabase,
  mfaPassword: string,
  mfaPin: string
): boolean {
  const rec = getOrSeedMfaRecord(db);
  const envPass = process.env.ADMIN_MFA_PASSWORD?.trim();
  const envPin = process.env.ADMIN_MFA_PIN?.trim();

  const passOk = envPass
    ? timingSafeStringEqual(mfaPassword, envPass)
    : verifyPassword(mfaPassword, rec.mfaPasswordHash);
  const pinOk = envPin
    ? timingSafeStringEqual(mfaPin, envPin)
    : verifyPassword(mfaPin, rec.mfaPinHash);

  return passOk && pinOk;
}

export function saveMfaSecurityConfig(
  db: SqliteDatabase,
  opts: { mfaEnabled: boolean; newMfaPassword?: string; newMfaPin?: string }
): MfaSecuritySummary {
  const current = getOrSeedMfaRecord(db);
  const now = new Date().toISOString();
  const nextPassHash = opts.newMfaPassword ? hashPassword(opts.newMfaPassword) : current.mfaPasswordHash;
  const nextPinHash = opts.newMfaPin ? hashPassword(opts.newMfaPin) : current.mfaPinHash;
  const isDefault =
    opts.newMfaPassword || opts.newMfaPin
      ? opts.newMfaPassword === DEFAULT_UNIFIED_MFA_CODE && opts.newMfaPin === DEFAULT_UNIFIED_MFA_CODE
      : current.isDefaultUnifiedPin;

  const nextRecord: MfaServerRecord = {
    mfaEnabled: opts.mfaEnabled,
    mfaPasswordHash: nextPassHash,
    mfaPinHash: nextPinHash,
    isDefaultUnifiedPin: isDefault,
    updatedAt: now,
  };
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run('mfa_security', JSON.stringify(nextRecord), now);

  return {
    mfaEnabled: nextRecord.mfaEnabled,
    isDefaultUnifiedPin: nextRecord.isDefaultUnifiedPin,
    updatedAt: now,
  };
}

export function cleanupExpiredMfaChallenges(db: SqliteDatabase): void {
  db.prepare('DELETE FROM mfa_challenges WHERE expires_at < ?').run(new Date().toISOString());
}

// ---- APPS SCRIPT & GOOGLE SHEETS SYNC CONFIG ----

export interface AppsScriptServerRecord {
  webAppUrl: string;
  secret: string;
  autoSync: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: string;
}

export function getAppsScriptServerConfig(db: SqliteDatabase): AppsScriptServerRecord {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('apps_script') as
    | { value: string }
    | undefined;
  let stored: Partial<AppsScriptServerRecord> = {};
  if (row) {
    try {
      stored = JSON.parse(row.value) as Partial<AppsScriptServerRecord>;
    } catch {
      stored = {};
    }
  }
  return {
    webAppUrl: (stored.webAppUrl || process.env.APPS_SCRIPT_URL || '').trim(),
    secret: (stored.secret || process.env.APPS_SCRIPT_SECRET || '').trim(),
    autoSync: Boolean(stored.autoSync),
    lastSyncAt: stored.lastSyncAt || null,
    lastSyncStatus: stored.lastSyncStatus || 'Belum terhubung',
  };
}

function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 4) return '••••';
  return `${secret.slice(0, 2)}••••••${secret.slice(-2)}`;
}

export function getAppsScriptPublicConfig(db: SqliteDatabase): AppsScriptConfig {
  const rec = getAppsScriptServerConfig(db);
  return {
    webAppUrl: rec.webAppUrl,
    hasSecret: Boolean(rec.secret),
    secretPreview: maskSecret(rec.secret),
    autoSync: rec.autoSync,
    lastSyncAt: rec.lastSyncAt,
    lastSyncStatus: rec.lastSyncStatus,
  };
}

export function saveAppsScriptServerConfig(
  db: SqliteDatabase,
  patch: Partial<AppsScriptServerRecord>
): AppsScriptConfig {
  const current = getAppsScriptServerConfig(db);
  const now = new Date().toISOString();
  const next: AppsScriptServerRecord = {
    webAppUrl: patch.webAppUrl !== undefined ? patch.webAppUrl.trim() : current.webAppUrl,
    secret: patch.secret !== undefined ? patch.secret.trim() : current.secret,
    autoSync: patch.autoSync !== undefined ? Boolean(patch.autoSync) : current.autoSync,
    lastSyncAt: patch.lastSyncAt !== undefined ? patch.lastSyncAt : current.lastSyncAt,
    lastSyncStatus: patch.lastSyncStatus !== undefined ? patch.lastSyncStatus : current.lastSyncStatus,
  };
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run('apps_script', JSON.stringify(next), now);
  return getAppsScriptPublicConfig(db);
}

// ---- TEMPLATES ----

export function saveTemplateToDb(db: SqliteDatabase, tpl: CardTemplate): void {
  const insertTpl = db.prepare(`
    INSERT INTO card_templates (
      id, name, description, category_target, orientation, width_mm, height_mm,
      front_background, back_background, is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      category_target = excluded.category_target,
      orientation = excluded.orientation,
      width_mm = excluded.width_mm,
      height_mm = excluded.height_mm,
      front_background = excluded.front_background,
      back_background = excluded.back_background,
      is_default = excluded.is_default,
      updated_at = excluded.updated_at
  `);

  const delEl = db.prepare('DELETE FROM card_elements WHERE template_id = ?');
  const insEl = db.prepare(`
    INSERT INTO card_elements (id, template_id, side, type, config_json, z_index)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    if (tpl.isDefault) {
      db.prepare('UPDATE card_templates SET is_default = 0 WHERE id != ?').run(tpl.id);
    }
    insertTpl.run(
      tpl.id,
      tpl.name,
      tpl.description || '',
      tpl.categoryTarget || 'Semua',
      tpl.orientation,
      tpl.widthMm,
      tpl.heightMm,
      JSON.stringify(tpl.frontBackground),
      JSON.stringify(tpl.backBackground),
      tpl.isDefault ? 1 : 0,
      tpl.createdAt,
      tpl.updatedAt
    );
    delEl.run(tpl.id);
    for (const el of tpl.elements) {
      insEl.run(`${tpl.id}__${el.id}`, tpl.id, el.side, el.type, JSON.stringify(el), el.zIndex);
    }
  });
  tx();
}

export function listTemplatesFromDb(db: SqliteDatabase): CardTemplate[] {
  const rows = db
    .prepare('SELECT * FROM card_templates ORDER BY is_default DESC, created_at ASC')
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    category_target: string;
    orientation: CardTemplate['orientation'];
    width_mm: number;
    height_mm: number;
    front_background: string;
    back_background: string;
    is_default: number;
    created_at: string;
    updated_at: string;
  }>;

  const elStmt = db.prepare(
    'SELECT config_json FROM card_elements WHERE template_id = ? ORDER BY z_index ASC'
  );

  return rows.map((row) => {
    const elRows = elStmt.all(row.id) as Array<{ config_json: string }>;
    const elements: CardElement[] = elRows.map((er) => JSON.parse(er.config_json));
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      categoryTarget: row.category_target,
      orientation: row.orientation,
      widthMm: row.width_mm,
      heightMm: row.height_mm,
      frontBackground: JSON.parse(row.front_background),
      backBackground: JSON.parse(row.back_background),
      elements,
      isDefault: Boolean(row.is_default),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export function mapMemberRow(row: Record<string, unknown>): Member {
  return {
    id: String(row.id),
    memberCode: String(row.member_code),
    fullName: String(row.full_name),
    photoUrl: String(row.photo_url || ''),
    category: String(row.category),
    gender: (row.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki') as Member['gender'],
    birthPlace: String(row.birth_place || ''),
    birthDate: String(row.birth_date || ''),
    address: String(row.address || ''),
    whatsapp: String(row.whatsapp || ''),
    email: String(row.email || ''),
    className: String(row.class_name || ''),
    entryYear: String(row.entry_year || ''),
    guardianName: String(row.guardian_name || ''),
    guardianWhatsapp: String(row.guardian_whatsapp || ''),
    studentStatus: String(row.student_status || ''),
    position: String(row.position || ''),
    teachingField: String(row.teaching_field || ''),
    teacherStatus: String(row.teacher_status || ''),
    division: String(row.division || ''),
    servicePeriod: String(row.service_period || ''),
    joinDate: String(row.join_date || ''),
    adminNotes: String(row.admin_notes || ''),
    status: String(row.status || 'Aktif') as Member['status'],
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
    cardId: row.card_id ? String(row.card_id) : null,
    cardStatus: row.card_status ? (String(row.card_status) as Member['cardStatus']) : null,
    cardToken: row.card_token ? String(row.card_token) : null,
    cardVersion: row.card_version ? Number(row.card_version) : null,
  };
}

export function buildCardSnapshot(member: Member, settings: InstitutionSettings): CardSnapshotData {
  return {
    memberCode: member.memberCode,
    fullName: member.fullName,
    photoUrl: member.photoUrl,
    category: member.category,
    classOrRole: getMemberClassOrRole(member),
    entryYear: member.entryYear || member.joinDate.slice(0, 4),
    memberStatus: member.status,
    institutionName: settings.name,
    institutionLogo: settings.logoUrl,
    institutionAddress: settings.address,
    institutionWhatsapp: settings.whatsapp,
    institutionWebsite: settings.website,
    leaderName: settings.leaderName,
    leaderTitle: settings.leaderTitle,
    signatureUrl: settings.signatureUrl,
    stampUrl: settings.stampUrl,
  };
}

export function logActivity(
  db: SqliteDatabase,
  actorName: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  detail: string
): void {
  db.prepare(
    `INSERT INTO activity_log (id, actor_name, actor_role, action, entity_type, entity_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(generateId('log'), actorName, actorRole, action, entityType, entityId, detail, new Date().toISOString());
}

function upgradeLegacyLogosAndStarterTemplates(db: SqliteDatabase): void {
  // 1. Upgrade institution settings if still referencing the legacy generated logo
  const instRow = db.prepare('SELECT value FROM settings WHERE key = ?').get('institution') as
    | { value: string }
    | undefined;
  if (instRow) {
    try {
      const parsed = JSON.parse(instRow.value) as InstitutionSettings;
      if (!parsed.logoUrl || parsed.logoUrl === LEGACY_LOGO_URL) {
        parsed.logoUrl = OFFICIAL_LOGO_URL;
        saveSettings(db, parsed);
      }
    } catch {
      // Ignore corrupt JSON
    }
  }

  // 2. Upgrade existing card snapshots that still hold the legacy logo URL
  const cardRows = db.prepare('SELECT id, snapshot_json FROM member_cards').all() as Array<{
    id: string;
    snapshot_json: string;
  }>;
  const updCard = db.prepare('UPDATE member_cards SET snapshot_json = ? WHERE id = ?');
  for (const row of cardRows) {
    if (row.snapshot_json.includes(LEGACY_LOGO_URL)) {
      updCard.run(row.snapshot_json.split(LEGACY_LOGO_URL).join(OFFICIAL_LOGO_URL), row.id);
    }
  }

  // 3. Upgrade built-in starter templates if they predate the smart-chip executive redesign
  const starterIds = new Set([
    'tpl-emerald-premium',
    'tpl-forest-gold',
    'tpl-islamic-classic',
    'tpl-minimalist-ivory',
    'tpl-modern-education',
  ]);
  const existingTemplates = listTemplatesFromDb(db);
  const starters = createStarterTemplates();
  for (const existing of existingTemplates) {
    if (!starterIds.has(existing.id)) continue;
    const hasChip = existing.elements.some((el) => el.type === 'chip');
    if (!hasChip) {
      const updated = starters.find((s) => s.id === existing.id);
      if (updated) {
        saveTemplateToDb(db, { ...updated, isDefault: existing.isDefault });
      }
    }
  }
}

function seedInitialData(db: SqliteDatabase): void {
  // 0. Seed default Super Admin if none exists yet (ensures instant access on Vercel / fresh installs)
  const superAdminCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number }
  ).cnt;
  if (superAdminCount === 0) {
    const initialAdminPass = process.env.ADMIN_PASSCODE?.trim() || DEFAULT_SUPERADMIN_PASSWORD_FALLBACK;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, last_login_at, created_at)
       VALUES (?, ?, ?, 'Super Admin Al Bayan', 'super_admin', NULL, 1, NULL, ?)`
    ).run('usr-superadmin-default', DEFAULT_SUPERADMIN_USERNAME, hashPassword(initialAdminPass), now);
  }

  // 1. Settings
  const instRow = db.prepare('SELECT key FROM settings WHERE key = ?').get('institution');
  if (!instRow) {
    saveSettings(db, DEFAULT_SETTINGS);
  }
  getOrSeedMfaRecord(db);

  // 2. Card Templates
  const tplCount = (db.prepare('SELECT COUNT(*) as cnt FROM card_templates').get() as { cnt: number }).cnt;
  if (tplCount === 0) {
    for (const tpl of createStarterTemplates()) {
      saveTemplateToDb(db, tpl);
    }
  } else {
    upgradeLegacyLogosAndStarterTemplates(db);
  }

  // 3. Initial Demonstration Members & Cards
  const memberCount = (db.prepare('SELECT COUNT(*) as cnt FROM members').get() as { cnt: number }).cnt;
  if (memberCount === 0) {
    const settings = getSettings(db);
    const now = new Date().toISOString();

    const demoMembers: Array<Omit<Member, 'createdAt' | 'updatedAt'>> = [
      {
        id: 'mem-str-001',
        memberCode: 'ALB-STR-2026-001',
        fullName: 'Muhammad Fatih Al-Hafidz',
        photoUrl: '/src/assets/images/santri_avatar_1_1796005076915.jpg',
        category: 'Santri',
        gender: 'Laki-laki',
        birthPlace: 'Jakarta',
        birthDate: '2015-04-12',
        address: 'Jl. Kemang Selatan VIII No. 21, Jakarta Selatan',
        whatsapp: '081234560101',
        email: 'fatih.wali@example.id',
        className: 'Tahfidz Juz 30 (Reguler)',
        entryYear: '2025',
        guardianName: 'Bapak Hendra Wijaya',
        guardianWhatsapp: '081234560101',
        studentStatus: 'Aktif',
        position: '',
        teachingField: '',
        teacherStatus: '',
        division: '',
        servicePeriod: '',
        joinDate: '2025-07-14',
        adminNotes: 'Hafalan lancar Juz 30, persiapan munaqasyah.',
        status: 'Aktif',
      },
      {
        id: 'mem-str-002',
        memberCode: 'ALB-STR-2026-002',
        fullName: 'Aisyah Humaira Zahra',
        photoUrl: '/src/assets/images/santri_avatar_2_1796005076672.jpg',
        category: 'Santri',
        gender: 'Perempuan',
        birthPlace: 'Depok',
        birthDate: '2016-01-23',
        address: 'Jl. Cinere Raya Blok C4, Depok',
        whatsapp: '081377880202',
        email: 'aisyah.wali@example.id',
        className: 'Tahfidz Juz 29 (Unggulan)',
        entryYear: '2025',
        guardianName: 'Ibu Nurul Hidayah',
        guardianWhatsapp: '081377880202',
        studentStatus: 'Aktif',
        position: '',
        teachingField: '',
        teacherStatus: '',
        division: '',
        servicePeriod: '',
        joinDate: '2025-08-03',
        adminNotes: 'Santri teladan semester ganjil.',
        status: 'Aktif',
      },
      {
        id: 'mem-str-003',
        memberCode: 'ALB-STR-2026-003',
        fullName: 'Zaid Abdurrahman Hakim',
        photoUrl: '',
        category: 'Santri',
        gender: 'Laki-laki',
        birthPlace: 'Tangerang Selatan',
        birthDate: '2014-09-18',
        address: 'Komplek Griya Bintaro Indah No. 8',
        whatsapp: '085699110303',
        email: '',
        className: 'Tahsin & Tilawah B',
        entryYear: '2026',
        guardianName: 'Bapak Arif Rahman',
        guardianWhatsapp: '085699110303',
        studentStatus: 'Aktif',
        position: '',
        teachingField: '',
        teacherStatus: '',
        division: '',
        servicePeriod: '',
        joinDate: '2026-01-12',
        adminNotes: 'Pendaftar gelombang 1 tahun 2026.',
        status: 'Aktif',
      },
      {
        id: 'mem-str-004',
        memberCode: 'ALB-STR-2026-004',
        fullName: 'Khadijah Salsabila Putri',
        photoUrl: '',
        category: 'Santri',
        gender: 'Perempuan',
        birthPlace: 'Jakarta',
        birthDate: '2015-11-05',
        address: 'Jl. Ampera Raya No. 45, Jakarta Selatan',
        whatsapp: '081944550404',
        email: '',
        className: 'Tahfidz Juz 30 (Reguler)',
        entryYear: '2026',
        guardianName: 'Ibu Rina Kusuma',
        guardianWhatsapp: '081944550404',
        studentStatus: 'Aktif',
        position: '',
        teachingField: '',
        teacherStatus: '',
        division: '',
        servicePeriod: '',
        joinDate: '2026-02-05',
        adminNotes: 'Menunggu penerbitan kartu cetak perdana.',
        status: 'Aktif',
      },
      {
        id: 'mem-pgr-001',
        memberCode: 'ALB-PGR-2026-001',
        fullName: 'Ust. Salman Al-Farisi, S.Pd.I',
        photoUrl: '/src/assets/images/pengajar_avatar_1_1796005078635.jpg',
        category: 'Pengajar',
        gender: 'Laki-laki',
        birthPlace: 'Bogor',
        birthDate: '1991-06-15',
        address: 'Jl. Ragunan Raya No. 19, Pasar Minggu',
        whatsapp: '081211220505',
        email: 'salman.alfarisi@tpqalbayan.sch.id',
        className: '',
        entryYear: '2023',
        guardianName: '',
        guardianWhatsapp: '',
        studentStatus: '',
        position: 'Koordinator Tahfidz',
        teachingField: 'Tahfidz Al-Quran & Tajwid',
        teacherStatus: 'Tetap',
        division: '',
        servicePeriod: '',
        joinDate: '2025-09-01',
        adminNotes: 'Pembimbing halaqah Juz 29 dan Juz 30.',
        status: 'Aktif',
      },
      {
        id: 'mem-pgr-002',
        memberCode: 'ALB-PGR-2026-002',
        fullName: 'Ustdz. Maryam Az-Zahra, S.Ag',
        photoUrl: '',
        category: 'Pengajar',
        gender: 'Perempuan',
        birthPlace: 'Bandung',
        birthDate: '1994-03-08',
        address: 'Jl. Pejaten Barat II No. 12, Jakarta Selatan',
        whatsapp: '081355660606',
        email: 'maryam.azzahra@tpqalbayan.sch.id',
        className: '',
        entryYear: '2024',
        guardianName: '',
        guardianWhatsapp: '',
        studentStatus: '',
        position: 'Pengajar Senior',
        teachingField: 'Tahsin Metode Ummi & Adab',
        teacherStatus: 'Tetap',
        division: '',
        servicePeriod: '',
        joinDate: '2025-10-15',
        adminNotes: 'Pengampu kelas tahsin anak.',
        status: 'Aktif',
      },
      {
        id: 'mem-prs-001',
        memberCode: 'ALB-PRS-2026-001',
        fullName: 'Ustdz. Fathimah Az-Zahra, M.Pd',
        photoUrl: '/src/assets/images/pengurus_avatar_1_1796005079594.jpg',
        category: 'Pengurus',
        gender: 'Perempuan',
        birthPlace: 'Jakarta',
        birthDate: '1993-10-20',
        address: 'Jl. Cilandak Tengah III No. 7, Jakarta Selatan',
        whatsapp: '081288990707',
        email: 'fathimah@tpqalbayan.sch.id',
        className: '',
        entryYear: '2024',
        guardianName: '',
        guardianWhatsapp: '',
        studentStatus: '',
        position: 'Sekretaris Lembaga',
        teachingField: '',
        teacherStatus: '',
        division: 'Kesekretariatan & Akademik',
        servicePeriod: '2024–2027',
        joinDate: '2025-11-20',
        adminNotes: 'Penanggung jawab administrasi santri & kartu digital.',
        status: 'Aktif',
      },
      {
        id: 'mem-str-005',
        memberCode: 'ALB-STR-2025-019',
        fullName: 'Ibrahim Naufal Pratama',
        photoUrl: '',
        category: 'Santri',
        gender: 'Laki-laki',
        birthPlace: 'Jakarta',
        birthDate: '2012-08-14',
        address: 'Jl. Fatmawati No. 88, Jakarta Selatan',
        whatsapp: '081522330808',
        email: '',
        className: 'Alumni Khatam Juz 30',
        entryYear: '2022',
        guardianName: 'Bapak Dwi Pratama',
        guardianWhatsapp: '081522330808',
        studentStatus: 'Lulus',
        position: '',
        teachingField: '',
        teacherStatus: '',
        division: '',
        servicePeriod: '',
        joinDate: '2025-07-01',
        adminNotes: 'Lulus wisuda tahfidz angkatan IV.',
        status: 'Lulus',
      },
    ];

    const insMember = db.prepare(`
      INSERT INTO members (
        id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
        address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
        student_status, position, teaching_field, teacher_status, division, service_period,
        join_date, admin_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insCard = db.prepare(`
      INSERT INTO member_cards (
        id, member_id, template_id, verification_token, status, version,
        issued_at, expires_at, snapshot_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insVer = db.prepare(`
      INSERT INTO card_versions (
        id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedCardsSpec: Array<{
      memberId: string;
      templateId: string;
      status: MemberCard['status'];
      issuedAt: string | null;
      expiresAt: string | null;
    }> = [
      {
        memberId: 'mem-str-001',
        templateId: 'tpl-emerald-premium',
        status: 'Aktif',
        issuedAt: '2026-01-15T08:00:00.000Z',
        expiresAt: '2029-01-15T08:00:00.000Z',
      },
      {
        memberId: 'mem-str-002',
        templateId: 'tpl-islamic-classic',
        status: 'Aktif',
        issuedAt: '2026-01-18T09:30:00.000Z',
        expiresAt: '2029-01-18T09:30:00.000Z',
      },
      {
        memberId: 'mem-pgr-001',
        templateId: 'tpl-forest-gold',
        status: 'Aktif',
        issuedAt: '2026-01-10T07:45:00.000Z',
        expiresAt: '2029-01-10T07:45:00.000Z',
      },
      {
        memberId: 'mem-prs-001',
        templateId: 'tpl-modern-education',
        status: 'Aktif',
        issuedAt: '2026-01-12T10:15:00.000Z',
        expiresAt: '2029-01-12T10:15:00.000Z',
      },
      {
        memberId: 'mem-str-003',
        templateId: 'tpl-minimalist-ivory',
        status: 'Menunggu Verifikasi',
        issuedAt: null,
        expiresAt: '2029-02-01T00:00:00.000Z',
      },
      {
        memberId: 'mem-str-005',
        templateId: 'tpl-emerald-premium',
        status: 'Nonaktif',
        issuedAt: '2025-07-02T08:00:00.000Z',
        expiresAt: '2026-07-02T08:00:00.000Z',
      },
    ];

    const tx = db.transaction(() => {
      for (const m of demoMembers) {
        insMember.run(
          m.id,
          m.memberCode,
          m.fullName,
          m.photoUrl,
          m.category,
          m.gender,
          m.birthPlace,
          m.birthDate,
          m.address,
          m.whatsapp,
          m.email,
          m.className,
          m.entryYear,
          m.guardianName,
          m.guardianWhatsapp,
          m.studentStatus,
          m.position,
          m.teachingField,
          m.teacherStatus,
          m.division,
          m.servicePeriod,
          m.joinDate,
          m.adminNotes,
          m.status,
          now,
          now
        );
      }

      for (const spec of seedCardsSpec) {
        const memberObj = demoMembers.find((m) => m.id === spec.memberId);
        if (!memberObj) continue;
        const fullMember: Member = { ...memberObj, createdAt: now, updatedAt: now };
        const snap = buildCardSnapshot(fullMember, settings);
        const cardId = generateId('crd');
        const token = generateVerificationToken();
        insCard.run(
          cardId,
          spec.memberId,
          spec.templateId,
          token,
          spec.status,
          1,
          spec.issuedAt,
          spec.expiresAt,
          JSON.stringify(snap),
          now,
          now
        );
        insVer.run(
          generateId('ver'),
          cardId,
          1,
          spec.templateId,
          spec.status,
          JSON.stringify(snap),
          'Penerbitan kartu identitas perdana',
          'Sistem Al Bayan',
          now
        );
      }
    });
    tx();
  }

  // 4. Announcements
  const annCount = (db.prepare('SELECT COUNT(*) as cnt FROM announcements').get() as { cnt: number }).cnt;
  if (annCount === 0) {
    const now = new Date().toISOString();
    const insAnn = db.prepare(`
      INSERT INTO announcements (id, title, content, target_category, is_pinned, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insAnn.run(
      'ann-001',
      'Penerbitan Kartu Identitas Digital Semester Genap',
      'Seluruh santri, pengajar, dan pengurus TPQ Tahfidz Al Bayan kini dapat mengunduh kartu identitas digital melalui Portal Anggota dan memverifikasi keabsahan kartu lewat QR Code.',
      'Semua',
      1,
      'Sekretariat Al Bayan',
      now
    );
    insAnn.run(
      'ann-002',
      'Jadwal Munaqasyah Tahfidz Juz 30 & 29',
      'Ujian munaqasyah akan dilaksanakan pada hari Ahad pekan kedua bulan ini. Santri peserta wajib membawa kartu identitas resmi saat registrasi ulang.',
      'Santri',
      0,
      'Koordinator Tahfidz',
      now
    );
    insAnn.run(
      'ann-003',
      'Rapat Evaluasi Pengajar & Kurikulum Tahsin',
      'Dimohon kehadiran seluruh asatidz pada hari Sabtu pukul 09.00 WIB di Ruang Utama TPQ Al Bayan untuk penyelarasan target hafalan triwulan.',
      'Pengajar',
      0,
      'Pimpinan Lembaga',
      now
    );
  }

  // 5. Initial Activity Log
  const logCount = (db.prepare('SELECT COUNT(*) as cnt FROM activity_log').get() as { cnt: number }).cnt;
  if (logCount === 0) {
    logActivity(
      db,
      'Sistem Al Bayan',
      'system',
      'MIGRATION_CHECK',
      'database',
      'albayan.db',
      'Inisialisasi database dan 5 template kartu identitas standar CR80 selesai dengan aman.'
    );
  }
}
