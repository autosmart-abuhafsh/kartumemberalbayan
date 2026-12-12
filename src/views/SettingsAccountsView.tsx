import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Eye,
  EyeOff,
  FileCode2,
  GitBranch,
  Globe,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api, type AuthUser, readImageFileAsDataUrl } from '../api';
import type {
  AppsScriptConfig,
  InstitutionSettings,
  Member,
  MfaSecuritySummary,
  ProfileChangeRequest,
  UserAccount,
  UserRole,
} from '../types';
import { generateCodeGs, generateSetupGs } from '../utils/appsScriptTemplates';
import { formatIndonesianDate, OFFICIAL_LOGO_URL } from '../utils/domain';

interface SettingsViewProps {
  settings: InstitutionSettings;
  role: UserRole;
  initialTab?: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  role,
  initialTab,
  onRefresh,
  onNotify,
}) => {
  const [tab, setTab] = useState<'institution' | 'apps_script' | 'security_deploy' | 'requests'>(
    initialTab === 'requests'
      ? 'requests'
      : initialTab === 'apps_script'
      ? 'apps_script'
      : initialTab === 'security_deploy'
      ? 'security_deploy'
      : 'institution'
  );
  const [form, setForm] = useState<InstitutionSettings>({ ...settings });
  const [newCategory, setNewCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);

  // Apps Script Integration state
  const [appsCfg, setAppsCfg] = useState<AppsScriptConfig>({
    webAppUrl: '',
    hasSecret: false,
    secretPreview: '',
    autoSync: false,
    lastSyncAt: null,
    lastSyncStatus: 'Belum terhubung',
  });
  const [webAppUrl, setWebAppUrl] = useState('');
  const [scriptSecret, setScriptSecret] = useState('');
  const [autoSync, setAutoSync] = useState(false);
  const [savingScriptCfg, setSavingScriptCfg] = useState(false);
  const [testingScript, setTestingScript] = useState(false);
  const [syncingPush, setSyncingPush] = useState(false);
  const [syncingPull, setSyncingPull] = useState(false);
  const [activeCodeFile, setActiveCodeFile] = useState<'code' | 'setup'>('code');
  const [copiedFile, setCopiedFile] = useState<'code' | 'setup' | null>(null);

  // MFA Security state
  const [mfaSummary, setMfaSummary] = useState<MfaSecuritySummary>({
    mfaEnabled: true,
    isDefaultUnifiedPin: true,
    updatedAt: null,
  });
  const [mfaEnabled, setMfaEnabled] = useState(true);
  const [unifiedMfa, setUnifiedMfa] = useState(true);
  const [newMfaPassword, setNewMfaPassword] = useState('');
  const [newMfaPin, setNewMfaPin] = useState('');
  const [showMfaPass, setShowMfaPass] = useState(false);
  const [savingMfa, setSavingMfa] = useState(false);

  const codeGsContent = useMemo(() => generateCodeGs(), []);
  const setupGsContent = useMemo(() => generateSetupGs(), []);

  useEffect(() => {
    setForm({ ...settings });
  }, [settings]);

  const loadRequests = () => {
    api
      .getChangeRequests()
      .then((res) => setRequests(res.requests))
      .catch(() => {});
  };

  const loadAppsScriptAndMfa = () => {
    api
      .getAppsScriptConfig()
      .then((res) => {
        setAppsCfg(res.config);
        setWebAppUrl(res.config.webAppUrl || '');
        setAutoSync(res.config.autoSync);
      })
      .catch(() => {});
    api
      .getMfaConfig()
      .then((res) => {
        setMfaSummary(res.mfa);
        setMfaEnabled(res.mfa.mfaEnabled);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadRequests();
    loadAppsScriptAndMfa();
  }, []);

  const handleAssetUpload =
    (field: 'logoUrl' | 'signatureUrl' | 'stampUrl') =>
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readImageFileAsDataUrl(file);
        setForm((prev) => ({ ...prev, [field]: dataUrl }));
      } catch (err: any) {
        onNotify('error', err?.message || 'Gagal mengunggah gambar.');
      }
    };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateSettings(form);
      await onRefresh();
      onNotify('success', 'Pengaturan identitas lembaga berhasil disimpan dan tersedia di seluruh template kartu.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleSafeMigration = async () => {
    setMigrating(true);
    try {
      const res = await api.runSafeMigration();
      onNotify(
        'success',
        `Safe Migration selesai: ${res.report.checkedTables.length} tabel diverifikasi tanpa menghapus data lama.`
      );
    } catch (err: any) {
      onNotify('error', err?.message || 'Safe Migration gagal dijalankan.');
    } finally {
      setMigrating(false);
    }
  };

  const handleReviewRequest = async (id: string, status: 'Disetujui' | 'Ditolak') => {
    try {
      await api.reviewChangeRequest(
        id,
        status,
        status === 'Disetujui' ? 'Perubahan data disetujui dan diterapkan.' : 'Pengajuan ditolak sekretariat.'
      );
      loadRequests();
      await onRefresh();
      onNotify('success', `Pengajuan perubahan data berhasil ${status.toLowerCase()}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal memproses pengajuan.');
    }
  };

  const addCategory = () => {
    const clean = newCategory.trim();
    if (!clean || form.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) return;
    setForm((prev) => ({ ...prev, categories: [...prev.categories, clean] }));
    setNewCategory('');
  };

  const handleCopyScript = async (which: 'code' | 'setup') => {
    const content = which === 'code' ? codeGsContent : setupGsContent;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedFile(which);
      onNotify('success', `${which === 'code' ? 'Code.gs' : 'Setup.gs'} berhasil disalin ke clipboard.`);
      window.setTimeout(() => setCopiedFile(null), 2000);
    } catch {
      onNotify('error', 'Gagal menyalin otomatis. Silakan blok kode dan salin manual.');
    }
  };

  const handleSaveAppsScript = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingScriptCfg(true);
    try {
      const res = await api.saveAppsScriptConfig({
        webAppUrl: webAppUrl.trim(),
        secret: scriptSecret.trim() || undefined,
        autoSync,
      });
      setAppsCfg(res.config);
      setScriptSecret('');
      onNotify('success', 'Konfigurasi Google Apps Script berhasil disimpan.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menyimpan konfigurasi Apps Script.');
    } finally {
      setSavingScriptCfg(false);
    }
  };

  const handleTestAppsScript = async () => {
    setTestingScript(true);
    try {
      const res = await api.testAppsScript({
        webAppUrl: webAppUrl.trim(),
        secret: scriptSecret.trim() || undefined,
      });
      setAppsCfg(res.config);
      onNotify('success', `Koneksi berhasil: ${res.result?.spreadsheetName || 'Google Sheets siap'}.`);
    } catch (err: any) {
      if (err?.message) onNotify('error', err.message);
      loadAppsScriptAndMfa();
    } finally {
      setTestingScript(false);
    }
  };

  const handlePushToSheets = async () => {
    setSyncingPush(true);
    try {
      const res = await api.syncAppsScriptPush();
      setAppsCfg(res.config);
      onNotify('success', 'Data anggota, kartu, dan log berhasil dikirim ke Google Sheets.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal melakukan Push ke Google Sheets.');
      loadAppsScriptAndMfa();
    } finally {
      setSyncingPush(false);
    }
  };

  const handlePullFromSheets = async () => {
    setSyncingPull(true);
    try {
      const res = await api.pullAppsScript();
      setAppsCfg(res.config);
      await onRefresh();
      onNotify('success', `Berhasil menarik ${res.importedCount} data anggota dari Google Sheets.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal melakukan Pull dari Google Sheets.');
      loadAppsScriptAndMfa();
    } finally {
      setSyncingPull(false);
    }
  };

  const handleSaveMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const passVal = newMfaPassword.trim();
    const pinVal = unifiedMfa ? passVal : newMfaPin.trim();
    if (passVal && !/^\d{6}$/.test(pinVal) && unifiedMfa) {
      onNotify('error', 'Jika disamakan, Password MFA & PIN harus berupa 6 digit angka.');
      return;
    }
    if (passVal && passVal.length < 6) {
      onNotify('error', 'Password MFA minimal 6 karakter.');
      return;
    }
    if (pinVal && !/^\d{6}$/.test(pinVal)) {
      onNotify('error', 'Kode PIN Keamanan wajib tepat 6 digit angka.');
      return;
    }

    setSavingMfa(true);
    try {
      const res = await api.updateMfaConfig({
        mfaEnabled,
        newMfaPassword: passVal || undefined,
        newMfaPin: pinVal || undefined,
      });
      setMfaSummary(res.mfa);
      setNewMfaPassword('');
      setNewMfaPin('');
      onNotify('success', 'Pengaturan keamanan MFA Portal Admin berhasil diperbarui.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menyimpan pengaturan MFA.');
    } finally {
      setSavingMfa(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF3EE]">Pengaturan Lembaga &amp; Integrasi</h1>
          <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-0.5">
            Identitas lembaga, integrasi database Google Apps Script, keamanan MFA, serta kesiapan deploy Vercel &amp; GitHub.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl overflow-x-auto max-w-full">
          {(
            [
              ['institution', 'Identitas & Sistem'],
              ['apps_script', 'Integrasi Apps Script'],
              ['security_deploy', 'Keamanan MFA & Deploy'],
              ['requests', `Pengajuan (${requests.filter((r) => r.status === 'Menunggu').length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-[#12452F] text-white'
                  : 'text-[#26352D] dark:text-[#CBE0D4] hover:bg-[#FAF9F2] dark:hover:bg-[#172B22]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'institution' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 pb-2 border-b border-[#E3EAE3] dark:border-[#243B2F]">
              <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE]">Profil Resmi Lembaga</h2>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Nama Lembaga</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Tagline Lembaga</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Alamat Lengkap</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Nomor WhatsApp</label>
              <input
                type="text"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Email Resmi</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Website</label>
              <input
                type="text"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Nama Pimpinan</label>
              <input
                type="text"
                value={form.leaderName}
                onChange={(e) => setForm({ ...form, leaderName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Jabatan Pimpinan</label>
              <input
                type="text"
                value={form.leaderTitle}
                onChange={(e) => setForm({ ...form, leaderTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Masa Berlaku Kartu (Tahun)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.cardValidityYears}
                onChange={(e) => setForm({ ...form, cardValidityYears: Number(e.target.value) || 3 })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                Format Nomor ID Anggota
              </label>
              <input
                type="text"
                value={form.memberIdFormat}
                onChange={(e) => setForm({ ...form, memberIdFormat: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
              <span className="text-[11px] text-[#718078] dark:text-[#9BB0A5]">
                Token tersedia: {'{CAT}'}, {'{YEAR}'}, {'{SEQ}'}
              </span>
            </div>
          </div>

          {/* Brand Assets & Back Card Info */}
          <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E3EAE3] dark:border-[#243B2F]">
              <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE]">
                Aset Visual &amp; Ketentuan Belakang Kartu
              </h2>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, logoUrl: OFFICIAL_LOGO_URL }))}
                className="text-xs font-semibold text-[#176B45] dark:text-[#C5A45D] hover:underline"
              >
                Gunakan Logo Resmi Al Bayan
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  ['Logo Lembaga', 'logoUrl'],
                  ['Tanda Tangan Pimpinan (PNG)', 'signatureUrl'],
                  ['Stempel Lembaga (PNG)', 'stampUrl'],
                ] as const
              ).map(([label, field]) => (
                <div
                  key={field}
                  className="border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-3.5 bg-[#FAF9F2] dark:bg-[#0D1813]"
                >
                  <div className="text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-2">{label}</div>
                  {form[field] && (
                    <img
                      src={form[field]}
                      alt={label}
                      referrerPolicy="no-referrer"
                      className="h-16 object-contain mb-2 bg-white rounded-lg p-1 border border-[#E3EAE3]"
                    />
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleAssetUpload(field)}
                    className="w-full text-[11px] text-[#718078] dark:text-[#9BB0A5]"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                  Informasi Penggunaan Kartu (Sisi Belakang)
                </label>
                <textarea
                  rows={3}
                  value={form.usageInfo}
                  onChange={(e) => setForm({ ...form, usageInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                  Informasi Jika Kartu Ditemukan
                </label>
                <textarea
                  rows={3}
                  value={form.returnInfo}
                  onChange={(e) => setForm({ ...form, returnInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                />
              </div>
            </div>

            {/* Custom Categories */}
            <div className="pt-3 border-t border-[#E3EAE3] dark:border-[#243B2F]">
              <div className="text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-2">Kategori Anggota Aktif</div>
              <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
                {form.categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F] font-medium text-[#26352D] dark:text-[#ECF3EE]"
                  >
                    {cat}
                    {!['Santri', 'Pengajar', 'Pengurus'].includes(cat) && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({ ...p, categories: p.categories.filter((c) => c !== cat) }))
                        }
                        aria-label={`Hapus kategori ${cat}`}
                        className="text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2 max-w-sm">
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Tambah kategori baru (mis. Alumni)..."
                  className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#E5F2E9] dark:bg-[#176B45] text-[#12452F] dark:text-white rounded-lg whitespace-nowrap"
                >
                  Tambah
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {role === 'super_admin' && (
              <button
                type="button"
                disabled={migrating}
                onClick={handleSafeMigration}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#12452F] dark:text-[#ECF3EE] bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#172B22] whitespace-nowrap"
              >
                <Database className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D]" />
                {migrating ? 'Memeriksa Database...' : 'Jalankan Safe Migration Check'}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45] disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Lembaga'}
            </button>
          </div>
        </form>
      )}

      {tab === 'apps_script' && (
        <div className="space-y-6">
          {/* Connection Form & Sync Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveAppsScript}
              className="lg:col-span-6 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E3EAE3] dark:border-[#243B2F]">
                <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE] flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D]" />
                  Koneksi Google Apps Script
                </h2>
                <span className="text-xs font-medium text-[#718078] dark:text-[#9BB0A5]">
                  {appsCfg.lastSyncStatus}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                  URL Web App Google Apps Script (/exec)
                </label>
                <input
                  type="url"
                  value={webAppUrl}
                  onChange={(e) => setWebAppUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                />
                <p className="text-[11px] text-[#718078] dark:text-[#9BB0A5] mt-1">
                  Hanya menerima endpoint resmi <code>script.google.com/macros/...</code>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                  Token Rahasia (ALBAYAN_SECRET){' '}
                  {appsCfg.hasSecret && (
                    <span className="text-[#176B45] dark:text-[#C5A45D] font-mono">
                      · Tersimpan ({appsCfg.secretPreview})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={scriptSecret}
                  onChange={(e) => setScriptSecret(e.target.value)}
                  placeholder={appsCfg.hasSecret ? 'Biarkan kosong jika tidak ingin mengubah' : 'Isi sesuai ALBAYAN_SECRET di Setup.gs'}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                />
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={(e) => setAutoSync(e.target.checked)}
                  className="mt-0.5 rounded border-[#E3EAE3] text-[#176B45]"
                />
                <span className="text-xs text-[#26352D] dark:text-[#CBE0D4] leading-relaxed">
                  <strong>Auto-Sync Latar Belakang:</strong> Sinkronkan perubahan anggota, kartu, dan pengumuman ke Google Sheets secara otomatis tanpa menunda respon UI.
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingScriptCfg}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45] disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingScriptCfg ? 'Menyimpan...' : 'Simpan Konfigurasi'}
                </button>
                <button
                  type="button"
                  disabled={testingScript || !webAppUrl.trim()}
                  onClick={handleTestAppsScript}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#12452F] dark:text-[#ECF3EE] bg-[#E5F2E9] dark:bg-[#172B22] rounded-lg hover:bg-[#d6ebdd] dark:hover:bg-[#1E3B2E] disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingScript ? 'animate-spin' : ''}`} />
                  {testingScript ? 'Menguji...' : 'Uji Koneksi'}
                </button>
              </div>

              <div className="pt-4 border-t border-[#E3EAE3] dark:border-[#243B2F] space-y-2">
                <div className="text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE]">
                  Sinkronisasi Manual Database Google Sheets
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={syncingPush || !appsCfg.webAppUrl}
                    onClick={handlePushToSheets}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#176B45] rounded-lg hover:bg-[#12452F] disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    {syncingPush ? 'Mengirim...' : 'Push Semua ke Sheet'}
                  </button>
                  <button
                    type="button"
                    disabled={syncingPull || !appsCfg.webAppUrl}
                    onClick={handlePullFromSheets}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg hover:bg-[#E5F2E9]/50 dark:hover:bg-[#172B22] disabled:opacity-50 whitespace-nowrap"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    {syncingPull ? 'Menarik...' : 'Pull Anggota dari Sheet'}
                  </button>
                </div>
                {appsCfg.lastSyncAt && (
                  <p className="text-[11px] text-[#718078] dark:text-[#9BB0A5]">
                    Sinkronisasi terakhir: {formatIndonesianDate(appsCfg.lastSyncAt)}
                  </p>
                )}
              </div>
            </form>

            {/* Step-by-step Setup Guide */}
            <div className="lg:col-span-6 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE] pb-3 border-b border-[#E3EAE3] dark:border-[#243B2F]">
                Panduan Setup Server Google Sheet (5 Langkah)
              </h2>
              <ol className="space-y-3 text-xs sm:text-sm text-[#26352D] dark:text-[#CBE0D4] leading-relaxed list-decimal list-inside">
                <li>
                  Buat Google Spreadsheet baru di Google Drive (mis. <strong>Database Al Bayan</strong>), lalu buka menu{' '}
                  <strong>Extensions &rarr; Apps Script</strong>.
                </li>
                <li>
                  Pada file default <code>Code.gs</code>, hapus seluruh isinya lalu salin &amp; tempel kode dari tab{' '}
                  <strong>Code.gs</strong> di bawah.
                </li>
                <li>
                  Klik ikon <strong>+ (Add a file &rarr; Script)</strong>, beri nama <code>Setup</code> (menjadi{' '}
                  <code>Setup.gs</code>), lalu tempel kode dari tab <strong>Setup.gs</strong> di bawah.
                </li>
                <li>
                  Di editor Apps Script, ubah nilai <code>ALBAYAN_SECRET</code> di dalam <code>Setup.gs</code> agar unik,
                  lalu klik <strong>Run &rarr; setupAlBayanDatabase</strong> untuk membuat 7 sheet otomatis beserta header rapi.
                </li>
                <li>
                  Klik <strong>Deploy &rarr; New deployment &rarr; Web app</strong>, set Execute as <strong>Me</strong> dan Who has access{' '}
                  <strong>Anyone</strong>, lalu salin URL <code>/exec</code> ke form sebelah kiri.
                </li>
              </ol>
            </div>
          </div>

          {/* Copy-Paste Code.gs & Setup.gs Viewer */}
          <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E3EAE3] dark:border-[#243B2F] flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F2] dark:bg-[#0D1813]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveCodeFile('code')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    activeCodeFile === 'code'
                      ? 'bg-[#12452F] text-white'
                      : 'bg-white dark:bg-[#111F18] text-[#26352D] dark:text-[#CBE0D4] border border-[#E3EAE3] dark:border-[#243B2F]'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Code.gs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCodeFile('setup')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    activeCodeFile === 'setup'
                      ? 'bg-[#12452F] text-white'
                      : 'bg-white dark:bg-[#111F18] text-[#26352D] dark:text-[#CBE0D4] border border-[#E3EAE3] dark:border-[#243B2F]'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Setup.gs
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyScript('code')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#E5F2E9] dark:bg-[#176B45] text-[#12452F] dark:text-white hover:opacity-90 whitespace-nowrap"
                >
                  {copiedFile === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedFile === 'code' ? 'Code.gs Disalin' : 'Salin Code.gs'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyScript('setup')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C5A45D] text-[#12452F] hover:opacity-90 whitespace-nowrap"
                >
                  {copiedFile === 'setup' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedFile === 'setup' ? 'Setup.gs Disalin' : 'Salin Setup.gs'}
                </button>
              </div>
            </div>

            <div className="p-4 bg-[#0B1220] text-slate-100 overflow-x-auto max-h-[420px]">
              <pre className="text-xs font-mono leading-relaxed whitespace-pre">
                <code>{activeCodeFile === 'code' ? codeGsContent : setupGsContent}</code>
              </pre>
            </div>
          </div>
        </div>
      )}

      {tab === 'security_deploy' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* MFA Security Form */}
          <form
            onSubmit={handleSaveMfa}
            className="lg:col-span-6 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E3EAE3] dark:border-[#243B2F]">
              <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D]" />
                Keamanan MFA &amp; PIN Portal Admin
              </h2>
              <span className="text-xs font-semibold text-[#176B45] dark:text-[#C5A45D]">
                {mfaSummary.mfaEnabled ? 'MFA Aktif' : 'Nonaktif'}
              </span>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F] cursor-pointer">
              <input
                type="checkbox"
                checked={mfaEnabled}
                onChange={(e) => setMfaEnabled(e.target.checked)}
                className="mt-0.5 rounded border-[#E3EAE3] text-[#176B45]"
              />
              <span className="text-xs text-[#26352D] dark:text-[#CBE0D4] leading-relaxed">
                <strong>Wajibkan Verifikasi MFA 2-Langkah</strong> (Password MFA Portal Admin + Kode PIN 6 Digit) setiap kali pengelola masuk ke Dashboard Admin.
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-[#26352D] dark:text-[#CBE0D4] cursor-pointer">
              <input
                type="checkbox"
                checked={unifiedMfa}
                onChange={(e) => setUnifiedMfa(e.target.checked)}
                className="rounded border-[#E3EAE3] text-[#176B45]"
              />
              Samakan Password MFA Portal Admin &amp; Kode PIN Keamanan (6 Digit)
            </label>

            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                {unifiedMfa ? 'Password MFA & PIN Baru (6 Digit)' : 'Password MFA Portal Admin Baru'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#718078] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showMfaPass ? 'text' : 'password'}
                  value={newMfaPassword}
                  onChange={(e) =>
                    setNewMfaPassword(unifiedMfa ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)
                  }
                  placeholder={unifiedMfa ? 'Masukkan 6 digit angka baru' : 'Minimal 6 karakter (kosongkan jika tetap)'}
                  className="w-full pl-9 pr-10 py-2 text-sm font-mono bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowMfaPass((v) => !v)}
                  aria-label="Tampilkan atau sembunyikan password MFA baru"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#718078] p-1"
                >
                  {showMfaPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!unifiedMfa && (
              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                  Kode PIN Keamanan Baru (6 Digit)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#718078] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showMfaPass ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    value={newMfaPin}
                    onChange={(e) => setNewMfaPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 digit angka"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={savingMfa}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45] disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {savingMfa ? 'Menyimpan...' : 'Simpan Keamanan MFA'}
            </button>
          </form>

          {/* GitHub & Vercel Deployment Checklist */}
          <div className="lg:col-span-6 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE] flex items-center gap-2 pb-3 border-b border-[#E3EAE3] dark:border-[#243B2F]">
              <GitBranch className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D]" />
              Kesiapan Repository GitHub &amp; Deploy Vercel
            </h2>
            <p className="text-xs sm:text-sm text-[#718078] dark:text-[#9BB0A5] leading-relaxed">
              Struktur proyek sudah dilengkapi konfigurasi produksi untuk GitHub dan hosting di <strong>vercel.app</strong> tanpa file sensitif ikut terunggah.
            </p>
            <div className="space-y-3 text-xs text-[#26352D] dark:text-[#CBE0D4]">
              <div className="p-3.5 rounded-xl bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F]">
                <div className="font-bold mb-1">1. Push ke GitHub</div>
                <p className="text-[#718078] dark:text-[#9BB0A5]">
                  File database lokal, folder build, dan <code>.env</code> sudah dikecualikan otomatis sehingga repository tetap bersih.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F]">
                <div className="font-bold mb-1">2. Import &amp; Deploy ke Vercel</div>
                <p className="text-[#718078] dark:text-[#9BB0A5]">
                  Hubungkan repository GitHub Anda di Vercel (Build Command: <code>npm run build</code>, Output: <code>dist</code>). Endpoint API otomatis ditangani oleh fungsi serverless.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F]">
                <div className="font-bold mb-1">3. Environment Variables di Vercel Dashboard</div>
                <p className="font-mono text-[11px] text-[#176B45] dark:text-[#C5A45D] leading-relaxed">
                  ADMIN_PASSCODE · ADMIN_MFA_PASSWORD · ADMIN_MFA_PIN · APPS_SCRIPT_URL · APPS_SCRIPT_SECRET
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'requests' && (
        <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3EAE3] dark:border-[#243B2F]">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE]">
              Antrean Pengajuan Perubahan Data Anggota
            </h2>
          </div>
          {requests.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#718078] dark:text-[#9BB0A5]">
              Belum ada pengajuan perubahan data dari Portal Anggota.
            </div>
          ) : (
            <div className="divide-y divide-[#E3EAE3] dark:divide-[#243B2F]">
              {requests.map((req) => (
                <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-[#26352D] dark:text-[#ECF3EE]">
                      {req.memberName}{' '}
                      <span className="font-mono text-xs text-[#718078] dark:text-[#9BB0A5]">({req.memberCode})</span>
                    </div>
                    <div className="text-xs text-[#718078] dark:text-[#9BB0A5]">
                      Diajukan {formatIndonesianDate(req.createdAt)} · Status:{' '}
                      <strong className="text-[#12452F] dark:text-[#C5A45D]">{req.status}</strong>
                    </div>
                    <div className="text-xs text-[#26352D] dark:text-[#CBE0D4] pt-1">
                      Perubahan diajukan:{' '}
                      {Object.entries(req.requestedFields)
                        .map(([k, v]) => `${k}: "${v}"`)
                        .join(' · ')}
                    </div>
                    <div className="text-xs text-[#718078] dark:text-[#9BB0A5]">Alasan: {req.reason}</div>
                  </div>
                  {req.status === 'Menunggu' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReviewRequest(req.id, 'Ditolak')}
                        className="px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewRequest(req.id, 'Disetujui')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#176B45] rounded-lg"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Setujui &amp; Terapkan
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface AccountsViewProps {
  currentUser: AuthUser;
  members: Member[];
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({ currentUser, members, onNotify }) => {
  const [users, setUsers] = useState<Array<UserAccount & { memberCode?: string | null }>>([]);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [memberId, setMemberId] = useState('');
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPass, setResetPass] = useState('');

  const loadUsers = () => {
    api
      .getUsers()
      .then((res) => setUsers(res.users))
      .catch(() => {});
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleSelectMemberForAccount = (id: string) => {
    setMemberId(id);
    const m = members.find((x) => x.id === id);
    if (m) {
      setFullName(m.fullName);
      setUsername(m.memberCode.toLowerCase());
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createUser({
        username: username.trim().toLowerCase(),
        fullName: fullName.trim(),
        password,
        role,
        memberId: role === 'member' ? memberId : null,
      });
      setUsername('');
      setFullName('');
      setPassword('');
      setMemberId('');
      loadUsers();
      onNotify('success', 'Akun pengguna baru berhasil dibuat dengan kata sandi terenkripsi.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal membuat akun.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: UserAccount) => {
    try {
      await api.updateUser(u.id, { isActive: !u.isActive });
      loadUsers();
      onNotify('success', `Akun ${u.username} ${u.isActive ? 'dinonaktifkan' : 'diaktifkan'}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal memperbarui status akun.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.resetUserPassword(resetTarget.id, resetPass);
      setResetTarget(null);
      setResetPass('');
      onNotify('success', `Kata sandi akun ${resetTarget.username} berhasil direset.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mereset kata sandi.');
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    try {
      await api.deleteUser(u.id);
      loadUsers();
      onNotify('success', `Akun ${u.username} dihapus.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menghapus akun.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF3EE]">Manajemen Akun &amp; Hak Akses</h1>
        <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-0.5">
          Kelola akun Super Admin, Admin, Operator, serta aktivasi login Portal Anggota.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateUser}
          className="lg:col-span-5 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE] flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D]" />
            Tambah Akun Pengguna
          </h2>
          <div>
            <label htmlFor="u-role" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
              Role Hak Akses
            </label>
            <select
              id="u-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE]"
            >
              <option value="super_admin">Super Admin (Akses Penuh)</option>
              <option value="admin">Admin (Anggota, Kartu, Laporan)</option>
              <option value="operator">Operator (Input &amp; Bantu Penerbitan)</option>
              <option value="member">Member (Portal Anggota)</option>
            </select>
          </div>

          {role === 'member' && (
            <div>
              <label htmlFor="u-member" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                Hubungkan ke Data Anggota *
              </label>
              <select
                id="u-member"
                required
                value={memberId}
                onChange={(e) => handleSelectMemberForAccount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE]"
              >
                <option value="">-- Pilih Anggota --</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="u-fullname" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
              Nama Lengkap
            </label>
            <input
              id="u-fullname"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="u-username" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
              Username
            </label>
            <input
              id="u-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="operator.albayan"
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="u-password" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
              Kata Sandi Awal (Min. 8 karakter)
            </label>
            <input
              id="u-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#12452F] text-white text-sm font-semibold hover:bg-[#176B45] disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Buat Akun'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3EAE3] dark:border-[#243B2F] flex items-center justify-between">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D]" />
              Daftar Akun Terdaftar ({users.length})
            </h2>
          </div>
          <div className="divide-y divide-[#E3EAE3] dark:divide-[#243B2F]">
            {users.map((u) => (
              <div key={u.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#26352D] dark:text-[#ECF3EE]">
                    {u.fullName}{' '}
                    <span className="font-mono text-xs font-normal text-[#718078] dark:text-[#9BB0A5]">@{u.username}</span>
                  </div>
                  <div className="text-xs text-[#718078] dark:text-[#9BB0A5] mt-0.5">
                    Role: <strong className="text-[#176B45] dark:text-[#C5A45D]">{u.role}</strong> ·{' '}
                    {u.isActive ? 'Aktif' : 'Nonaktif'}
                    {u.memberCode ? ` · ID: ${u.memberCode}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(u);
                      setResetPass('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#FAF9F2] dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Reset Sandi
                  </button>
                  {u.id !== currentUser.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#12452F] dark:text-white bg-[#E5F2E9] dark:bg-[#176B45] rounded-lg whitespace-nowrap"
                      >
                        {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        aria-label={`Hapus akun ${u.username}`}
                        className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-pass-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleResetPassword}
            className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <h3 id="reset-pass-title" className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE]">
              Reset Kata Sandi — {resetTarget.username}
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
                Kata Sandi Baru (Min. 8 karakter)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={resetPass}
                onChange={(e) => setResetPass(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 text-sm bg-[#FAF9F2] dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#12452F] rounded-lg"
              >
                Simpan Sandi Baru
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface HelpProfileViewProps {
  mode: 'help' | 'profile';
  user: AuthUser;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const HelpProfileView: React.FC<HelpProfileViewProps> = ({ mode, user, onNotify }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleChangePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      onNotify('success', 'Kata sandi Anda berhasil diperbarui.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengubah kata sandi.');
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'help') {
    return (
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF3EE]">Panduan Operasional Al Bayan</h1>
          <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-0.5">
            Alur kerja pengelolaan anggota, kustomisasi kartu CR80, pencetakan, sinkronisasi Google Sheets, dan verifikasi QR.
          </p>
        </div>
        <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl divide-y divide-[#E3EAE3] dark:divide-[#243B2F]">
          {[
            [
              '01. Pendaftaran & Import Anggota',
              'Tambahkan santri, pengajar, atau pengurus secara satuan atau melalui Import Excel/CSV. Nomor ID dibuat otomatis sesuai format lembaga tanpa duplikasi.',
            ],
            [
              '02. Custom Card Designer Dua Sisi',
              'Gunakan 5 template awal berdesain smart chip atau ubah warna, background, font, posisi foto, ornamen Islami, dan field aktif secara drag-and-drop pada sisi depan maupun belakang.',
            ],
            [
              '03. Penerbitan & Sinkronisasi Versi Kartu',
              'Saat kartu diterbitkan, sistem menyimpan snapshot versi dan token QR acak 128-bit. Jika data anggota berubah, gunakan tombol Sinkronisasi agar riwayat versi tetap tercatat.',
            ],
            [
              '04. Integrasi Google Sheets & Deploy Vercel',
              'Salin skrip Code.gs dan Setup.gs dari menu Pengaturan Lembaga > Integrasi Apps Script untuk menghubungkan Google Spreadsheet secara langsung.',
            ],
          ].map(([title, body]) => (
            <div key={title} className="p-5">
              <h2 className="text-sm font-bold text-[#12452F] dark:text-[#C5A45D]">{title}</h2>
              <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-1 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF3EE]">Profil &amp; Keamanan Akun</h1>
        <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-0.5">
          {user.fullName} · @{user.username} · Role: {user.role}
        </p>
      </div>

      <form
        onSubmit={handleChangePass}
        className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE]">Ubah Kata Sandi</h2>
        <div>
          <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">Kata Sandi Saat Ini</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1">
            Kata Sandi Baru (Min. 8 karakter)
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45] disabled:opacity-50"
        >
          {saving ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
        </button>
      </form>
    </div>
  );
};
