import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPerformAction,
  computeCardDimensionsPx,
  computeDashboardMetrics,
  generateMemberCode,
  isSafeImageUrl,
  mapCardStatusToVerificationCode,
  normalizeWhatsapp,
  OFFICIAL_LOGO_URL,
  validateAppsScriptUrl,
  validateImportRows,
  validateMemberInput,
  validateSixDigitPin,
} from './domain';
import type { Member, MemberCard } from '../types';

test('generateMemberCode produces sequential unique codes respecting category and year', () => {
  const existing = ['ALB-STR-2026-001', 'ALB-STR-2026-002'];
  const next = generateMemberCode('ALB-{CAT}-{YEAR}-{SEQ}', 'Santri', 2026, existing);
  assert.equal(next, 'ALB-STR-2026-003');

  const teacher = generateMemberCode('ALB-{CAT}-{YEAR}-{SEQ}', 'Pengajar', 2026, existing);
  assert.equal(teacher, 'ALB-PGR-2026-001');
});

test('normalizeWhatsapp standardizes +62 and 62 prefixes to local 0 format', () => {
  assert.equal(normalizeWhatsapp('+62 812-3456-7890'), '081234567890');
  assert.equal(normalizeWhatsapp('628571234567'), '08571234567');
  assert.equal(normalizeWhatsapp('0813-9999-0000'), '081399990000');
});

test('validateMemberInput enforces category-specific required fields', () => {
  const badSantri = validateMemberInput({ fullName: 'Ahmad', category: 'Santri', className: '' });
  assert.equal(badSantri.valid, false);
  assert.ok(badSantri.errors.className);

  const okSantri = validateMemberInput({
    fullName: 'Ahmad Fauzan',
    category: 'Santri',
    className: 'Tahfidz Juz 30',
    whatsapp: '081234567890',
    email: 'ahmad@example.com',
  });
  assert.equal(okSantri.valid, true);
});

test('validateImportRows catches missing names, unknown categories, and duplicate records', () => {
  const existing = [{ memberCode: 'ALB-STR-2026-001', fullName: 'Zaid Bin Tsabit', whatsapp: '081234567890' }];
  const rows = [
    { 'Nama Lengkap': 'Zaid Bin Tsabit', Kategori: 'Santri', 'Nomor WhatsApp': '+6281234567890', Kelas: 'Juz 30' },
    { 'Nama Lengkap': '', Kategori: 'Santri', 'Nomor WhatsApp': '08111111111' },
    { 'Nama Lengkap': 'Aisyah Putri', Kategori: 'Alumni', 'Nomor WhatsApp': '08222222222' },
    { 'Nama Lengkap': 'Bilal Rabah', Kategori: 'Santri', 'Nomor WhatsApp': '08333333333', Kelas: 'Juz 29' },
  ];

  const results = validateImportRows(rows, existing, ['Santri', 'Pengajar', 'Pengurus']);
  assert.equal(results[0].isDuplicate, true);
  assert.equal(results[0].valid, false);
  assert.equal(results[1].valid, false);
  assert.equal(results[2].valid, false);
  assert.equal(results[3].valid, true);
  assert.equal(results[3].data.className, 'Juz 29');
});

test('mapCardStatusToVerificationCode accurately resolves ACTIVE, EXPIRED, REVOKED, INACTIVE, PENDING', () => {
  assert.equal(mapCardStatusToVerificationCode('Aktif', 'Aktif', '2029-12-31', '2026-06-01'), 'ACTIVE');
  assert.equal(mapCardStatusToVerificationCode('Aktif', 'Aktif', '2025-12-31', '2026-06-01'), 'EXPIRED');
  assert.equal(mapCardStatusToVerificationCode('Aktif', 'Nonaktif', '2029-12-31', '2026-06-01'), 'INACTIVE');
  assert.equal(mapCardStatusToVerificationCode('Dicabut', 'Aktif', '2029-12-31', '2026-06-01'), 'REVOKED');
  assert.equal(mapCardStatusToVerificationCode('Menunggu Verifikasi', 'Aktif', null, '2026-06-01'), 'PENDING');
});

test('computeCardDimensionsPx calculates exact 300 DPI CR80 pixel sizes', () => {
  const landscape = computeCardDimensionsPx('landscape', 85.6, 53.98, 300);
  assert.equal(landscape.widthPx, 1011);
  assert.equal(landscape.heightPx, 638);

  const portrait = computeCardDimensionsPx('portrait', 85.6, 53.98, 300);
  assert.equal(portrait.widthPx, 638);
  assert.equal(portrait.heightPx, 1011);
});

test('canPerformAction enforces RBAC boundaries across all 4 roles', () => {
  assert.equal(canPerformAction('super_admin', 'manage_accounts'), true);
  assert.equal(canPerformAction('super_admin', 'design_cards'), true);
  assert.equal(canPerformAction('admin', 'manage_accounts'), false);
  assert.equal(canPerformAction('admin', 'issue_cards'), true);
  assert.equal(canPerformAction('operator', 'manage_settings'), false);
  assert.equal(canPerformAction('operator', 'create_member'), true);
  assert.equal(canPerformAction('member', 'view_dashboard'), false);
  assert.equal(canPerformAction('member', 'member_portal'), true);
});

test('isSafeImageUrl allows official logo asset and blocks javascript, SVG data URIs, and traversal paths', () => {
  assert.equal(isSafeImageUrl(OFFICIAL_LOGO_URL), true);
  assert.equal(isSafeImageUrl('/src/assets/images/albayan_logo.jpg'), true);
  assert.equal(isSafeImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('/assets/../../etc/passwd'), false);
});

test('validateAppsScriptUrl allows Google Apps Script Web App URLs and blocks SSRF targets', () => {
  assert.equal(validateAppsScriptUrl('').valid, true);
  assert.equal(
    validateAppsScriptUrl('https://script.google.com/macros/s/AKfycbx12345/exec').valid,
    true
  );
  assert.equal(
    validateAppsScriptUrl('http://script.google.com/macros/s/AKfycbx12345/exec').valid,
    false
  );
  assert.equal(validateAppsScriptUrl('https://127.0.0.1/macros/s/abc/exec').valid, false);
  assert.equal(validateAppsScriptUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateAppsScriptUrl('https://evil.example.com/macros/s/abc/exec').valid, false);
});

test('validateSixDigitPin enforces exact 6 numeric digits', () => {
  assert.equal(validateSixDigitPin('292802'), true);
  assert.equal(validateSixDigitPin('12345'), false);
  assert.equal(validateSixDigitPin('abcdef'), false);
});

test('computeDashboardMetrics counts categories and card states accurately', () => {
  const baseMember = (id: string, category: string, joinDate: string): Member => ({
    id,
    memberCode: `ALB-${id}`,
    fullName: `Nama ${id}`,
    photoUrl: '',
    category,
    gender: 'Laki-laki',
    birthPlace: '',
    birthDate: '',
    address: '',
    whatsapp: '',
    email: '',
    className: 'Juz 30',
    entryYear: '2026',
    guardianName: '',
    guardianWhatsapp: '',
    studentStatus: 'Aktif',
    position: '',
    teachingField: '',
    teacherStatus: '',
    division: '',
    servicePeriod: '',
    joinDate,
    adminNotes: '',
    status: 'Aktif',
    createdAt: joinDate,
    updatedAt: joinDate,
  });

  const members = [
    baseMember('1', 'Santri', '2026-01-10'),
    baseMember('2', 'Santri', '2026-02-10'),
    baseMember('3', 'Pengajar', '2026-02-15'),
    baseMember('4', 'Pengurus', '2026-03-01'),
  ];
  const cards: MemberCard[] = [
    {
      id: 'c1',
      memberId: '1',
      templateId: 't1',
      verificationToken: 'tok1',
      status: 'Aktif',
      version: 1,
      issuedAt: '2026-01-11',
      expiresAt: '2029-01-11',
      snapshot: {} as MemberCard['snapshot'],
      createdAt: '2026-01-11',
      updatedAt: '2026-01-11',
    },
    {
      id: 'c2',
      memberId: '3',
      templateId: 't1',
      verificationToken: 'tok2',
      status: 'Menunggu Verifikasi',
      version: 1,
      issuedAt: null,
      expiresAt: null,
      snapshot: {} as MemberCard['snapshot'],
      createdAt: '2026-02-16',
      updatedAt: '2026-02-16',
    },
  ];

  const metrics = computeDashboardMetrics(members, cards);
  assert.equal(metrics.totalMembers, 4);
  assert.equal(metrics.totalSantri, 2);
  assert.equal(metrics.totalPengajar, 1);
  assert.equal(metrics.totalPengurus, 1);
  assert.equal(metrics.activeCards, 1);
  assert.equal(metrics.pendingCards, 1);
  assert.equal(metrics.unissuedMembers, 2);
});
