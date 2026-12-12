import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  History,
  Layers,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { api } from '../api';
import { CardCanvas } from '../components/CardCanvas';
import type {
  CardSide,
  CardStatus,
  CardTemplate,
  CardVersion,
  InstitutionSettings,
  Member,
  MemberCard,
  UserRole,
} from '../types';
import {
  buildVerificationUrl,
  downloadA4PrintSheetPdf,
  downloadCardPdf,
  renderCardSideToDataUrl,
  triggerDownload,
} from '../utils/cardRenderer';
import {
  canPerformAction,
  CR80_HEIGHT_MM,
  CR80_WIDTH_MM,
  formatIndonesianDate,
} from '../utils/domain';

interface CardsViewProps {
  cards: MemberCard[];
  members: Member[];
  templates: CardTemplate[];
  settings: InstitutionSettings;
  role: UserRole;
  preselectedMember?: Member | null;
  initialAction?: string; // 'generate' | 'print'
  onRefresh: () => Promise<void>;
  onOpenVerify: (token: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CARD_STATUSES: CardStatus[] = [
  'Aktif',
  'Menunggu Verifikasi',
  'Draft',
  'Nonaktif',
  'Kadaluarsa',
  'Dicabut',
];

export const CardsView: React.FC<CardsViewProps> = ({
  cards,
  members,
  templates,
  settings,
  role,
  preselectedMember,
  initialAction,
  onRefresh,
  onOpenVerify,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);

  // Generate Single Card Modal
  const [genOpen, setGenOpen] = useState(Boolean(preselectedMember) || initialAction === 'generate');
  const [genMemberId, setGenMemberId] = useState(preselectedMember?.id || members[0]?.id || '');
  const [genTemplateId, setGenTemplateId] = useState(templates[0]?.id || '');
  const [genStatus, setGenStatus] = useState<CardStatus>(
    canPerformAction(role, 'issue_cards') ? 'Aktif' : 'Menunggu Verifikasi'
  );
  const [genSide, setGenSide] = useState<CardSide>('front');
  const [generating, setGenerating] = useState(false);

  // Bulk Generate Modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMemberIds, setBulkMemberIds] = useState<string[]>([]);
  const [bulkTemplateId, setBulkTemplateId] = useState(templates[0]?.id || '');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Preview / Download Modal
  const [previewCard, setPreviewCard] = useState<MemberCard | null>(null);
  const [previewSide, setPreviewSide] = useState<CardSide>('front');
  const [exporting, setExporting] = useState(false);

  // Version History Modal
  const [historyCard, setHistoryCard] = useState<MemberCard | null>(null);
  const [versions, setVersions] = useState<CardVersion[]>([]);

  // Print Center Modal (A4 Sheet / CR80)
  const [printOpen, setPrintOpen] = useState(initialAction === 'print');
  const [printMarginMm, setPrintMarginMm] = useState(12);
  const [printWidthMm, setPrintWidthMm] = useState(CR80_WIDTH_MM);
  const [printHeightMm, setPrintHeightMm] = useState(CR80_HEIGHT_MM);
  const [printIncludeBack, setPrintIncludeBack] = useState(true);
  const [printingPdf, setPrintingPdf] = useState(false);

  useEffect(() => {
    if (preselectedMember) {
      setGenMemberId(preselectedMember.id);
      setGenOpen(true);
    }
  }, [preselectedMember]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (statusFilter !== 'Semua' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.snapshot.fullName.toLowerCase().includes(q) ||
        c.snapshot.memberCode.toLowerCase().includes(q) ||
        c.snapshot.category.toLowerCase().includes(q)
      );
    });
  }, [cards, search, statusFilter]);

  const findTemplate = (id: string) => templates.find((t) => t.id === id) || templates[0];
  const findMember = (id: string) => members.find((m) => m.id === id) || null;

  const handleGenerateSingle = async () => {
    if (!genMemberId || !genTemplateId) return;
    setGenerating(true);
    try {
      const res = await api.generateCard({
        memberId: genMemberId,
        templateId: genTemplateId,
        status: genStatus,
      });
      await onRefresh();
      setGenOpen(false);
      setPreviewCard(res.card);
      onNotify('success', `Kartu identitas ${res.card.snapshot.fullName} (v${res.card.version}) berhasil diterbitkan.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menerbitkan kartu.');
    } finally {
      setGenerating(false);
    }
  };

  const handleBulkGenerate = async () => {
    if (bulkMemberIds.length === 0 || !bulkTemplateId) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkGenerateCards({
        memberIds: bulkMemberIds,
        templateId: bulkTemplateId,
        status: 'Aktif',
      });
      await onRefresh();
      setBulkOpen(false);
      setBulkMemberIds([]);
      onNotify('success', `${res.generatedCount} kartu identitas berhasil diterbitkan secara massal.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal generate kartu massal.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSyncCard = async (card: MemberCard) => {
    try {
      await api.syncCard(card.id);
      await onRefresh();
      onNotify('success', `Kartu ${card.snapshot.fullName} berhasil disinkronkan ke versi terbaru.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal menyinkronkan kartu.');
    }
  };

  const handleStatusChange = async (card: MemberCard, nextStatus: CardStatus) => {
    try {
      await api.updateCardStatus(card.id, nextStatus);
      await onRefresh();
      onNotify('success', `Status kartu ${card.snapshot.fullName} diubah menjadi ${nextStatus}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengubah status kartu.');
    }
  };

  const openVersionHistory = async (card: MemberCard) => {
    setHistoryCard(card);
    try {
      const res = await api.getCardVersions(card.id);
      setVersions(res.versions);
    } catch {
      setVersions([]);
    }
  };

  const handleDownloadPng = async (card: MemberCard, sides: 'front' | 'back' | 'both') => {
    const tpl = findTemplate(card.templateId);
    const member = findMember(card.memberId);
    if (!tpl) return;
    setExporting(true);
    try {
      const code = card.snapshot.memberCode.replace(/[^a-zA-Z0-9_-]/g, '');
      if (sides === 'front' || sides === 'both') {
        const png = await renderCardSideToDataUrl({ template: tpl, side: 'front', member, card, settings, dpi: 300 });
        triggerDownload(png, `Kartu_${code}_Depan.png`);
      }
      if (sides === 'back' || sides === 'both') {
        const png = await renderCardSideToDataUrl({ template: tpl, side: 'back', member, card, settings, dpi: 300 });
        triggerDownload(png, `Kartu_${code}_Belakang.png`);
      }
      onNotify('success', 'Kartu PNG resolusi tinggi (300 DPI) berhasil diunduh.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengekspor PNG.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPdf = async (card: MemberCard, sides: 'front' | 'back' | 'both') => {
    const tpl = findTemplate(card.templateId);
    const member = findMember(card.memberId);
    if (!tpl) return;
    setExporting(true);
    try {
      await downloadCardPdf({ template: tpl, member, card, settings, sides });
      onNotify('success', 'PDF ukuran standar CR80 (85,60 × 53,98 mm) berhasil diunduh.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengekspor PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadA4Sheet = async () => {
    const targets =
      selectedCardIds.length > 0
        ? cards.filter((c) => selectedCardIds.includes(c.id))
        : filteredCards.slice(0, 8);
    if (targets.length === 0) {
      onNotify('error', 'Tidak ada kartu terpilih untuk dicetak.');
      return;
    }
    setPrintingPdf(true);
    try {
      await downloadA4PrintSheetPdf({
        items: targets.map((c) => ({
          card: c,
          member: findMember(c.memberId),
          template: findTemplate(c.templateId)!,
        })),
        settings,
        marginMm: printMarginMm,
        includeBackPage: printIncludeBack,
        cardWidthMm: printWidthMm,
        cardHeightMm: printHeightMm,
      });
      onNotify('success', `Lembar cetak A4 (${targets.length} kartu CR80) berhasil dibuat.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal membuat lembar cetak A4.');
    } finally {
      setPrintingPdf(false);
    }
  };

  const toggleSelectCard = (id: string) => {
    setSelectedCardIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const unissuedMembers = members.filter((m) => !cards.some((c) => c.memberId === m.id));
  const genMemberObj = findMember(genMemberId);
  const genTemplateObj = findTemplate(genTemplateId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#26352D] dark:text-[#ECF5F0]">Kartu Identitas Digital</h1>
          <p className="text-sm text-[#718078] dark:text-[#93B0A1] mt-0.5 tabular-nums">
            {cards.length} kartu diterbitkan · Standar CR80 (85,60 × 53,98 mm)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:bg-[#FAF9F2] dark:hover:bg-[#13291F] whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-[#176B45] dark:text-emerald-400" />
            Pusat Cetak A4 ({selectedCardIds.length || filteredCards.length})
          </button>
          {canPerformAction(role, 'issue_cards') && (
            <button
              type="button"
              onClick={() => {
                setBulkMemberIds(unissuedMembers.map((m) => m.id));
                setBulkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg hover:bg-[#d6ebd9] dark:hover:bg-emerald-900/70 whitespace-nowrap"
            >
              <Layers className="w-4 h-4" />
              Generate Massal
            </button>
          )}
          <button
            type="button"
            onClick={() => setGenOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4" />
            Generate Kartu
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#718078] dark:text-[#93B0A1] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama pemegang kartu, nomor ID, atau kategori..."
            aria-label="Cari kartu identitas"
            className="w-full pl-10 pr-3.5 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
          />
        </div>
        <select
          aria-label="Filter status kartu"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
        >
          <option value="Semua">Semua Status Kartu</option>
          {CARD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop Cards List */}
      <div className="hidden md:block bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3EAE3] dark:border-emerald-900/50 bg-[#FAF9F2] dark:bg-[#12261C] text-xs font-semibold text-[#718078] dark:text-[#93B0A1]">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua kartu"
                    checked={filteredCards.length > 0 && selectedCardIds.length === filteredCards.length}
                    onChange={(e) =>
                      setSelectedCardIds(e.target.checked ? filteredCards.map((c) => c.id) : [])
                    }
                    className="accent-[#176B45]"
                  />
                </th>
                <th className="py-3 px-4">Anggota &amp; ID</th>
                <th className="py-3 px-4">Template &amp; Versi</th>
                <th className="py-3 px-4">Terbit / Berlaku</th>
                <th className="py-3 px-4">Status Kartu</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40 text-sm">
              {filteredCards.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#718078] dark:text-[#93B0A1]">
                    Belum ada kartu identitas yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredCards.map((card) => (
                  <tr key={card.id} className="hover:bg-[#FAF9F2]/70 dark:hover:bg-[#13291F]/60">
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        aria-label={`Pilih kartu ${card.snapshot.fullName}`}
                        checked={selectedCardIds.includes(card.id)}
                        onChange={() => toggleSelectCard(card.id)}
                        className="accent-[#176B45]"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#26352D] dark:text-[#ECF5F0]">{card.snapshot.fullName}</div>
                      <div className="text-xs text-[#718078] dark:text-[#93B0A1] font-mono tabular-nums">
                        {card.snapshot.memberCode} · {card.snapshot.category}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[#26352D] dark:text-[#ECF5F0]">{card.templateName}</div>
                      <div className="text-[#718078] dark:text-[#93B0A1] font-mono">Versi v{card.version}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#718078] dark:text-[#93B0A1] tabular-nums whitespace-nowrap">
                      <div>Terbit: {formatIndonesianDate(card.issuedAt)}</div>
                      <div>Exp: {formatIndonesianDate(card.expiresAt)}</div>
                    </td>
                    <td className="py-3 px-4">
                      {canPerformAction(role, 'revoke_cards') ? (
                        <select
                          aria-label={`Ubah status kartu ${card.snapshot.fullName}`}
                          value={card.status}
                          onChange={(e) => handleStatusChange(card, e.target.value as CardStatus)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border bg-white dark:bg-[#10241A] ${
                            card.status === 'Aktif'
                              ? 'border-[#176B45]/40 dark:border-emerald-700/60 text-[#176B45] dark:text-emerald-300'
                              : card.status === 'Menunggu Verifikasi' || card.status === 'Draft'
                              ? 'border-amber-300 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
                              : 'border-red-300 dark:border-red-800/70 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {CARD_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0]">{card.status}</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewCard(card);
                            setPreviewSide('front');
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg hover:bg-[#d5eadb] dark:hover:bg-emerald-900/70 whitespace-nowrap"
                        >
                          Preview &amp; Unduh
                        </button>
                        {canPerformAction(role, 'issue_cards') && (
                          <button
                            type="button"
                            onClick={() => handleSyncCard(card)}
                            title="Sinkronkan dengan data anggota terbaru"
                            aria-label={`Sinkronkan kartu ${card.snapshot.fullName}`}
                            className="p-1.5 rounded-lg text-[#718078] dark:text-[#93B0A1] hover:text-[#176B45] dark:hover:text-emerald-300 hover:bg-[#E5F2E9] dark:hover:bg-emerald-950/60"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openVersionHistory(card)}
                          title="Riwayat versi kartu"
                          aria-label={`Riwayat versi ${card.snapshot.fullName}`}
                          className="p-1.5 rounded-lg text-[#718078] dark:text-[#93B0A1] hover:text-[#12452F] dark:hover:text-emerald-300 hover:bg-[#FAF9F2] dark:hover:bg-[#13291F]"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenVerify(card.verificationToken)}
                          title="Buka halaman verifikasi QR"
                          aria-label={`Verifikasi QR ${card.snapshot.fullName}`}
                          className="p-1.5 rounded-lg text-[#176B45] dark:text-emerald-400 hover:bg-[#E5F2E9] dark:hover:bg-emerald-950/60"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards List */}
      <div className="md:hidden space-y-3">
        {filteredCards.length === 0 ? (
          <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-8 text-center text-sm text-[#718078] dark:text-[#93B0A1]">
            Belum ada kartu identitas yang sesuai filter.
          </div>
        ) : (
          filteredCards.map((card) => (
            <div key={card.id} className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    aria-label={`Pilih kartu ${card.snapshot.fullName}`}
                    checked={selectedCardIds.includes(card.id)}
                    onChange={() => toggleSelectCard(card.id)}
                    className="mt-1 accent-[#176B45]"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#26352D] dark:text-[#ECF5F0] truncate">
                      {card.snapshot.fullName}
                    </div>
                    <div className="text-xs font-mono text-[#12452F] dark:text-emerald-300">
                      {card.snapshot.memberCode} · {card.snapshot.category}
                    </div>
                    <div className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                      {card.templateName} (v{card.version})
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold shrink-0 px-2 py-0.5 rounded ${
                    card.status === 'Aktif'
                      ? 'bg-[#E5F2E9] dark:bg-emerald-950/70 text-[#176B45] dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {card.status}
                </span>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E3EAE3] dark:border-emerald-900/40">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewCard(card);
                    setPreviewSide('front');
                  }}
                  className="flex-1 py-2 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg"
                >
                  Preview &amp; Unduh
                </button>
                <button
                  type="button"
                  onClick={() => onOpenVerify(card.verificationToken)}
                  aria-label={`Verifikasi QR ${card.snapshot.fullName}`}
                  className="px-3 py-2 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
                >
                  Cek QR
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Generate Card Modal */}
      {genOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gen-card-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <div>
                <h2 id="gen-card-title" className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">
                  Generate Kartu Identitas Otomatis
                </h2>
                <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                  Data anggota, foto, dan QR Code verifikasi unik diisi otomatis dari database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGenOpen(false)}
                aria-label="Tutup dialog generate kartu"
                className="p-1.5 text-[#718078] dark:text-[#93B0A1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <label htmlFor="gen-member" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                    Pilih Anggota
                  </label>
                  <select
                    id="gen-member"
                    value={genMemberId}
                    onChange={(e) => setGenMemberId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.memberCode} · {m.category})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="gen-tpl" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                    Pilih Template Desain
                  </label>
                  <select
                    id="gen-tpl"
                    value={genTemplateId}
                    onChange={(e) => setGenTemplateId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.categoryTarget})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="gen-status" className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                    Status Penerbitan
                  </label>
                  <select
                    id="gen-status"
                    value={genStatus}
                    onChange={(e) => setGenStatus(e.target.value as CardStatus)}
                    className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
                  >
                    {canPerformAction(role, 'issue_cards') && (
                      <option value="Aktif">Setujui &amp; Terbitkan Aktif</option>
                    )}
                    <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
                    <option value="Draft">Simpan Sebagai Draft</option>
                  </select>
                </div>

                <div className="p-3.5 rounded-xl bg-[#FAF9F2] dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/50 text-xs text-[#718078] dark:text-[#93B0A1] space-y-1">
                  <div className="font-semibold text-[#26352D] dark:text-[#ECF5F0]">Keamanan &amp; Versi Kartu</div>
                  <p>
                    Token QR acak 128-bit dibuat otomatis di server. Jika anggota sudah memiliki kartu, sistem
                    menyimpan versi baru tanpa menghapus riwayat versi sebelumnya.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7 bg-[#FAF9F2] dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 flex flex-col items-center">
                <div className="flex items-center gap-2 mb-4">
                  <button
                    type="button"
                    onClick={() => setGenSide('front')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                      genSide === 'front'
                        ? 'bg-[#12452F] dark:bg-emerald-600 text-white'
                        : 'bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60'
                    }`}
                  >
                    Sisi Depan
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenSide('back')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                      genSide === 'back'
                        ? 'bg-[#12452F] dark:bg-emerald-600 text-white'
                        : 'bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60'
                    }`}
                  >
                    Sisi Belakang
                  </button>
                </div>

                {genTemplateObj && (
                  <div className="w-full overflow-x-auto flex justify-center">
                    <CardCanvas
                      template={genTemplateObj}
                      side={genSide}
                      member={genMemberObj}
                      card={null}
                      settings={settings}
                      widthPx={genTemplateObj.orientation === 'portrait' ? 280 : 440}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-[#E3EAE3] dark:border-emerald-900/50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setGenOpen(false)}
                className="px-4 py-2 text-sm bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={generating || !genMemberId}
                onClick={handleGenerateSingle}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-50"
              >
                {generating ? 'Menerbitkan...' : 'Setujui & Terbitkan Kartu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Generate Modal */}
      {bulkOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-gen-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <h2 id="bulk-gen-title" className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">
                Generate Kartu Massal
              </h2>
              <button type="button" onClick={() => setBulkOpen(false)} aria-label="Tutup dialog massal">
                <X className="w-5 h-5 text-[#718078] dark:text-[#93B0A1]" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">Template Kartu</label>
              <select
                value={bulkTemplateId}
                onChange={(e) => setBulkTemplateId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0]"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.categoryTarget})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2 text-xs">
                <span className="font-semibold text-[#26352D] dark:text-[#ECF5F0]">
                  Pilih Anggota ({bulkMemberIds.length} terpilih)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setBulkMemberIds(
                      bulkMemberIds.length === members.length ? [] : members.map((m) => m.id)
                    )
                  }
                  className="text-[#176B45] dark:text-emerald-400 font-semibold hover:underline"
                >
                  {bulkMemberIds.length === members.length ? 'Batalkan semua' : 'Pilih semua'}
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
                {members.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-[#FAF9F2] dark:hover:bg-[#13291F]"
                  >
                    <input
                      type="checkbox"
                      checked={bulkMemberIds.includes(m.id)}
                      onChange={(e) =>
                        setBulkMemberIds((prev) =>
                          e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                        )
                      }
                      className="accent-[#176B45]"
                    />
                    <span className="font-medium text-[#26352D] dark:text-[#ECF5F0] flex-1">{m.fullName}</span>
                    <span className="font-mono text-[#718078] dark:text-[#93B0A1]">{m.memberCode}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="px-4 py-2 text-sm bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkBusy || bulkMemberIds.length === 0}
                onClick={handleBulkGenerate}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-40"
              >
                {bulkBusy ? 'Memproses...' : `Generate ${bulkMemberIds.length} Kartu`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview & High-Res Download Modal */}
      {previewCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-card-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/45 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <div>
                <h2 id="preview-card-title" className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">
                  Kartu Digital — {previewCard.snapshot.fullName}
                </h2>
                <p className="text-xs text-[#718078] dark:text-[#93B0A1] font-mono">
                  {previewCard.snapshot.memberCode} · Status: {previewCard.status} · v{previewCard.version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCard(null)}
                aria-label="Tutup preview kartu"
                className="p-1.5 text-[#718078] dark:text-[#93B0A1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center bg-[#FAF9F2] dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setPreviewSide('front')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
                    previewSide === 'front'
                      ? 'bg-[#12452F] dark:bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60'
                  }`}
                >
                  Sisi Depan
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSide('back')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
                    previewSide === 'back'
                      ? 'bg-[#12452F] dark:bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#0D1E16] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60'
                  }`}
                >
                  Sisi Belakang
                </button>
              </div>

              {findTemplate(previewCard.templateId) && (
                <div className="overflow-x-auto max-w-full flex justify-center">
                  <CardCanvas
                    template={findTemplate(previewCard.templateId)!}
                    side={previewSide}
                    member={findMember(previewCard.memberId)}
                    card={previewCard}
                    settings={settings}
                    widthPx={findTemplate(previewCard.templateId)!.orientation === 'portrait' ? 300 : 500}
                  />
                </div>
              )}

              {/* Verification URL bar */}
              <div className="mt-5 w-full flex flex-col sm:flex-row items-center gap-2 bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/50 rounded-lg px-3 py-2 text-xs">
                <span className="text-[#718078] dark:text-[#93B0A1] shrink-0">URL Verifikasi QR:</span>
                <code className="font-mono text-[#12452F] dark:text-emerald-300 truncate flex-1 max-w-full">
                  {buildVerificationUrl(previewCard.verificationToken)}
                </code>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(buildVerificationUrl(previewCard.verificationToken));
                      onNotify('info', 'Tautan verifikasi QR disalin ke clipboard.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FAF9F2] dark:bg-[#13291F] border border-[#E3EAE3] dark:border-emerald-900/60 font-semibold text-[#26352D] dark:text-[#ECF5F0]"
                  >
                    <Copy className="w-3 h-3" />
                    Salin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const tok = previewCard.verificationToken;
                      setPreviewCard(null);
                      onOpenVerify(tok);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#12452F] dark:bg-emerald-600 text-white font-semibold"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Uji Verifikasi
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownloadPng(previewCard, 'front')}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:border-[#176B45]"
              >
                <Download className="w-3.5 h-3.5" />
                PNG Depan
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownloadPng(previewCard, 'back')}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:border-[#176B45]"
              >
                <Download className="w-3.5 h-3.5" />
                PNG Belakang
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownloadPng(previewCard, 'both')}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg hover:bg-[#d5eadb] dark:hover:bg-emerald-900/70"
              >
                <Download className="w-3.5 h-3.5" />
                PNG 2 Sisi
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownloadPdf(previewCard, 'both')}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF CR80 (2 Sisi)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {historyCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-card-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <h2 id="history-card-title" className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">
                Riwayat Versi Kartu — {historyCard.snapshot.fullName}
              </h2>
              <button type="button" onClick={() => setHistoryCard(null)} aria-label="Tutup riwayat versi">
                <X className="w-5 h-5 text-[#718078] dark:text-[#93B0A1]" />
              </button>
            </div>
            <div className="mt-4 max-h-80 overflow-y-auto divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
              {versions.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#718078] dark:text-[#93B0A1]">Belum ada catatan versi.</div>
              ) : (
                versions.map((v) => (
                  <div key={v.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#12452F] dark:text-emerald-300">
                        Versi v{v.version} · {v.status}
                      </span>
                      <span className="text-[#718078] dark:text-[#93B0A1] tabular-nums">{formatIndonesianDate(v.createdAt)}</span>
                    </div>
                    <p className="text-[#26352D] dark:text-[#ECF5F0] mt-1">{v.changeNote}</p>
                    <div className="text-[11px] text-[#718078] dark:text-[#93B0A1] mt-0.5">Oleh: {v.createdBy}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* A4 Print Sheet Center Modal */}
      {printOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-center-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE3] dark:border-emerald-900/50">
              <div>
                <h2 id="print-center-title" className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">
                  Pusat Cetak Lembar A4 &amp; CR80
                </h2>
                <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                  Tata letak cetak presisi milimeter dengan garis potong otomatis untuk printer PVC / A4.
                </p>
              </div>
              <button type="button" onClick={() => setPrintOpen(false)} aria-label="Tutup pusat cetak">
                <X className="w-5 h-5 text-[#718078] dark:text-[#93B0A1]" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">Margin A4 (mm)</label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={printMarginMm}
                  onChange={(e) => setPrintMarginMm(Number(e.target.value) || 12)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">Lebar Kartu (mm)</label>
                <input
                  type="number"
                  step="0.01"
                  value={printWidthMm}
                  onChange={(e) => setPrintWidthMm(Number(e.target.value) || CR80_WIDTH_MM)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">Tinggi Kartu (mm)</label>
                <input
                  type="number"
                  step="0.01"
                  value={printHeightMm}
                  onChange={(e) => setPrintHeightMm(Number(e.target.value) || CR80_HEIGHT_MM)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#26352D] dark:text-[#ECF5F0] cursor-pointer">
              <input
                type="checkbox"
                checked={printIncludeBack}
                onChange={(e) => setPrintIncludeBack(e.target.checked)}
                className="accent-[#176B45] w-4 h-4"
              />
              Sertakan halaman sisi belakang (otomatis di-mirror untuk cetak bolak-balik / duplex)
            </label>

            <div className="bg-[#FAF9F2] dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-4 text-xs text-[#718078] dark:text-[#93B0A1] space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-[#26352D] dark:text-[#ECF5F0]">
                <CheckSquare className="w-4 h-4 text-[#176B45] dark:text-emerald-400" />
                {selectedCardIds.length > 0
                  ? `${selectedCardIds.length} kartu terpilih siap dicetak`
                  : `${Math.min(filteredCards.length, 8)} kartu pertama dari daftar akan dicetak (centang kartu di tabel untuk memilih spesifik)`}
              </div>
              <p>
                Ukuran CR80 resmi: 85,60 × 53,98 mm pada resolusi 300 DPI. Pastikan opsi skala printer disetel ke{' '}
                <strong className="text-[#26352D] dark:text-[#ECF5F0]">100% / Actual Size</strong>.
              </p>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPrintOpen(false)}
                className="px-4 py-2 text-sm bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={printingPdf}
                onClick={handleDownloadA4Sheet}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                {printingPdf ? 'Menyiapkan PDF A4...' : 'Unduh Lembar Cetak A4 (PDF)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
