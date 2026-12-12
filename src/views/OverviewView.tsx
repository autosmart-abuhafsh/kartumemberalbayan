import React from 'react';
import {
  CreditCard,
  Palette,
  Printer,
  Upload,
  UserPlus,
  ArrowUpRight,
} from 'lucide-react';
import type { ActivityLog, DashboardMetrics, Member, UserRole } from '../types';
import { canPerformAction, formatIndonesianDate, getMemberClassOrRole } from '../utils/domain';

interface OverviewViewProps {
  adminName: string;
  role: UserRole;
  metrics: DashboardMetrics | null;
  recentMembers: Member[];
  recentActivity: ActivityLog[];
  pendingChangeRequests: number;
  loading: boolean;
  onNavigate: (section: string, action?: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  adminName,
  role,
  metrics,
  recentMembers,
  recentActivity,
  pendingChangeRequests,
  loading,
  onNavigate,
}) => {
  if (loading || !metrics) {
    return (
      <div className="space-y-6">
        <div className="h-20 rounded-xl bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/50 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/50 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const statCards = [
    { label: 'Total Anggota', value: metrics.totalMembers, sub: 'Seluruh kategori terdaftar', accentClass: 'text-[#12452F] dark:text-emerald-400' },
    { label: 'Total Santri', value: metrics.totalSantri, sub: 'Peserta didik tahfidz', accentClass: 'text-[#176B45] dark:text-emerald-300' },
    { label: 'Total Pengajar', value: metrics.totalPengajar, sub: 'Asatidz & pembimbing', accentClass: 'text-[#176B45] dark:text-emerald-300' },
    { label: 'Total Pengurus', value: metrics.totalPengurus, sub: 'Struktur lembaga', accentClass: 'text-[#1C2E45] dark:text-sky-300' },
    { label: 'Kartu Aktif', value: metrics.activeCards, sub: 'Terverifikasi & berlaku', accentClass: 'text-[#176B45] dark:text-emerald-400' },
    { label: 'Belum Diterbitkan', value: metrics.unissuedMembers, sub: 'Anggota belum berkartu', accentClass: 'text-[#A88438] dark:text-[#E2C27A]' },
    { label: 'Menunggu Verifikasi', value: metrics.pendingCards, sub: 'Draft & antrean sah', accentClass: 'text-amber-600 dark:text-amber-400' },
    { label: 'Kartu Nonaktif', value: metrics.inactiveCards, sub: 'Nonaktif / kadaluarsa / dicabut', accentClass: 'text-red-600 dark:text-red-400' },
  ];

  const maxGrowth = Math.max(1, ...metrics.monthlyGrowth.map((m) => m.cumulative));

  const quickActions = [
    {
      label: 'Tambah Anggota',
      desc: 'Daftarkan santri, pengajar, atau pengurus',
      icon: UserPlus,
      show: canPerformAction(role, 'create_member'),
      onClick: () => onNavigate('members', 'new'),
    },
    {
      label: 'Buat Kartu',
      desc: 'Generate kartu identitas digital',
      icon: CreditCard,
      show: canPerformAction(role, 'manage_cards'),
      onClick: () => onNavigate('cards', 'generate'),
    },
    {
      label: 'Custom Desain',
      desc: 'Edit template kartu dua sisi',
      icon: Palette,
      show: canPerformAction(role, 'design_cards'),
      onClick: () => onNavigate('designer'),
    },
    {
      label: 'Cetak Kartu',
      desc: 'Cetak satuan CR80 atau lembar A4',
      icon: Printer,
      show: canPerformAction(role, 'manage_cards'),
      onClick: () => onNavigate('cards', 'print'),
    },
    {
      label: 'Import Data',
      desc: 'Unggah data massal Excel / CSV',
      icon: Upload,
      show: canPerformAction(role, 'create_member'),
      onClick: () => onNavigate('members', 'import'),
    },
  ].filter((q) => q.show);

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E3EAE3] dark:border-emerald-900/50">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#26352D] dark:text-[#ECF5F0] tracking-tight">
            Assalamu&apos;alaikum, {adminName}.
          </h1>
          <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-1">
            Selamat datang di pusat manajemen identitas TPQ Tahfidz Al Bayan.
          </p>
        </div>
        {pendingChangeRequests > 0 && canPerformAction(role, 'edit_member') && (
          <button
            type="button"
            onClick={() => onNavigate('settings', 'requests')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E5F2E9] dark:bg-emerald-950/70 text-[#12452F] dark:text-emerald-200 border border-transparent dark:border-emerald-800/60 text-sm font-semibold hover:bg-[#d6ebd9] dark:hover:bg-emerald-900/70 whitespace-nowrap self-start md:self-auto"
          >
            {pendingChangeRequests} pengajuan perubahan data anggota
            <ArrowUpRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 8 Main KPI Metrics (2 cols mobile, 4 cols desktop) */}
      <section aria-label="Ringkasan statistik">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {statCards.map((item) => (
            <div
              key={item.label}
              className="bg-white/95 dark:bg-[#0D1E16]/90 backdrop-blur-sm border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 flex flex-col justify-between transition-colors"
            >
              <span className="text-xs font-medium text-[#718078] dark:text-[#93B0A1]">{item.label}</span>
              <div className={`text-2xl sm:text-[28px] font-bold mt-1.5 tabular-nums tracking-tight ${item.accentClass}`}>
                {item.value}
              </div>
              <span className="text-xs text-[#718078] dark:text-[#93B0A1] mt-1 truncate">{item.sub}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Actions Bar */}
      <section aria-label="Aksi cepat">
        <h2 className="text-sm font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-3">Aksi Cepat</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.label}
                type="button"
                onClick={qa.onClick}
                className="text-left bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 hover:border-[#176B45] dark:hover:border-emerald-500 hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] group transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#E5F2E9] dark:bg-emerald-950/70 text-[#176B45] dark:text-emerald-300 flex items-center justify-center group-hover:bg-[#12452F] dark:group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="mt-3 text-sm font-semibold text-[#26352D] dark:text-[#ECF5F0]">{qa.label}</div>
                <div className="mt-0.5 text-xs text-[#718078] dark:text-[#93B0A1] leading-snug">{qa.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Analytics Row: Member Growth + Category Distribution + Card Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Growth chart */}
        <div className="lg:col-span-2 bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Pertumbuhan Anggota</h2>
              <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                Akumulasi pendaftaran anggota berdasarkan bulan bergabung
              </p>
            </div>
            <span className="text-xs font-mono text-[#176B45] dark:text-emerald-400 tabular-nums">
              Total {metrics.totalMembers}
            </span>
          </div>

          {metrics.monthlyGrowth.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#718078] dark:text-[#93B0A1]">Belum ada data pertumbuhan.</div>
          ) : (
            <div className="h-52 flex items-end gap-2 sm:gap-5 pt-4">
              {metrics.monthlyGrowth.map((pt) => {
                const heightPct = Math.max(12, Math.round((pt.cumulative / maxGrowth) * 100));
                return (
                  <div key={pt.month} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <span className="text-xs font-mono font-semibold text-[#12452F] dark:text-emerald-300 tabular-nums">
                      {pt.cumulative}
                    </span>
                    <div className="w-full max-w-[54px] bg-[#E5F2E9] dark:bg-emerald-950/60 rounded-t-lg overflow-hidden flex items-end h-36">
                      <div
                        className="w-full bg-[#176B45] dark:bg-emerald-500 rounded-t-lg transition-all"
                        style={{ height: `${heightPct}%` }}
                        title={`${pt.month}: +${pt.count} baru, total ${pt.cumulative}`}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-[#718078] dark:text-[#93B0A1] tabular-nums">{pt.month}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Distribution & Card Issuance Summary */}
        <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Distribusi Kategori</h2>
            <div className="mt-4 space-y-3.5">
              {metrics.categoryBreakdown.map((cat) => (
                <div key={cat.category}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#26352D] dark:text-[#ECF5F0]">{cat.category}</span>
                    <span className="text-[#718078] dark:text-[#93B0A1] tabular-nums">
                      {cat.count} orang · {cat.percentage}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#E5F2E9] dark:bg-emerald-950/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#12452F] dark:bg-emerald-500"
                      style={{ width: `${cat.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-5 border-t border-[#E3EAE3] dark:border-emerald-900/50">
            <h3 className="text-sm font-bold text-[#26352D] dark:text-[#ECF5F0] mb-3">Status Penerbitan Kartu</h3>
            <div className="space-y-2 text-xs">
              {metrics.cardStatusBreakdown
                .filter((s) => s.count > 0 || s.status === 'Aktif' || s.status === 'Menunggu Verifikasi')
                .map((s) => (
                  <div key={s.status} className="flex items-center justify-between py-1">
                    <span className="text-[#718078] dark:text-[#93B0A1]">{s.status}</span>
                    <span className="font-mono font-semibold text-[#26352D] dark:text-[#ECF5F0] tabular-nums">{s.count}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Members + Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Anggota Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="text-xs font-semibold text-[#176B45] dark:text-emerald-400 hover:underline"
            >
              Lihat semua
            </button>
          </div>
          <div className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
            {recentMembers.map((m) => (
              <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#E5F2E9] dark:bg-emerald-950/60 overflow-hidden shrink-0 flex items-center justify-center">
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
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#26352D] dark:text-[#ECF5F0] truncate">{m.fullName}</div>
                    <div className="text-xs text-[#718078] dark:text-[#93B0A1] truncate">
                      {m.category} · {getMemberClassOrRole(m)}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono text-[#12452F] dark:text-emerald-300 tabular-nums">{m.memberCode}</div>
                  <div className="text-[11px] text-[#718078] dark:text-[#93B0A1] mt-0.5">{m.cardStatus || 'Belum berkartu'}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Aktivitas Pengelola</h2>
            <span className="text-xs text-[#718078] dark:text-[#93B0A1]">Riwayat terbaru</span>
          </div>
          <div className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
            {recentActivity.slice(0, 6).map((log) => (
              <div key={log.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm text-[#26352D] dark:text-[#ECF5F0] leading-snug">{log.detail}</div>
                  <div className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                    {log.actorName} · {log.action}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[#718078] dark:text-[#93B0A1] whitespace-nowrap shrink-0 tabular-nums">
                  {formatIndonesianDate(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
