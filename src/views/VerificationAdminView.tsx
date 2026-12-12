import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, QrCode, Search, ShieldCheck, ShieldX } from 'lucide-react';
import { api } from '../api';
import type { MemberCard, UserRole } from '../types';
import { buildVerificationUrl } from '../utils/cardRenderer';
import { canPerformAction, formatIndonesianDate } from '../utils/domain';

interface VerificationAdminViewProps {
  cards: MemberCard[];
  role: UserRole;
  onRefresh: () => Promise<void>;
  onOpenVerify: (token: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const VerificationAdminView: React.FC<VerificationAdminViewProps> = ({
  cards,
  role,
  onRefresh,
  onOpenVerify,
  onNotify,
}) => {
  const [lookupInput, setLookupInput] = useState('');
  const [logs, setLogs] = useState<
    Array<{
      id: string;
      token: string;
      result_status: string;
      verified_at: string;
      full_name?: string;
      member_code?: string;
      category?: string;
    }>
  >([]);

  const loadLogs = () => {
    api
      .getVerificationLogs()
      .then((res) => setLogs(res.logs))
      .catch(() => {});
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupInput.trim().split('/verify/').pop()?.trim() || '';
    if (!cleaned) return;
    // Also allow searching by memberCode
    const matchedCard = cards.find(
      (c) =>
        c.verificationToken.toLowerCase() === cleaned.toLowerCase() ||
        c.snapshot.memberCode.toLowerCase() === cleaned.toLowerCase()
    );
    onOpenVerify(matchedCard ? matchedCard.verificationToken : cleaned);
  };

  const handleQuickToggleStatus = async (card: MemberCard) => {
    const next = card.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    try {
      await api.updateCardStatus(card.id, next, `Perubahan cepat dari halaman Verifikasi menjadi ${next}`);
      await onRefresh();
      onNotify('success', `Kartu ${card.snapshot.fullName} diubah menjadi ${next}. Hasil scan QR langsung diperbarui.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengubah status kartu.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF5F0]">Verifikasi Identitas &amp; QR Code</h1>
        <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-0.5">
          Uji token verifikasi, pantau riwayat pemindaian QR, dan nonaktifkan kartu bermasalah secara instan.
        </p>
      </div>

      {/* Token Lookup Box */}
      <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5">
        <h2 className="text-sm font-bold text-[#26352D] dark:text-[#ECF5F0] mb-2">Periksa Keabsahan Kartu</h2>
        <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#718078] dark:text-[#93B0A1] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Masukkan Nomor ID Anggota (mis. ALB-STR-2026-001) atau Token QR..."
              aria-label="Cari token verifikasi"
              className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#12452F] dark:bg-emerald-600 text-white text-sm font-semibold hover:bg-[#176B45] dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            Buka Halaman Verifikasi
          </button>
        </form>
      </div>

      {/* Issued Tokens Control Table */}
      <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3EAE3] dark:border-emerald-900/50 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Daftar Token Kartu Aktif &amp; Nonaktif</h2>
          <span className="text-xs text-[#718078] dark:text-[#93B0A1] tabular-nums">{cards.length} kartu</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-[#FAF9F2] dark:bg-[#12261C] border-b border-[#E3EAE3] dark:border-emerald-900/50 text-xs font-semibold text-[#718078] dark:text-[#93B0A1]">
              <tr>
                <th className="py-3 px-4">Anggota</th>
                <th className="py-3 px-4">Token Verifikasi (Acak)</th>
                <th className="py-3 px-4">Status Kartu</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
              {cards.map((c) => (
                <tr key={c.id} className="hover:bg-[#FAF9F2]/60 dark:hover:bg-[#13291F]/60">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#26352D] dark:text-[#ECF5F0]">{c.snapshot.fullName}</div>
                    <div className="text-xs font-mono text-[#718078] dark:text-[#93B0A1]">{c.snapshot.memberCode}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#12452F] dark:text-emerald-300 whitespace-nowrap">
                    {c.verificationToken.slice(0, 12)}…{c.verificationToken.slice(-4)}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                    <span className={c.status === 'Aktif' ? 'text-[#176B45] dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(buildVerificationUrl(c.verificationToken));
                          onNotify('info', 'Tautan verifikasi disalin.');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Salin URL
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenVerify(c.verificationToken)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Cek QR
                      </button>
                      {canPerformAction(role, 'revoke_cards') && (
                        <button
                          type="button"
                          onClick={() => handleQuickToggleStatus(c)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ${
                            c.status === 'Aktif'
                              ? 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60'
                              : 'text-white bg-[#176B45] dark:bg-emerald-600'
                          }`}
                        >
                          {c.status === 'Aktif' ? (
                            <>
                              <ShieldX className="w-3.5 h-3.5" />
                              Nonaktifkan
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Aktifkan
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Log of Scans */}
      <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3EAE3] dark:border-emerald-900/50 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Riwayat Pemindaian QR Terbaru</h2>
          <button
            type="button"
            onClick={loadLogs}
            className="text-xs font-semibold text-[#176B45] dark:text-emerald-400 hover:underline"
          >
            Muat ulang
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#FAF9F2] dark:bg-[#12261C] border-b border-[#E3EAE3] dark:border-emerald-900/50 text-[#718078] dark:text-[#93B0A1]">
              <tr>
                <th className="py-2.5 px-4">Waktu Pindai</th>
                <th className="py-2.5 px-4">Anggota</th>
                <th className="py-2.5 px-4">Hasil Status</th>
                <th className="py-2.5 px-4">Token</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#718078] dark:text-[#93B0A1]">
                    Belum ada riwayat pemindaian QR.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono text-[#718078] dark:text-[#93B0A1] tabular-nums whitespace-nowrap">
                      {formatIndonesianDate(log.verified_at)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#26352D] dark:text-[#ECF5F0]">
                      {log.full_name ? `${log.full_name} (${log.member_code})` : 'Token tidak dikenal'}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">
                      <span className={log.result_status === 'ACTIVE' ? 'text-[#176B45] dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                        {log.result_status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#718078] dark:text-[#93B0A1]">{log.token.slice(0, 14)}…</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
