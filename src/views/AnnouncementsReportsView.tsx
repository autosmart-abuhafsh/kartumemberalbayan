import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Megaphone, Pin, Plus, Trash2 } from 'lucide-react';
import { api } from '../api';
import type {
  ActivityLog,
  Announcement,
  DashboardMetrics,
  InstitutionSettings,
  Member,
  MemberCard,
  UserRole,
} from '../types';
import {
  exportCardsReportExcel,
  exportMembersToExcel,
  exportMembersToPdf,
} from '../utils/cardRenderer';
import { canPerformAction, formatIndonesianDate } from '../utils/domain';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  settings: InstitutionSettings;
  role: UserRole;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({
  announcements,
  settings,
  role,
  onRefresh,
  onNotify,
}) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [targetCategory, setTargetCategory] = useState('Semua');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createAnnouncement({ title, content, targetCategory, isPinned });
      setTitle('');
      setContent('');
      setIsPinned(false);
      await onRefresh();
      onNotify('success', 'Pengumuman baru berhasil diterbitkan ke Portal Anggota.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menerbitkan pengumuman.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteAnnouncement(id);
      await onRefresh();
      onNotify('success', 'Pengumuman dihapus.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menghapus pengumuman.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF5F0]">Pengumuman Lembaga</h1>
        <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-0.5">
          Informasi resmi TPQ Tahfidz Al Bayan yang otomatis tampil pada dashboard Portal Anggota.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {canPerformAction(role, 'manage_announcements') && (
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#176B45] dark:text-emerald-400" />
              Buat Pengumuman Baru
            </h2>
            <div>
              <label htmlFor="ann-title" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                Judul Pengumuman
              </label>
              <input
                id="ann-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Jadwal Munaqasyah Semester Genap"
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ann-target" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                Target Penerima
              </label>
              <select
                id="ann-target"
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
              >
                <option value="Semua">Semua Anggota</option>
                {settings.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    Khusus {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ann-body" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                Isi Pengumuman
              </label>
              <textarea
                id="ann-body"
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Tuliskan detail informasi secara jelas dan ringkas..."
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#26352D] dark:text-[#ECF5F0] cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="accent-[#176B45]"
              />
              Sematkan di bagian paling atas portal
            </label>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#12452F] dark:bg-emerald-600 text-white text-sm font-semibold hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Menerbitkan...' : 'Terbitkan Pengumuman'}
            </button>
          </form>
        )}

        <div className={`${canPerformAction(role, 'manage_announcements') ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
          {announcements.length === 0 ? (
            <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-10 text-center text-sm text-[#718078] dark:text-[#93B0A1]">
              Belum ada pengumuman diterbitkan.
            </div>
          ) : (
            announcements.map((ann) => (
              <div key={ann.id} className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#176B45] dark:text-emerald-400 font-semibold flex flex-wrap items-center gap-1.5">
                      {ann.isPinned && <Pin className="w-3.5 h-3.5 text-[#C5A45D]" />}
                      <span>Target: {ann.targetCategory}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#718078] dark:text-[#93B0A1] font-normal">
                        {formatIndonesianDate(ann.createdAt)} oleh {ann.createdBy}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0] mt-1">{ann.title}</h3>
                  </div>
                  {canPerformAction(role, 'manage_announcements') && (
                    <button
                      type="button"
                      onClick={() => handleDelete(ann.id)}
                      aria-label={`Hapus pengumuman ${ann.title}`}
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <p className="text-sm text-[#26352D]/85 dark:text-[#ECF5F0]/85 mt-2.5 leading-relaxed whitespace-pre-line">
                  {ann.content}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface ReportsViewProps {
  metrics: DashboardMetrics | null;
  members: Member[];
  cards: MemberCard[];
  settings: InstitutionSettings;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ metrics, members, cards, settings }) => {
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    api
      .getActivityLogs()
      .then((r) => setLogs(r.logs))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF5F0]">Laporan &amp; Rekapitulasi</h1>
          <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-0.5">
            Ekspor laporan resmi daftar anggota, status penerbitan kartu, dan jejak audit sistem.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportMembersToExcel(members, `Laporan_Anggota_${settings.name.replace(/\s+/g, '_')}.xlsx`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#176B45] dark:text-emerald-400" />
            Export Anggota (Excel)
          </button>
          <button
            type="button"
            onClick={() => exportCardsReportExcel(cards)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#C5A45D]" />
            Export Kartu (Excel)
          </button>
          <button
            type="button"
            onClick={() => exportMembersToPdf(members, settings.name)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            Export Laporan PDF
          </button>
        </div>
      </div>

      {metrics && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0] mb-4">Rekapitulasi Per Kategori</h2>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E3EAE3] dark:border-emerald-900/50 text-xs text-[#718078] dark:text-[#93B0A1]">
                <tr>
                  <th className="py-2">Kategori</th>
                  <th className="py-2 text-right">Jumlah</th>
                  <th className="py-2 text-right">Proporsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
                {metrics.categoryBreakdown.map((c) => (
                  <tr key={c.category}>
                    <td className="py-2.5 font-medium text-[#26352D] dark:text-[#ECF5F0]">{c.category}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#26352D] dark:text-[#ECF5F0]">{c.count}</td>
                    <td className="py-2.5 text-right font-mono text-[#176B45] dark:text-emerald-400 tabular-nums">{c.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0] mb-4">Rekapitulasi Status Kartu</h2>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E3EAE3] dark:border-emerald-900/50 text-xs text-[#718078] dark:text-[#93B0A1]">
                <tr>
                  <th className="py-2">Status Kartu</th>
                  <th className="py-2 text-right">Total Kartu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
                {metrics.cardStatusBreakdown.map((s) => (
                  <tr key={s.status}>
                    <td className="py-2.5 font-medium text-[#26352D] dark:text-[#ECF5F0]">{s.status}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#26352D] dark:text-[#ECF5F0]">{s.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Full Activity Audit Log */}
      <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
          <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Log Audit Aktivitas Admin</h2>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#FAF9F2] dark:bg-[#12261C] border-b border-[#E3EAE3] dark:border-emerald-900/50 text-[#718078] dark:text-[#93B0A1]">
              <tr>
                <th className="py-2.5 px-4">Tanggal</th>
                <th className="py-2.5 px-4">Pelaku</th>
                <th className="py-2.5 px-4">Aksi</th>
                <th className="py-2.5 px-4">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono text-[#718078] dark:text-[#93B0A1] tabular-nums whitespace-nowrap">
                    {formatIndonesianDate(l.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#26352D] dark:text-[#ECF5F0] whitespace-nowrap">
                    {l.actorName} ({l.actorRole})
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#176B45] dark:text-emerald-400">{l.action}</td>
                  <td className="py-2.5 px-4 text-[#26352D] dark:text-[#ECF5F0]">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
