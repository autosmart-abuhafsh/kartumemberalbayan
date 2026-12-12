import type {
  CardOrientation,
  CardStatus,
  DashboardMetrics,
  DynamicFieldKey,
  InstitutionSettings,
  Member,
  MemberCard,
  UserRole,
  VerificationStatusCode,
} from '../types';

export const CR80_WIDTH_MM = 85.6;
export const CR80_HEIGHT_MM = 53.98;
export const OFFICIAL_LOGO_URL = '/assets/aistudio/LOGO_TPQ_AL_BAYAN_1024X1024_36f0cad9.jpg';

export const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB

/**
 * Generates an automatic unique member code from a configurable format pattern.
 * Supported tokens: {PREFIX}, {CAT}, {YEAR}, {SEQ}
 * Example format: "ALB-{CAT}-{YEAR}-{SEQ}" -> "ALB-STR-2026-001"
 */
export function generateMemberCode(
  format: string,
  category: string,
  year: number,
  existingCodes: string[]
): string {
  const cleanFormat = (format || 'ALB-{CAT}-{YEAR}-{SEQ}').trim();
  const catCode = categoryToShortCode(category);
  const yearStr = String(year || new Date().getFullYear());
  const existingSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));

  let seq = 1;
  while (seq < 100000) {
    const seqStr = String(seq).padStart(3, '0');
    let candidate = cleanFormat
      .replace(/\{CAT\}/gi, catCode)
      .replace(/\{YEAR\}/gi, yearStr)
      .replace(/\{SEQ\}/gi, seqStr);
    if (!cleanFormat.toUpperCase().includes('{SEQ}')) {
      candidate = `${candidate}-${seqStr}`;
    }
    if (!existingSet.has(candidate.toUpperCase())) {
      return candidate;
    }
    seq += 1;
  }
  return `ALB-${catCode}-${yearStr}-${Date.now().toString().slice(-4)}`;
}

export function categoryToShortCode(category: string): string {
  const normalized = (category || 'ANG').trim().toLowerCase();
  if (normalized === 'santri') return 'STR';
  if (normalized === 'pengajar') return 'PGR';
  if (normalized === 'pengurus') return 'PRS';
  return normalized.replace(/[^a-z0-9]/g, '').slice(0, 3).toUpperCase() || 'ANG';
}

export function normalizeWhatsapp(raw: string): string {
  const digits = (raw || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+62')) return `0${digits.slice(3)}`;
  if (digits.startsWith('62') && digits.length >= 10) return `0${digits.slice(2)}`;
  return digits;
}

export interface MemberValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateMemberInput(input: Partial<Member>): MemberValidationResult {
  const errors: Record<string, string> = {};
  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = 'Nama lengkap minimal 2 karakter.';
  }
  if (!input.category || !input.category.trim()) {
    errors.category = 'Kategori anggota wajib dipilih.';
  }
  if (input.email && input.email.trim() !== '') {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim());
    if (!emailOk) {
      errors.email = 'Format email tidak valid.';
    }
  }
  if (input.whatsapp && input.whatsapp.trim() !== '') {
    const cleaned = input.whatsapp.replace(/[^\d+]/g, '');
    if (cleaned.length < 8 || cleaned.length > 16) {
      errors.whatsapp = 'Nomor WhatsApp harus antara 8 hingga 16 digit.';
    }
  }
  if (input.category === 'Santri' && !input.className?.trim()) {
    errors.className = 'Kelas santri wajib diisi.';
  }
  if (input.category === 'Pengajar' && !input.position?.trim()) {
    errors.position = 'Jabatan pengajar wajib diisi.';
  }
  if (input.category === 'Pengurus' && !input.position?.trim()) {
    errors.position = 'Jabatan pengurus wajib diisi.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface ImportRowValidation {
  rowIndex: number;
  data: Partial<Member>;
  valid: boolean;
  isDuplicate: boolean;
  errors: string[];
}

export function validateImportRows(
  rows: Array<Record<string, unknown>>,
  existingMembers: Array<{ memberCode: string; fullName: string; whatsapp: string }>,
  allowedCategories: string[]
): ImportRowValidation[] {
  const existingCodes = new Set(existingMembers.map((m) => m.memberCode.trim().toLowerCase()));
  const existingNamePhone = new Set(
    existingMembers.map((m) => `${m.fullName.trim().toLowerCase()}|${normalizeWhatsapp(m.whatsapp)}`)
  );
  const seenInBatch = new Set<string>();
  const validCategories = new Set(allowedCategories.map((c) => c.toLowerCase()));

  return rows.map((raw, idx) => {
    const pick = (...keys: string[]): string => {
      for (const k of keys) {
        const foundKey = Object.keys(raw).find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
        if (foundKey !== undefined && raw[foundKey] !== null && raw[foundKey] !== undefined) {
          return String(raw[foundKey]).trim();
        }
      }
      return '';
    };

    const fullName = pick('nama lengkap', 'nama', 'full_name', 'fullName');
    const rawCategory = pick('kategori', 'category') || 'Santri';
    const matchedCat =
      allowedCategories.find((c) => c.toLowerCase() === rawCategory.toLowerCase()) || rawCategory;
    const whatsapp = normalizeWhatsapp(pick('nomor whatsapp', 'whatsapp', 'no wa', 'hp', 'telepon'));
    const memberCode = pick('nomor id', 'id anggota', 'member_code', 'memberCode');
    const genderRaw = pick('jenis kelamin', 'gender').toLowerCase();
    const gender: 'Laki-laki' | 'Perempuan' =
      genderRaw.startsWith('p') || genderRaw.includes('wanita') || genderRaw.includes('akhwat')
        ? 'Perempuan'
        : 'Laki-laki';
    const classOrRole = pick('kelas/jabatan', 'kelas', 'jabatan', 'className', 'position');

    const data: Partial<Member> = {
      memberCode: memberCode || undefined,
      fullName,
      category: matchedCat,
      gender,
      birthPlace: pick('tempat lahir', 'birthPlace'),
      birthDate: pick('tanggal lahir', 'birthDate'),
      address: pick('alamat', 'address'),
      whatsapp,
      email: pick('email'),
      className: matchedCat === 'Santri' ? classOrRole || 'Tahfidz Pemula' : '',
      entryYear: pick('tahun masuk', 'entryYear') || String(new Date().getFullYear()),
      guardianName: pick('nama wali', 'guardianName'),
      guardianWhatsapp: normalizeWhatsapp(pick('whatsapp wali', 'no wa wali', 'guardianWhatsapp')),
      studentStatus: matchedCat === 'Santri' ? 'Aktif' : '',
      position: matchedCat !== 'Santri' ? classOrRole || matchedCat : '',
      teachingField: pick('bidang pengajaran', 'teachingField'),
      teacherStatus: matchedCat === 'Pengajar' ? 'Aktif' : '',
      division: pick('divisi', 'division'),
      servicePeriod: pick('masa tugas', 'servicePeriod'),
      joinDate: pick('tanggal bergabung', 'joinDate') || new Date().toISOString().slice(0, 10),
      status: 'Aktif',
    };

    const rowErrors: string[] = [];
    if (!fullName || fullName.length < 2) {
      rowErrors.push('Nama lengkap kosong atau terlalu pendek.');
    }
    if (!validCategories.has(matchedCat.toLowerCase())) {
      rowErrors.push(`Kategori "${rawCategory}" belum terdaftar.`);
    }
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      rowErrors.push('Format email tidak valid.');
    }

    const dedupeKey = `${fullName.toLowerCase()}|${whatsapp}`;
    const isCodeDuplicate = Boolean(memberCode && existingCodes.has(memberCode.toLowerCase()));
    const isPersonDuplicate = Boolean(
      fullName && whatsapp && (existingNamePhone.has(dedupeKey) || seenInBatch.has(dedupeKey))
    );
    const isDuplicate = isCodeDuplicate || isPersonDuplicate;
    if (isCodeDuplicate) {
      rowErrors.push(`Nomor ID "${memberCode}" sudah terdaftar.`);
    } else if (isPersonDuplicate) {
      rowErrors.push('Duplikasi nama dan nomor WhatsApp terdeteksi.');
    }
    if (fullName && whatsapp) {
      seenInBatch.add(dedupeKey);
    }

    return {
      rowIndex: idx + 2, // 1-indexed spreadsheet row excluding header
      data,
      valid: rowErrors.length === 0,
      isDuplicate,
      errors: rowErrors,
    };
  });
}

export function getMemberClassOrRole(member: Pick<Member, 'category' | 'className' | 'position' | 'division'>): string {
  if (member.category === 'Santri') {
    return member.className || 'Santri Tahfidz';
  }
  if (member.category === 'Pengurus') {
    if (member.position && member.division) return `${member.position} · ${member.division}`;
    return member.position || member.division || 'Pengurus Lembaga';
  }
  return member.position || 'Pengajar Tahfidz';
}

export function mapCardStatusToVerificationCode(
  cardStatus: CardStatus,
  memberStatus: string,
  expiresAt: string | null,
  nowIso?: string
): VerificationStatusCode {
  if (cardStatus === 'Dicabut') return 'REVOKED';
  if (cardStatus === 'Kadaluarsa') return 'EXPIRED';
  if (cardStatus === 'Nonaktif') return 'INACTIVE';
  if (cardStatus === 'Draft' || cardStatus === 'Menunggu Verifikasi') return 'PENDING';
  if (memberStatus !== 'Aktif') return 'INACTIVE';
  if (expiresAt) {
    const now = nowIso ? new Date(nowIso).getTime() : Date.now();
    const exp = new Date(expiresAt).getTime();
    if (!Number.isNaN(exp) && exp < now) {
      return 'EXPIRED';
    }
  }
  return 'ACTIVE';
}

export function computeCardDimensionsPx(
  orientation: CardOrientation,
  widthMm = CR80_WIDTH_MM,
  heightMm = CR80_HEIGHT_MM,
  dpi = 300
): { widthPx: number; heightPx: number; widthMm: number; heightMm: number } {
  let finalW = widthMm || CR80_WIDTH_MM;
  let finalH = heightMm || CR80_HEIGHT_MM;
  if (orientation === 'landscape') {
    finalW = CR80_WIDTH_MM;
    finalH = CR80_HEIGHT_MM;
  } else if (orientation === 'portrait') {
    finalW = CR80_HEIGHT_MM;
    finalH = CR80_WIDTH_MM;
  } else {
    finalW = Math.max(40, Math.min(200, finalW));
    finalH = Math.max(40, Math.min(200, finalH));
  }
  const mmPerInch = 25.4;
  return {
    widthMm: finalW,
    heightMm: finalH,
    widthPx: Math.round((finalW / mmPerInch) * dpi),
    heightPx: Math.round((finalH / mmPerInch) * dpi),
  };
}

export function resolveDynamicFieldValue(
  fieldKey: DynamicFieldKey,
  member: Member | null,
  card: MemberCard | null,
  settings: InstitutionSettings
): string {
  const snap = card?.snapshot;
  switch (fieldKey) {
    case 'institution_name':
      return snap?.institutionName || settings.name || 'TPQ Tahfidz Al Bayan';
    case 'card_title':
      return 'KARTU IDENTITAS ANGGOTA';
    case 'member_name':
      return snap?.fullName || member?.fullName || 'Muhammad Fatih Al-Hafidz';
    case 'member_code':
      return snap?.memberCode || member?.memberCode || 'ALB-STR-2026-001';
    case 'category':
      return (snap?.category || member?.category || 'Santri').toUpperCase();
    case 'class_or_role':
      return snap?.classOrRole || (member ? getMemberClassOrRole(member) : 'Tahfidz Juz 30');
    case 'entry_year':
      return `Angkatan ${snap?.entryYear || member?.entryYear || '2026'}`;
    case 'valid_until': {
      const exp = card?.expiresAt;
      if (exp) {
        return `Berlaku s/d ${formatIndonesianDate(exp)}`;
      }
      const nextYear = new Date().getFullYear() + (settings.cardValidityYears || 3);
      return `Berlaku s/d 31 Des ${nextYear}`;
    }
    case 'card_status':
      return (card?.status || 'Aktif').toUpperCase();
    case 'institution_address':
      return snap?.institutionAddress || settings.address;
    case 'institution_contact':
      return `WhatsApp: ${snap?.institutionWhatsapp || settings.whatsapp}`;
    case 'institution_website':
      return snap?.institutionWebsite || settings.website;
    case 'leader_name':
      return snap?.leaderName || settings.leaderName;
    case 'leader_title':
      return snap?.leaderTitle || settings.leaderTitle;
    case 'usage_info':
      return settings.usageInfo;
    case 'return_info':
      return settings.returnInfo;
    default:
      return '';
  }
}

export function formatIndonesianDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export type PermissionAction =
  | 'view_dashboard'
  | 'view_members'
  | 'create_member'
  | 'edit_member'
  | 'delete_member'
  | 'manage_cards'
  | 'issue_cards'
  | 'revoke_cards'
  | 'design_cards'
  | 'manage_templates'
  | 'view_reports'
  | 'manage_announcements'
  | 'manage_settings'
  | 'manage_accounts'
  | 'member_portal';

const ROLE_PERMISSIONS: Record<UserRole, Set<PermissionAction>> = {
  super_admin: new Set<PermissionAction>([
    'view_dashboard',
    'view_members',
    'create_member',
    'edit_member',
    'delete_member',
    'manage_cards',
    'issue_cards',
    'revoke_cards',
    'design_cards',
    'manage_templates',
    'view_reports',
    'manage_announcements',
    'manage_settings',
    'manage_accounts',
  ]),
  admin: new Set<PermissionAction>([
    'view_dashboard',
    'view_members',
    'create_member',
    'edit_member',
    'delete_member',
    'manage_cards',
    'issue_cards',
    'revoke_cards',
    'view_reports',
    'manage_announcements',
  ]),
  operator: new Set<PermissionAction>([
    'view_dashboard',
    'view_members',
    'create_member',
    'edit_member',
    'manage_cards',
  ]),
  member: new Set<PermissionAction>(['member_portal']),
};

export function canPerformAction(role: UserRole | null | undefined, action: PermissionAction): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (trimmed === '') return true;
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/uploads/')
  ) {
    return !trimmed.includes('..');
  }
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) return false;
  const [, mime, base64] = match;
  if (!ALLOWED_IMAGE_MIMES.has(mime)) return false;
  const estimatedBytes = Math.ceil((base64.length * 3) / 4);
  return estimatedBytes <= MAX_IMAGE_BYTES;
}

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

export function validateAppsScriptUrl(rawUrl: string): { valid: boolean; normalizedUrl?: string; error?: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, normalizedUrl: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format URL Apps Script tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'URL Apps Script wajib menggunakan protokol HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL Apps Script tidak boleh mengandung kredensial.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_APPS_SCRIPT_HOSTS.has(host)) {
    return {
      valid: false,
      error: 'Host harus berasal dari script.google.com atau script.googleusercontent.com.',
    };
  }
  if (!parsed.pathname.includes('/macros/')) {
    return {
      valid: false,
      error: 'Gunakan URL Web App Deployment Google Apps Script (/macros/s/.../exec).',
    };
  }
  return { valid: true, normalizedUrl: parsed.toString() };
}

export function validateSixDigitPin(pin: string): boolean {
  return /^\d{6}$/.test((pin || '').trim());
}

export function computeDashboardMetrics(members: Member[], cards: MemberCard[]): DashboardMetrics {
  const totalMembers = members.length;
  const totalSantri = members.filter((m) => m.category === 'Santri').length;
  const totalPengajar = members.filter((m) => m.category === 'Pengajar').length;
  const totalPengurus = members.filter((m) => m.category === 'Pengurus').length;

  const memberIdsWithCard = new Set(cards.map((c) => c.memberId));
  const activeCards = cards.filter((c) => c.status === 'Aktif').length;
  const pendingCards = cards.filter((c) => c.status === 'Menunggu Verifikasi' || c.status === 'Draft').length;
  const inactiveCards = cards.filter(
    (c) => c.status === 'Nonaktif' || c.status === 'Kadaluarsa' || c.status === 'Dicabut'
  ).length;
  const unissuedMembers = members.filter((m) => !memberIdsWithCard.has(m.id)).length;

  const categoryCounts = new Map<string, number>();
  for (const m of members) {
    categoryCounts.set(m.category, (categoryCounts.get(m.category) || 0) + 1);
  }
  const categoryBreakdown = Array.from(categoryCounts.entries()).map(([category, count]) => ({
    category,
    count,
    percentage: totalMembers > 0 ? Math.round((count / totalMembers) * 100) : 0,
  }));

  const monthCounts = new Map<string, number>();
  const sortedByJoin = [...members].sort((a, b) => (a.joinDate || '').localeCompare(b.joinDate || ''));
  for (const m of sortedByJoin) {
    const key = (m.joinDate || m.createdAt || '2026-01').slice(0, 7);
    monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
  }
  const sortedMonths = Array.from(monthCounts.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-6);
  let running = 0;
  const monthlyGrowth = sortedMonths.map(([month, count]) => {
    running += count;
    return { month, count, cumulative: running };
  });

  const allCardStatuses: CardStatus[] = [
    'Aktif',
    'Menunggu Verifikasi',
    'Draft',
    'Nonaktif',
    'Kadaluarsa',
    'Dicabut',
  ];
  const cardStatusBreakdown = allCardStatuses.map((status) => ({
    status,
    count: cards.filter((c) => c.status === status).length,
  }));

  return {
    totalMembers,
    totalSantri,
    totalPengajar,
    totalPengurus,
    activeCards,
    unissuedMembers,
    pendingCards,
    inactiveCards,
    categoryBreakdown,
    monthlyGrowth,
    cardStatusBreakdown,
  };
}
