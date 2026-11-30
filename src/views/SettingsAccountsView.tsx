import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  KeyRound,
  Plus,
  Save,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api, type AuthUser, readImageFileAsDataUrl } from '../api';
import type {
  InstitutionSettings,
  Member,
  ProfileChangeRequest,
  UserAccount,
  UserRole,
} from '../types';
import { formatIndonesianDate } from '../utils/domain';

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
  const [tab, setTab] = useState<'institution' | 'requests'>(
    initialTab === 'requests' ? 'requests' : 'institution'
  );
  const [form, setForm] = useState<InstitutionSettings>({ ...settings });
  const [newCategory, setNewCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);

  useEffect(() => {
    setForm({ ...settings });
  }, [settings]);

  const loadRequests = () => {
    api
      .getChangeRequests()
      .then((res) => setRequests(res.requests))
      .catch(() => {});
  };

  useEffect(() => {
    loadRequests();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#26352D]">Pengaturan Lembaga</h1>
          <p className="text-sm text-[#718078] mt-0.5">
            Identitas lembaga, tanda tangan, stempel, format nomor ID, dan persetujuan perubahan data anggota.
          </p>
        </div>
        <div className="flex items-center p-1 bg-white border border-[#E3EAE3] rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('institution')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
              tab === 'institution' ? 'bg-[#12452F] text-white' : 'text-[#26352D]'
            }`}
          >
            Identitas &amp; Sistem
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
              tab === 'requests' ? 'bg-[#12452F] text-white' : 'text-[#26352D]'
            }`}
          >
            Pengajuan Perubahan ({requests.filter((r) => r.status === 'Menunggu').length})
          </button>
        </div>
      </div>

      {tab === 'institution' ? (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="bg-white border border-[#E3EAE3] rounded-xl p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 pb-2 border-b border-[#E3EAE3]">
              <h2 className="text-base font-bold text-[#26352D]">Profil Resmi Lembaga</h2>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Nama Lembaga</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Tagline Lembaga</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Alamat Lengkap</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Nomor WhatsApp</label>
              <input
                type="text"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Email Resmi</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Website</label>
              <input
                type="text"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Nama Pimpinan</label>
              <input
                type="text"
                value={form.leaderName}
                onChange={(e) => setForm({ ...form, leaderName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Jabatan Pimpinan</label>
              <input
                type="text"
                value={form.leaderTitle}
                onChange={(e) => setForm({ ...form, leaderTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">Masa Berlaku Kartu (Tahun)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.cardValidityYears}
                onChange={(e) => setForm({ ...form, cardValidityYears: Number(e.target.value) || 3 })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">
                Format Nomor ID Anggota
              </label>
              <input
                type="text"
                value={form.memberIdFormat}
                onChange={(e) => setForm({ ...form, memberIdFormat: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E3EAE3] rounded-lg"
              />
              <span className="text-[11px] text-[#718078]">
                Token tersedia: {'{CAT}'}, {'{YEAR}'}, {'{SEQ}'}
              </span>
            </div>
          </div>

          {/* Brand Assets & Back Card Info */}
          <div className="bg-white border border-[#E3EAE3] rounded-xl p-6 space-y-5">
            <h2 className="text-base font-bold text-[#26352D] pb-2 border-b border-[#E3EAE3]">
              Aset Visual &amp; Ketentuan Belakang Kartu
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  ['Logo Lembaga', 'logoUrl'],
                  ['Tanda Tangan Pimpinan (PNG)', 'signatureUrl'],
                  ['Stempel Lembaga (PNG)', 'stampUrl'],
                ] as const
              ).map(([label, field]) => (
                <div key={field} className="border border-[#E3EAE3] rounded-xl p-3.5 bg-[#FAF9F2]">
                  <div className="text-xs font-semibold text-[#26352D] mb-2">{label}</div>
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
                    className="w-full text-[11px] text-[#718078]"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#26352D] mb-1">
                  Informasi Penggunaan Kartu (Sisi Belakang)
                </label>
                <textarea
                  rows={3}
                  value={form.usageInfo}
                  onChange={(e) => setForm({ ...form, usageInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#26352D] mb-1">
                  Informasi Jika Kartu Ditemukan
                </label>
                <textarea
                  rows={3}
                  value={form.returnInfo}
                  onChange={(e) => setForm({ ...form, returnInfo: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
                />
              </div>
            </div>

            {/* Custom Categories */}
            <div className="pt-3 border-t border-[#E3EAE3]">
              <div className="text-xs font-semibold text-[#26352D] mb-2">Kategori Anggota Aktif</div>
              <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
                {form.categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF9F2] border border-[#E3EAE3] font-medium text-[#26352D]"
                  >
                    {cat}
                    {!['Santri', 'Pengajar', 'Pengurus'].includes(cat) && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({ ...p, categories: p.categories.filter((c) => c !== cat) }))
                        }
                        aria-label={`Hapus kategori ${cat}`}
                        className="text-red-600"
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
                  className="flex-1 px-3 py-1.5 text-xs border border-[#E3EAE3] rounded-lg"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#E5F2E9] text-[#12452F] rounded-lg"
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
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#12452F] bg-white border border-[#E3EAE3] rounded-lg hover:bg-[#FAF9F2]"
              >
                <Database className="w-4 h-4 text-[#176B45]" />
                {migrating ? 'Memeriksa Database...' : 'Jalankan Safe Migration Check'}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#12452F] rounded-lg hover:bg-[#176B45] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Lembaga'}
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white border border-[#E3EAE3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3EAE3]">
            <h2 className="text-base font-bold text-[#26352D]">Antrean Pengajuan Perubahan Data Anggota</h2>
          </div>
          {requests.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#718078]">
              Belum ada pengajuan perubahan data dari Portal Anggota.
            </div>
          ) : (
            <div className="divide-y divide-[#E3EAE3]">
              {requests.map((req) => (
                <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-[#26352D]">
                      {req.memberName} <span className="font-mono text-xs text-[#718078]">({req.memberCode})</span>
                    </div>
                    <div className="text-xs text-[#718078]">
                      Diajukan {formatIndonesianDate(req.createdAt)} · Status:{' '}
                      <strong className="text-[#12452F]">{req.status}</strong>
                    </div>
                    <div className="text-xs text-[#26352D] pt-1">
                      Perubahan diajukan:{' '}
                      {Object.entries(req.requestedFields)
                        .map(([k, v]) => `${k}: "${v}"`)
                        .join(' · ')}
                    </div>
                    <div className="text-xs text-[#718078]">Alasan: {req.reason}</div>
                  </div>
                  {req.status === 'Menunggu' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReviewRequest(req.id, 'Ditolak')}
                        className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg"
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
        <h1 className="text-2xl font-bold text-[#26352D]">Manajemen Akun &amp; Hak Akses</h1>
        <p className="text-sm text-[#718078] mt-0.5">
          Kelola akun Super Admin, Admin, Operator, serta aktivasi login Portal Anggota.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateUser}
          className="lg:col-span-5 bg-white border border-[#E3EAE3] rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-[#26352D] flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#176B45]" />
            Tambah Akun Pengguna
          </h2>
          <div>
            <label htmlFor="u-role" className="block text-xs font-semibold text-[#26352D] mb-1">
              Role Hak Akses
            </label>
            <select
              id="u-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg bg-white"
            >
              <option value="super_admin">Super Admin (Akses Penuh)</option>
              <option value="admin">Admin (Anggota, Kartu, Laporan)</option>
              <option value="operator">Operator (Input &amp; Bantu Penerbitan)</option>
              <option value="member">Member (Portal Anggota)</option>
            </select>
          </div>

          {role === 'member' && (
            <div>
              <label htmlFor="u-member" className="block text-xs font-semibold text-[#26352D] mb-1">
                Hubungkan ke Data Anggota *
              </label>
              <select
                id="u-member"
                required
                value={memberId}
                onChange={(e) => handleSelectMemberForAccount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg bg-white"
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
            <label htmlFor="u-fullname" className="block text-xs font-semibold text-[#26352D] mb-1">
              Nama Lengkap
            </label>
            <input
              id="u-fullname"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="u-username" className="block text-xs font-semibold text-[#26352D] mb-1">
              Username
            </label>
            <input
              id="u-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="operator.albayan"
              className="w-full px-3 py-2 text-sm font-mono border border-[#E3EAE3] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="u-password" className="block text-xs font-semibold text-[#26352D] mb-1">
              Kata Sandi Awal (Min. 8 karakter)
            </label>
            <input
              id="u-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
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

        <div className="lg:col-span-7 bg-white border border-[#E3EAE3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E3EAE3] flex items-center justify-between">
            <h2 className="text-base font-bold text-[#26352D] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#176B45]" />
              Daftar Akun Terdaftar ({users.length})
            </h2>
          </div>
          <div className="divide-y divide-[#E3EAE3]">
            {users.map((u) => (
              <div key={u.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#26352D]">
                    {u.fullName}{' '}
                    <span className="font-mono text-xs font-normal text-[#718078]">@{u.username}</span>
                  </div>
                  <div className="text-xs text-[#718078] mt-0.5">
                    Role: <strong className="text-[#176B45]">{u.role}</strong> ·{' '}
                    {u.isActive ? 'Aktif' : 'Nonaktif'}
                    {u.memberCode ? ` · ID: ${u.memberCode}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(u);
                      setResetPass('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Reset Sandi
                  </button>
                  {u.id !== currentUser.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#12452F] bg-[#E5F2E9] rounded-lg"
                      >
                        {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        aria-label={`Hapus akun ${u.username}`}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 p-4"
        >
          <form
            onSubmit={handleResetPassword}
            className="bg-white border border-[#E3EAE3] rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <h3 id="reset-pass-title" className="text-base font-bold text-[#26352D]">
              Reset Kata Sandi — {resetTarget.username}
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#26352D] mb-1">
                Kata Sandi Baru (Min. 8 karakter)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={resetPass}
                onChange={(e) => setResetPass(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 text-sm bg-[#FAF9F2] border border-[#E3EAE3] rounded-lg"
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
          <h1 className="text-2xl font-bold text-[#26352D]">Panduan Operasional Al Bayan</h1>
          <p className="text-sm text-[#718078] mt-0.5">
            Alur kerja pengelolaan anggota, kustomisasi kartu CR80, pencetakan, dan verifikasi QR.
          </p>
        </div>
        <div className="bg-white border border-[#E3EAE3] rounded-xl divide-y divide-[#E3EAE3]">
          {[
            [
              '01. Pendaftaran & Import Anggota',
              'Tambahkan santri, pengajar, atau pengurus secara satuan atau melalui Import Excel/CSV. Nomor ID dibuat otomatis sesuai format lembaga tanpa duplikasi.',
            ],
            [
              '02. Custom Card Designer Dua Sisi',
              'Gunakan 5 template awal atau ubah warna, background, font, posisi foto, ornamen Islami, dan field aktif secara drag-and-drop pada sisi depan maupun belakang.',
            ],
            [
              '03. Penerbitan & Sinkronisasi Versi Kartu',
              'Saat kartu diterbitkan, sistem menyimpan snapshot versi dan token QR acak 128-bit. Jika data anggota berubah, gunakan tombol Sinkronisasi agar riwayat versi tetap tercatat.',
            ],
            [
              '04. Cetak Presisi CR80 & Lembar A4',
              'Ekspor kartu sebagai PNG 300 DPI atau PDF ukuran CR80 resmi (85,60 × 53,98 mm). Untuk cetak banyak kartu, gunakan Pusat Cetak A4 dengan pilihan cetak bolak-balik (duplex).',
            ],
          ].map(([title, body]) => (
            <div key={title} className="p-5">
              <h2 className="text-sm font-bold text-[#12452F]">{title}</h2>
              <p className="text-sm text-[#718078] mt-1 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h1 className="text-2xl font-bold text-[#26352D]">Profil &amp; Keamanan Akun</h1>
        <p className="text-sm text-[#718078] mt-0.5">
          {user.fullName} · @{user.username} · Role: {user.role}
        </p>
      </div>

      <form
        onSubmit={handleChangePass}
        className="bg-white border border-[#E3EAE3] rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-[#26352D]">Ubah Kata Sandi</h2>
        <div>
          <label className="block text-xs font-semibold text-[#26352D] mb-1">Kata Sandi Saat Ini</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#26352D] mb-1">
            Kata Sandi Baru (Min. 8 karakter)
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-[#E3EAE3] rounded-lg"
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
