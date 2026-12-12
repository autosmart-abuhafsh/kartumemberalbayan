import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { api, readImageFileAsDataUrl } from '../api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { InstitutionSettings, Member, MemberStatus, UserRole } from '../types';
import {
  downloadImportTemplateCsv,
  exportMembersToExcel,
  exportMembersToPdf,
  parseSpreadsheetFile,
} from '../utils/cardRenderer';
import {
  canPerformAction,
  formatIndonesianDate,
  getMemberClassOrRole,
  type ImportRowValidation,
  validateImportRows,
} from '../utils/domain';

interface MembersViewProps {
  members: Member[];
  settings: InstitutionSettings;
  role: UserRole;
  lockedCategory?: string; // 'Santri' | 'Pengajar' | 'Pengurus' | undefined
  initialAction?: string; // 'new' | 'import'
  onRefresh: () => Promise<void>;
  onOpenGenerateCard: (member: Member) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const EMPTY_FORM: Partial<Member> = {
  fullName: '',
  photoUrl: '',
  category: 'Santri',
  gender: 'Laki-laki',
  birthPlace: '',
  birthDate: '',
  address: '',
  whatsapp: '',
  email: '',
  className: '',
  entryYear: String(new Date().getFullYear()),
  guardianName: '',
  guardianWhatsapp: '',
  studentStatus: 'Aktif',
  position: '',
  teachingField: '',
  teacherStatus: 'Tetap',
  division: '',
  servicePeriod: '',
  joinDate: new Date().toISOString().slice(0, 10),
  adminNotes: '',
  status: 'Aktif',
};

export const MembersView: React.FC<MembersViewProps> = ({
  members,
  settings,
  role,
  lockedCategory,
  initialAction,
  onRefresh,
  onOpenGenerateCard,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(lockedCategory || 'Semua');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'code'>('newest');
  const [page, setPage] = useState(1);
  const perPage = 8;

  // Modals / Drawers
  const [detailMember, setDetailMember] = useState<Member | null>(null);
  const [formOpen, setFormOpen] = useState(initialAction === 'new');
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [formData, setFormData] = useState<Partial<Member>>({
    ...EMPTY_FORM,
    category: lockedCategory || 'Santri',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Import wizard
  const [importOpen, setImportOpen] = useState(initialAction === 'import');
  const [importRows, setImportRows] = useState<ImportRowValidation[]>([]);
  const [importing, setImporting] = useState(false);

  const effectiveCategory = lockedCategory || categoryFilter;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = members.filter((m) => {
      if (effectiveCategory !== 'Semua' && m.category !== effectiveCategory) return false;
      if (statusFilter !== 'Semua' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        getMemberClassOrRole(m).toLowerCase().includes(q) ||
        m.whatsapp.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName));
    }
    if (sortBy === 'code') {
      return [...list].sort((a, b) => a.memberCode.localeCompare(b.memberCode));
    }
    return list;
  }, [members, effectiveCategory, statusFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice((currentPage - 1) * perPage, currentPage * perPage);

  const openCreateForm = () => {
    setEditingMember(null);
    setFormData({ ...EMPTY_FORM, category: lockedCategory || 'Santri' });
    setFormErrors({});
    setFormOpen(true);
  };

  const openEditForm = (member: Member) => {
    setEditingMember(member);
    setFormData({ ...member });
    setFormErrors({});
    setFormOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setFormData((prev) => ({ ...prev, photoUrl: dataUrl }));
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengunggah foto.');
    }
  };

  const handleSaveForm = async (openCardAfter: boolean) => {
    setSaving(true);
    setFormErrors({});
    try {
      let saved: Member;
      if (editingMember) {
        const res = await api.updateMember(editingMember.id, formData);
        saved = res.member;
        onNotify('success', `Data anggota ${saved.fullName} berhasil diperbarui.`);
      } else {
        const res = await api.createMember(formData);
        saved = res.member;
        onNotify('success', `Anggota ${saved.fullName} (${saved.memberCode}) berhasil disimpan.`);
      }
      await onRefresh();
      setFormOpen(false);
      if (openCardAfter) {
        onOpenGenerateCard(saved);
      }
    } catch (err: any) {
      if (err?.errors) setFormErrors(err.errors);
      onNotify('error', err?.message || 'Gagal menyimpan data anggota.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMemberActive = async (member: Member) => {
    const nextStatus: MemberStatus = member.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    try {
      await api.updateMember(member.id, { status: nextStatus });
      await onRefresh();
      onNotify('success', `Status ${member.fullName} diubah menjadi ${nextStatus}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengubah status anggota.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteMember(deleteTarget.id);
      await onRefresh();
      onNotify('success', `Data anggota ${deleteTarget.fullName} telah dihapus.`);
      setDeleteTarget(null);
      if (detailMember?.id === deleteTarget.id) setDetailMember(null);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menghapus anggota.');
    } finally {
      setDeleting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rawRows = await parseSpreadsheetFile(file);
      if (rawRows.length === 0) {
        onNotify('error', 'File kosong atau tidak memiliki baris data.');
        return;
      }
      const validated = validateImportRows(rawRows, members, settings.categories);
      setImportRows(validated);
    } catch {
      onNotify('error', 'Gagal membaca file Excel/CSV. Pastikan format file valid.');
    }
  };

  const handleConfirmImport = async () => {
    const validPayload = importRows.filter((r) => r.valid).map((r) => r.data);
    if (validPayload.length === 0) {
      onNotify('error', 'Tidak ada baris valid untuk disimpan.');
      return;
    }
    setImporting(true);
    try {
      const res = await api.importMembers(validPayload);
      await onRefresh();
      onNotify('success', `${res.importedCount} data anggota berhasil diimpor ke database.`);
      setImportOpen(false);
      setImportRows([]);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengimpor data anggota.');
    } finally {
      setImporting(false);
    }
  };

  const headingTitle = lockedCategory ? `Data ${lockedCategory}` : 'Manajemen Anggota';

  return (
    <div className="space-y-6">
      {/* Header & primary action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF5F0]">{headingTitle}</h1>
          <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-0.5 tabular-nums">
            Menampilkan {filtered.length} dari {members.length} anggota terdaftar
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canPerformAction(role, 'create_member') && (
            <button
              type="button"
              onClick={() => {
                setImportRows([]);
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Excel
            </button>
          )}
          <button
            type="button"
            onClick={() => exportMembersToExcel(filtered)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#176B45] dark:text-emerald-400" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => exportMembersToPdf(filtered, settings.name)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-[#1C2E45] dark:text-sky-300" />
            Export PDF
          </button>
          {canPerformAction(role, 'create_member') && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              Tambah Anggota
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#718078] dark:text-[#93B0A1] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama lengkap, nomor ID, kelas/jabatan, atau WhatsApp..."
            aria-label="Cari anggota"
            className="w-full pl-10 pr-3.5 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg focus:border-[#176B45] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!lockedCategory && (
            <select
              aria-label="Filter kategori"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm bg-white dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg text-[#26352D] dark:text-[#ECF5F0]"
            >
              <option value="Semua">Semua Kategori</option>
              {settings.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Filter status anggota"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm bg-white dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg text-[#26352D] dark:text-[#ECF5F0]"
          >
            <option value="Semua">Semua Status</option>
            <option value="Aktif">Aktif</option>
            <option value="Nonaktif">Nonaktif</option>
            <option value="Lulus">Lulus</option>
            <option value="Mengundurkan diri">Mengundurkan diri</option>
          </select>
          <button
            type="button"
            onClick={() =>
              setSortBy((prev) => (prev === 'newest' ? 'name' : prev === 'name' ? 'code' : 'newest'))
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#26352D] dark:text-[#ECF5F0] bg-[#FAF9F2] dark:bg-[#13291F] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            Urutkan: {sortBy === 'newest' ? 'Terbaru' : sortBy === 'name' ? 'Nama A-Z' : 'Nomor ID'}
          </button>
        </div>
      </div>

      {/* Desktop Data Table */}
      <div className="hidden md:block bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3EAE3] dark:border-emerald-900/50 bg-[#FAF9F2] dark:bg-[#12261C] text-xs font-semibold text-[#718078] dark:text-[#93B0A1]">
                <th className="py-3 px-4">Nomor ID</th>
                <th className="py-3 px-4">Anggota</th>
                <th className="py-3 px-4">Kategori &amp; Kelas/Jabatan</th>
                <th className="py-3 px-4">WhatsApp</th>
                <th className="py-3 px-4">Bergabung</th>
                <th className="py-3 px-4">Status Anggota</th>
                <th className="py-3 px-4">Status Kartu</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40 text-sm">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#718078] dark:text-[#93B0A1]">
                    Tidak ada data anggota yang sesuai pencarian.
                  </td>
                </tr>
              ) : (
                paginated.map((m) => (
                  <tr key={m.id} className="hover:bg-[#FAF9F2]/70 dark:hover:bg-[#13291F]/60">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#12452F] dark:text-emerald-300 tabular-nums whitespace-nowrap">
                      {m.memberCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#E5F2E9] dark:bg-emerald-950/70 overflow-hidden shrink-0 flex items-center justify-center">
                          {m.photoUrl ? (
                            <img
                              src={m.photoUrl}
                              alt={m.fullName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-bold text-[#176B45] dark:text-emerald-300">
                              {m.fullName.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <span className="font-semibold text-[#26352D] dark:text-[#ECF5F0]">{m.fullName}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-semibold text-[#176B45] dark:text-emerald-400">{m.category}</div>
                      <div className="text-xs text-[#718078] dark:text-[#93B0A1]">{getMemberClassOrRole(m)}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#26352D] dark:text-[#ECF5F0] tabular-nums whitespace-nowrap">
                      {m.whatsapp || '-'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#718078] dark:text-[#93B0A1] tabular-nums whitespace-nowrap">
                      {formatIndonesianDate(m.joinDate)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          m.status === 'Aktif'
                            ? 'text-[#176B45] dark:text-emerald-400'
                            : m.status === 'Lulus'
                            ? 'text-[#1C2E45] dark:text-sky-300'
                            : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          m.cardStatus === 'Aktif'
                            ? 'font-semibold text-[#176B45] dark:text-emerald-400'
                            : m.cardStatus === 'Menunggu Verifikasi'
                            ? 'font-semibold text-amber-700 dark:text-amber-300'
                            : m.cardStatus
                            ? 'font-semibold text-red-700 dark:text-red-400'
                            : 'text-[#718078] dark:text-[#93B0A1]'
                        }
                      >
                        {m.cardStatus || 'Belum Terbit'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailMember(m)}
                          aria-label={`Detail ${m.fullName}`}
                          title="Detail anggota"
                          className="p-1.5 rounded-lg text-[#718078] dark:text-[#93B0A1] hover:text-[#12452F] dark:hover:text-emerald-300 hover:bg-[#E5F2E9] dark:hover:bg-emerald-950/60"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canPerformAction(role, 'edit_member') && (
                          <button
                            type="button"
                            onClick={() => openEditForm(m)}
                            aria-label={`Edit ${m.fullName}`}
                            title="Edit anggota"
                            className="p-1.5 rounded-lg text-[#718078] dark:text-[#93B0A1] hover:text-[#12452F] dark:hover:text-emerald-300 hover:bg-[#E5F2E9] dark:hover:bg-emerald-950/60"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {canPerformAction(role, 'manage_cards') && (
                          <button
                            type="button"
                            onClick={() => onOpenGenerateCard(m)}
                            aria-label={`Buat kartu ${m.fullName}`}
                            title="Buat / Kelola kartu"
                            className="p-1.5 rounded-lg text-[#176B45] dark:text-emerald-400 hover:bg-[#E5F2E9] dark:hover:bg-emerald-950/60"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                        )}
                        {canPerformAction(role, 'delete_member') && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(m)}
                            aria-label={`Hapus ${m.fullName}`}
                            title="Hapus anggota"
                            className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#E3EAE3] dark:border-emerald-900/50 bg-[#FAF9F2] dark:bg-[#12261C] flex items-center justify-between text-xs text-[#718078] dark:text-[#93B0A1]">
          <span className="tabular-nums">
            Halaman {currentPage} dari {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="md:hidden space-y-3">
        {paginated.length === 0 ? (
          <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-8 text-center text-sm text-[#718078] dark:text-[#93B0A1]">
            Tidak ada data anggota yang sesuai.
          </div>
        ) : (
          paginated.map((m) => (
            <div key={m.id} className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-[#E5F2E9] dark:bg-emerald-950/70 overflow-hidden shrink-0 flex items-center justify-center">
                  {m.photoUrl ? (
                    <img src={m.photoUrl} alt={m.fullName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-[#176B45] dark:text-emerald-300">{m.fullName.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#26352D] dark:text-[#ECF5F0] truncate">{m.fullName}</div>
                  <div className="text-xs font-mono text-[#12452F] dark:text-emerald-300">{m.memberCode}</div>
                  <div className="text-xs text-[#718078] dark:text-[#93B0A1]">
                    {m.category} · {getMemberClassOrRole(m)}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-[#E3EAE3] dark:border-emerald-900/40">
                <span className="text-[#718078] dark:text-[#93B0A1]">
                  Anggota: <strong className="text-[#26352D] dark:text-[#ECF5F0]">{m.status}</strong> · Kartu:{' '}
                  <strong className="text-[#176B45] dark:text-emerald-400">{m.cardStatus || 'Belum Terbit'}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailMember(m)}
                  className="flex-1 py-2 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg text-[#26352D] dark:text-[#ECF5F0]"
                >
                  Detail
                </button>
                <button
                  type="button"
                  onClick={() => onOpenGenerateCard(m)}
                  className="flex-1 py-2 text-xs font-semibold bg-[#12452F] dark:bg-emerald-600 text-white rounded-lg"
                >
                  Kartu
                </button>
                {canPerformAction(role, 'edit_member') && (
                  <button
                    type="button"
                    onClick={() => openEditForm(m)}
                    aria-label={`Edit ${m.fullName}`}
                    className="p-2 border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg text-[#26352D] dark:text-[#ECF5F0]"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-[#718078] dark:text-[#93B0A1]">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span className="tabular-nums">Hal. {currentPage}/{totalPages}</span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        )}
      </div>

      {/* Member Detail Slide-over Modal */}
      {detailMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-member-title"
          className="fixed inset-0 z-50 flex justify-end bg-[#12452F]/40 backdrop-blur-[2px]"
        >
          <div className="bg-white dark:bg-[#0D1E16] w-full max-w-lg h-full overflow-y-auto p-6 shadow-2xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
                <h2 id="detail-member-title" className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">
                  Detail Anggota
                </h2>
                <button
                  type="button"
                  onClick={() => setDetailMember(null)}
                  aria-label="Tutup detail anggota"
                  className="p-1.5 rounded-lg text-[#718078] dark:text-[#93B0A1] hover:text-[#26352D] dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-5 flex items-center gap-4">
                <div className="w-20 h-24 rounded-xl bg-[#E5F2E9] dark:bg-emerald-950/70 overflow-hidden shrink-0 flex items-center justify-center border border-[#E3EAE3] dark:border-emerald-900/60">
                  {detailMember.photoUrl ? (
                    <img
                      src={detailMember.photoUrl}
                      alt={detailMember.fullName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-[#176B45] dark:text-emerald-300">
                      {detailMember.fullName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#176B45] dark:text-emerald-400">{detailMember.category}</div>
                  <h3 className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">{detailMember.fullName}</h3>
                  <div className="text-sm font-mono font-semibold text-[#12452F] dark:text-emerald-300 mt-0.5">
                    {detailMember.memberCode}
                  </div>
                  <div className="text-xs text-[#718078] dark:text-[#93B0A1] mt-1">
                    Status: {detailMember.status} · Kartu: {detailMember.cardStatus || 'Belum Terbit'}
                  </div>
                </div>
              </div>

              <dl className="mt-6 divide-y divide-[#E3EAE3] dark:divide-emerald-900/40 text-sm">
                {[
                  ['Jenis Kelamin', detailMember.gender],
                  ['Tempat, Tanggal Lahir', `${detailMember.birthPlace || '-'}, ${formatIndonesianDate(detailMember.birthDate)}`],
                  ['Nomor WhatsApp', detailMember.whatsapp || '-'],
                  ['Email', detailMember.email || '-'],
                  ['Alamat', detailMember.address || '-'],
                  ...(detailMember.category === 'Santri'
                    ? [
                        ['Kelas', detailMember.className || '-'],
                        ['Tahun Masuk', detailMember.entryYear || '-'],
                        ['Nama Wali', detailMember.guardianName || '-'],
                        ['WhatsApp Wali', detailMember.guardianWhatsapp || '-'],
                      ]
                    : detailMember.category === 'Pengajar'
                    ? [
                        ['Jabatan', detailMember.position || '-'],
                        ['Bidang Pengajaran', detailMember.teachingField || '-'],
                        ['Tahun Bergabung', detailMember.entryYear || '-'],
                        ['Status Pengajar', detailMember.teacherStatus || '-'],
                      ]
                    : [
                        ['Jabatan', detailMember.position || '-'],
                        ['Divisi', detailMember.division || '-'],
                        ['Masa Tugas', detailMember.servicePeriod || '-'],
                      ]),
                  ['Tanggal Bergabung', formatIndonesianDate(detailMember.joinDate)],
                  ['Catatan Admin', detailMember.adminNotes || '-'],
                ].map(([label, val]) => (
                  <div key={label} className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#718078] dark:text-[#93B0A1] shrink-0">{label}</dt>
                    <dd className="text-[#26352D] dark:text-[#ECF5F0] font-medium text-right">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-6 pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = detailMember;
                  setDetailMember(null);
                  onOpenGenerateCard(target);
                }}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#12452F] dark:bg-emerald-600 text-white text-sm font-semibold hover:bg-[#176B45] dark:hover:bg-emerald-500"
              >
                Buat / Kelola Kartu
              </button>
              {canPerformAction(role, 'edit_member') && (
                <button
                  type="button"
                  onClick={() => handleToggleMemberActive(detailMember)}
                  className="py-2.5 px-4 rounded-lg border border-[#E3EAE3] dark:border-emerald-900/60 text-sm font-semibold text-[#26352D] dark:text-[#ECF5F0] hover:bg-[#FAF9F2] dark:hover:bg-[#13291F]"
                >
                  {detailMember.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Dynamic Member Form Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-form-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <div>
                <h2 id="member-form-title" className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">
                  {editingMember ? 'Edit Data Anggota' : 'Tambah Anggota Baru'}
                </h2>
                <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                  {editingMember
                    ? `Nomor ID: ${editingMember.memberCode}`
                    : `Nomor ID otomatis mengikuti format ${settings.memberIdFormat}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup form anggota"
                className="p-1.5 text-[#718078] dark:text-[#93B0A1] hover:text-[#26352D] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveForm(false);
              }}
              className="mt-5 space-y-6"
            >
              {/* A. Data Umum */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#176B45] dark:text-emerald-400 mb-3">
                  A. Data Umum
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="m-category" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Kategori Anggota *
                    </label>
                    <select
                      id="m-category"
                      value={formData.category || 'Santri'}
                      onChange={(e) => setFormData((p) => ({ ...p, category: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                    >
                      {settings.categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="m-fullname" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Nama Lengkap *
                    </label>
                    <input
                      id="m-fullname"
                      type="text"
                      required
                      value={formData.fullName || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, fullName: e.target.value }))}
                      placeholder="Nama lengkap sesuai akta/KTP"
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                    {formErrors.fullName && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{formErrors.fullName}</p>}
                  </div>
                  <div>
                    <label htmlFor="m-gender" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Jenis Kelamin
                    </label>
                    <select
                      id="m-gender"
                      value={formData.gender || 'Laki-laki'}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, gender: e.target.value as Member['gender'] }))
                      }
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                    >
                      <option value="Laki-laki">Laki-laki</option>
                      <option value="Perempuan">Perempuan</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="m-photo" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Foto Profil (PNG/JPG/WEBP maks 2MB)
                    </label>
                    <input
                      id="m-photo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoUpload}
                      className="w-full text-xs text-[#718078] dark:text-[#93B0A1] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#E5F2E9] dark:file:bg-emerald-950/70 file:text-[#12452F] dark:file:text-emerald-200 file:font-semibold"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-birthplace" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Tempat Lahir
                    </label>
                    <input
                      id="m-birthplace"
                      type="text"
                      value={formData.birthPlace || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, birthPlace: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-birthdate" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Tanggal Lahir
                    </label>
                    <input
                      id="m-birthdate"
                      type="date"
                      value={formData.birthDate || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, birthDate: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-wa" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Nomor WhatsApp
                    </label>
                    <input
                      id="m-wa"
                      type="tel"
                      value={formData.whatsapp || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, whatsapp: e.target.value }))}
                      placeholder="0812xxxxxxxx"
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                    {formErrors.whatsapp && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{formErrors.whatsapp}</p>}
                  </div>
                  <div>
                    <label htmlFor="m-email" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Email (Opsional)
                    </label>
                    <input
                      id="m-email"
                      type="email"
                      value={formData.email || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                    {formErrors.email && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{formErrors.email}</p>}
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="m-address" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Alamat Lengkap
                    </label>
                    <textarea
                      id="m-address"
                      rows={2}
                      value={formData.address || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, address: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Section B/C/D */}
              {formData.category === 'Santri' && (
                <div className="pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#176B45] dark:text-emerald-400 mb-3">
                    B. Data Khusus Santri
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="m-class" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Kelas / Halaqah *
                      </label>
                      <input
                        id="m-class"
                        type="text"
                        required
                        value={formData.className || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, className: e.target.value }))}
                        placeholder="Tahfidz Juz 30 (Reguler)"
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-entry" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Tahun Masuk
                      </label>
                      <input
                        id="m-entry"
                        type="text"
                        value={formData.entryYear || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, entryYear: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-guardian" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Nama Wali
                      </label>
                      <input
                        id="m-guardian"
                        type="text"
                        value={formData.guardianName || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, guardianName: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-guardian-wa" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Nomor WhatsApp Wali
                      </label>
                      <input
                        id="m-guardian-wa"
                        type="tel"
                        value={formData.guardianWhatsapp || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, guardianWhatsapp: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {formData.category === 'Pengajar' && (
                <div className="pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#176B45] dark:text-emerald-400 mb-3">
                    C. Data Khusus Pengajar
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="m-pos" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Jabatan *
                      </label>
                      <input
                        id="m-pos"
                        type="text"
                        required
                        value={formData.position || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, position: e.target.value }))}
                        placeholder="Pengajar Tahfidz / Koordinator"
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-field" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Bidang Pengajaran
                      </label>
                      <input
                        id="m-field"
                        type="text"
                        value={formData.teachingField || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, teachingField: e.target.value }))}
                        placeholder="Tahfidz Al-Quran & Tajwid"
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-pgr-year" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Tahun Bergabung
                      </label>
                      <input
                        id="m-pgr-year"
                        type="text"
                        value={formData.entryYear || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, entryYear: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-pgr-status" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Status Pengajar
                      </label>
                      <select
                        id="m-pgr-status"
                        value={formData.teacherStatus || 'Tetap'}
                        onChange={(e) => setFormData((p) => ({ ...p, teacherStatus: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                      >
                        <option value="Tetap">Tetap</option>
                        <option value="Kontrak">Kontrak</option>
                        <option value="Pengabdian">Pengabdian</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {formData.category !== 'Santri' && formData.category !== 'Pengajar' && (
                <div className="pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#176B45] dark:text-emerald-400 mb-3">
                    D. Data Khusus Pengurus / Kategori Lain
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="m-prs-pos" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Jabatan *
                      </label>
                      <input
                        id="m-prs-pos"
                        type="text"
                        required
                        value={formData.position || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, position: e.target.value }))}
                        placeholder="Sekretaris / Bendahara"
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-prs-div" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Divisi
                      </label>
                      <input
                        id="m-prs-div"
                        type="text"
                        value={formData.division || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, division: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-prs-year" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Tahun Mulai Bertugas
                      </label>
                      <input
                        id="m-prs-year"
                        type="text"
                        value={formData.entryYear || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, entryYear: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-prs-period" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Masa Tugas
                      </label>
                      <input
                        id="m-prs-period"
                        type="text"
                        value={formData.servicePeriod || ''}
                        onChange={(e) => setFormData((p) => ({ ...p, servicePeriod: e.target.value }))}
                        placeholder="2025–2028"
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* E. Informasi Tambahan */}
              <div className="pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#176B45] dark:text-emerald-400 mb-3">
                  E. Informasi Tambahan
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="m-join" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Tanggal Bergabung
                    </label>
                    <input
                      id="m-join"
                      type="date"
                      value={formData.joinDate || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, joinDate: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-status" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Status Anggota
                    </label>
                    <select
                      id="m-status"
                      value={formData.status || 'Aktif'}
                      onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value as MemberStatus }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Nonaktif">Nonaktif</option>
                      <option value="Lulus">Lulus</option>
                      <option value="Mengundurkan diri">Mengundurkan diri</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="m-notes" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Catatan Admin
                    </label>
                    <textarea
                      id="m-notes"
                      rows={2}
                      value={formData.adminNotes || ''}
                      onChange={(e) => setFormData((p) => ({ ...p, adminNotes: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#26352D] dark:text-[#ECF5F0] bg-[#FAF9F2] dark:bg-[#13291F] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg hover:bg-[#d5eadb] dark:hover:bg-emerald-900/70 disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
                {canPerformAction(role, 'manage_cards') && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveForm(true)}
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-50"
                  >
                    Simpan &amp; Buat Kartu
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Excel / CSV Wizard Modal */}
      {importOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-3xl w-full max-h-[88vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <div>
                <h2 id="import-modal-title" className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">
                  Import Anggota dari Excel / CSV
                </h2>
                <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                  Setiap baris divalidasi kolom dan duplikasinya sebelum disimpan ke database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Tutup dialog import"
                className="p-1.5 text-[#718078] dark:text-[#93B0A1] hover:text-[#26352D] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#FAF9F2] dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                aria-label="Pilih file Excel atau CSV"
                onChange={handleImportFile}
                className="text-xs text-[#26352D] dark:text-[#ECF5F0] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[#12452F] dark:file:bg-emerald-600 file:text-white file:font-semibold"
              />
              <button
                type="button"
                onClick={downloadImportTemplateCsv}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B45] dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Template Excel
              </button>
            </div>

            {importRows.length > 0 && (
              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span className="font-semibold text-[#26352D] dark:text-[#ECF5F0] tabular-nums">
                    Total baris: {importRows.length}
                  </span>
                  <span className="font-semibold text-[#176B45] dark:text-emerald-400 tabular-nums">
                    Siap impor: {importRows.filter((r) => r.valid).length}
                  </span>
                  <span className="font-semibold text-red-700 dark:text-red-400 tabular-nums">
                    Error / Duplikat: {importRows.filter((r) => !r.valid).length}
                  </span>
                </div>

                <div className="border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl overflow-x-auto max-h-72">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#FAF9F2] dark:bg-[#12261C] border-b border-[#E3EAE3] dark:border-emerald-900/50 text-[#718078] dark:text-[#93B0A1]">
                      <tr>
                        <th className="py-2 px-3">Baris</th>
                        <th className="py-2 px-3">Nama</th>
                        <th className="py-2 px-3">Kategori</th>
                        <th className="py-2 px-3">WhatsApp</th>
                        <th className="py-2 px-3">Hasil Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
                      {importRows.map((row) => (
                        <tr key={row.rowIndex} className={row.valid ? '' : 'bg-red-50/50 dark:bg-red-950/30'}>
                          <td className="py-2 px-3 font-mono tabular-nums text-[#26352D] dark:text-[#ECF5F0]">{row.rowIndex}</td>
                          <td className="py-2 px-3 font-medium text-[#26352D] dark:text-[#ECF5F0]">{row.data.fullName || '-'}</td>
                          <td className="py-2 px-3 text-[#26352D] dark:text-[#ECF5F0]">{row.data.category}</td>
                          <td className="py-2 px-3 font-mono text-[#26352D] dark:text-[#ECF5F0]">{row.data.whatsapp || '-'}</td>
                          <td className="py-2 px-3">
                            {row.valid ? (
                              <span className="text-[#176B45] dark:text-emerald-400 font-semibold">Valid</span>
                            ) : (
                              <span className="text-red-700 dark:text-red-400">{row.errors.join(' ')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 text-sm font-medium bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || importRows.filter((r) => r.valid).length === 0}
                onClick={handleConfirmImport}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-40"
              >
                {importing
                  ? 'Mengimpor...'
                  : `Konfirmasi Import (${importRows.filter((r) => r.valid).length} Baris Valid)`}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Anggota?"
        description={`Data "${deleteTarget?.fullName}" (${deleteTarget?.memberCode}) beserta kartu identitas terkait akan dihapus permanen.`}
        confirmLabel="Hapus Permanen"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
