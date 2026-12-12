import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  ExternalLink,
  Home,
  KeyRound,
  LogOut,
  QrCode,
  Send,
  User,
  ZoomIn,
} from 'lucide-react';
import { api, type AuthUser } from '../api';
import { CardCanvas } from '../components/CardCanvas';
import { ThemeToggleButton } from '../components/ThemeContext';
import type {
  Announcement,
  CardSide,
  CardTemplate,
  InstitutionSettings,
  Member,
  MemberCard,
  ProfileChangeRequest,
} from '../types';
import {
  buildVerificationUrl,
  downloadCardPdf,
  generateQrDataUrl,
  renderCardSideToDataUrl,
  triggerDownload,
} from '../utils/cardRenderer';
import { OFFICIAL_LOGO_URL, formatIndonesianDate, getMemberClassOrRole } from '../utils/domain';

interface MemberPortalViewProps {
  user: AuthUser;
  onLogout: () => void;
  onOpenVerify: (token: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const MemberPortalView: React.FC<MemberPortalViewProps> = ({
  user,
  onLogout,
  onOpenVerify,
  onNotify,
}) => {
  const [tab, setTab] = useState<'dashboard' | 'card' | 'profile' | 'account'>('dashboard');
  const [loading, setLoading] = useState(true);
  const [member, setMember] = useState<Member | null>(null);
  const [card, setCard] = useState<MemberCard | null>(null);
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [settings, setSettings] = useState<InstitutionSettings | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [changeRequests, setChangeRequests] = useState<ProfileChangeRequest[]>([]);

  // Card controls
  const [side, setSide] = useState<CardSide>('front');
  const [zoom, setZoom] = useState(460);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [exporting, setExporting] = useState(false);

  // Profile change request form
  const [reqWhatsapp, setReqWhatsapp] = useState('');
  const [reqAddress, setReqAddress] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const loadPortal = () => {
    setLoading(true);
    api
      .getMemberPortalOverview()
      .then((res) => {
        setMember(res.member);
        setCard(res.card);
        setTemplate(res.template);
        setSettings(res.settings);
        setAnnouncements(res.announcements);
        setChangeRequests(res.changeRequests);
      })
      .catch((err: any) => onNotify('error', err?.message || 'Gagal memuat Portal Anggota.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPortal();
  }, []);

  useEffect(() => {
    if (card?.verificationToken) {
      generateQrDataUrl(buildVerificationUrl(card.verificationToken), 320)
        .then(setQrImageUrl)
        .catch(() => {});
    }
  }, [card?.verificationToken]);

  const handleDownloadPng = async (which: 'front' | 'back') => {
    if (!card || !template || !settings) return;
    setExporting(true);
    try {
      const png = await renderCardSideToDataUrl({
        template,
        side: which,
        member,
        card,
        settings,
        dpi: 300,
      });
      triggerDownload(png, `Kartu_${card.snapshot.memberCode}_${which}.png`);
      onNotify('success', 'Kartu PNG berhasil diunduh.');
    } catch {
      onNotify('error', 'Gagal mengunduh gambar kartu.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!card || !template || !settings) return;
    setExporting(true);
    try {
      await downloadCardPdf({ template, member, card, settings, sides: 'both' });
      onNotify('success', 'Kartu PDF (Depan & Belakang) berhasil diunduh.');
    } catch {
      onNotify('error', 'Gagal mengunduh PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handleSubmitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const requestedFields: Record<string, string> = {};
    if (reqWhatsapp.trim()) requestedFields.whatsapp = reqWhatsapp.trim();
    if (reqAddress.trim()) requestedFields.address = reqAddress.trim();
    if (reqEmail.trim()) requestedFields.email = reqEmail.trim();
    if (Object.keys(requestedFields).length === 0) {
      onNotify('error', 'Isi minimal satu kolom data yang ingin diperbarui.');
      return;
    }
    setSubmittingReq(true);
    try {
      await api.submitMemberChangeRequest({ requestedFields, reason: reqReason });
      setReqWhatsapp('');
      setReqAddress('');
      setReqEmail('');
      setReqReason('');
      loadPortal();
      onNotify('success', 'Pengajuan perubahan data berhasil dikirim ke sekretariat.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengirim pengajuan.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      onNotify('success', 'Kata sandi akun berhasil diubah.');
    } catch (err: any) {
      onNotify('error', err?.message || 'Gagal mengubah kata sandi.');
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col relative z-10">
      {/* Clean 3-Zone Top Bar */}
      <header className="bg-white/90 dark:bg-[#0B1912]/90 backdrop-blur-md border-b border-[#E3EAE3] dark:border-emerald-900/50 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <img
              src={settings?.logoUrl || OFFICIAL_LOGO_URL}
              alt="Al Bayan"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-contain bg-white border border-[#C5A45D]/60 p-0.5"
            />
            <span className="font-bold text-[#12452F] dark:text-[#ECF5F0] text-base tracking-tight">AL BAYAN</span>
          </div>

          <nav aria-label="Navigasi portal anggota" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                ['dashboard', 'Beranda'],
                ['card', 'Kartu Saya'],
                ['profile', 'Profil Saya'],
                ['account', 'Akun'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`py-1 whitespace-nowrap shrink-0 ${
                  tab === key
                    ? 'text-[#12452F] dark:text-emerald-300 font-semibold border-b-2 border-[#176B45] dark:border-emerald-400'
                    : 'text-[#718078] dark:text-[#93B0A1] hover:text-[#26352D] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg hover:bg-[#d5eadb] dark:hover:bg-emerald-900/70 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-[#E3EAE3] dark:border-emerald-900/50 px-2 py-1.5 grid grid-cols-4 gap-1 bg-white/95 dark:bg-[#0B1912]/95">
          {(
            [
              ['dashboard', 'Beranda', Home],
              ['card', 'Kartu', CreditCard],
              ['profile', 'Profil', User],
              ['account', 'Akun', KeyRound],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex flex-col items-center py-1.5 rounded-lg text-[11px] font-semibold ${
                tab === key
                  ? 'bg-[#E5F2E9] dark:bg-emerald-950/80 text-[#12452F] dark:text-emerald-300'
                  : 'text-[#718078] dark:text-[#93B0A1]'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
        {loading || !member || !settings ? (
          <div className="py-16 text-center text-sm text-[#718078] dark:text-[#93B0A1]">
            Memuat data keanggotaan Anda...
          </div>
        ) : (
          <>
            {tab === 'dashboard' && (
              <div className="space-y-6">
                <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-xl bg-[#E5F2E9] dark:bg-emerald-950/70 overflow-hidden border border-[#E3EAE3] dark:border-emerald-900/60 shrink-0 flex items-center justify-center">
                      {member.photoUrl ? (
                        <img
                          src={member.photoUrl}
                          alt={member.fullName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-lg font-bold text-[#176B45] dark:text-emerald-300">
                          {member.fullName.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div>
                      <h1 className="text-xl sm:text-2xl font-bold text-[#26352D] dark:text-[#ECF5F0]">
                        Assalamu&apos;alaikum, {member.fullName}.
                      </h1>
                      <div className="text-xs text-[#718078] dark:text-[#93B0A1] mt-1 flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#12452F] dark:text-emerald-300">{member.memberCode}</span>
                        <span>·</span>
                        <span>{member.category}</span>
                        <span>·</span>
                        <span>Status: {member.status}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('card')}
                    className="px-4 py-2.5 rounded-lg bg-[#12452F] dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-[#176B45] dark:hover:bg-emerald-500 whitespace-nowrap"
                  >
                    Buka Kartu Digital
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Card Quick Preview */}
                  <div className="lg:col-span-7 bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-5 flex flex-col items-center">
                    <div className="w-full flex items-center justify-between mb-4">
                      <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Pratinjau Kartu Identitas</h2>
                      <span className="text-xs font-semibold text-[#176B45] dark:text-emerald-400">
                        {card ? card.status : 'Belum Diterbitkan'}
                      </span>
                    </div>
                    {card && template ? (
                      <div className="w-full overflow-x-auto flex justify-center py-2">
                        <CardCanvas
                          template={template}
                          side="front"
                          member={member}
                          card={card}
                          settings={settings}
                          widthPx={420}
                        />
                      </div>
                    ) : (
                      <div className="py-12 text-center text-sm text-[#718078] dark:text-[#93B0A1]">
                        Kartu digital Anda sedang disiapkan oleh sekretariat lembaga.
                      </div>
                    )}
                  </div>

                  {/* Announcements */}
                  <div className="lg:col-span-5 bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-5">
                    <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0] mb-4">Informasi Terbaru</h2>
                    <div className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40">
                      {announcements.length === 0 ? (
                        <p className="text-xs text-[#718078] dark:text-[#93B0A1] py-4">Belum ada pengumuman terbaru.</p>
                      ) : (
                        announcements.map((a) => (
                          <div key={a.id} className="py-3">
                            <div className="text-xs text-[#718078] dark:text-[#93B0A1]">{formatIndonesianDate(a.createdAt)}</div>
                            <div className="text-sm font-bold text-[#26352D] dark:text-[#ECF5F0] mt-0.5">{a.title}</div>
                            <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-1 leading-relaxed">{a.content}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'card' && (
              <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E3EAE3] dark:border-emerald-900/50">
                  <div>
                    <h1 className="text-xl font-bold text-[#26352D] dark:text-[#ECF5F0]">Kartu Identitas Digital Saya</h1>
                    <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                      {card
                        ? `Status Kartu: ${card.status} · Versi v${card.version} · Berlaku s/d ${formatIndonesianDate(
                            card.expiresAt
                          )}`
                        : 'Kartu belum diterbitkan'}
                    </p>
                  </div>
                  {card && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSide('front')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                          side === 'front'
                            ? 'bg-[#12452F] dark:bg-emerald-600 text-white'
                            : 'bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60'
                        }`}
                      >
                        Sisi Depan
                      </button>
                      <button
                        type="button"
                        onClick={() => setSide('back')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                          side === 'back'
                            ? 'bg-[#12452F] dark:bg-emerald-600 text-white'
                            : 'bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60'
                        }`}
                      >
                        Sisi Belakang
                      </button>
                    </div>
                  )}
                </div>

                {card && template ? (
                  <>
                    <div className="bg-[#FAF9F2] dark:bg-[#10241A] border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-5 flex flex-col items-center gap-4">
                      <div className="flex items-center gap-2 text-xs text-[#718078] dark:text-[#93B0A1]">
                        <ZoomIn className="w-4 h-4" />
                        <label htmlFor="member-card-zoom">Perbesar / Perkecil</label>
                        <input
                          id="member-card-zoom"
                          type="range"
                          min={280}
                          max={620}
                          step={20}
                          value={zoom}
                          onChange={(e) => setZoom(Number(e.target.value))}
                          className="w-32 accent-[#176B45]"
                        />
                      </div>
                      <div className="w-full overflow-x-auto flex justify-center py-2">
                        <CardCanvas
                          template={template}
                          side={side}
                          member={member}
                          card={card}
                          settings={settings}
                          widthPx={zoom}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleDownloadPng('front')}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:border-[#176B45]"
                      >
                        <Download className="w-4 h-4" />
                        PNG Depan
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleDownloadPng('back')}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg hover:border-[#176B45]"
                      >
                        <Download className="w-4 h-4" />
                        PNG Belakang
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={handleDownloadPdf}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500"
                      >
                        <Download className="w-4 h-4" />
                        Download PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrModalOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-[#12452F] dark:text-emerald-200 bg-[#E5F2E9] dark:bg-emerald-950/70 rounded-lg"
                      >
                        <QrCode className="w-4 h-4" />
                        Lihat QR Code
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="py-12 text-center text-sm text-[#718078] dark:text-[#93B0A1]">
                    Kartu identitas digital belum tersedia untuk akun Anda.
                  </div>
                )}
              </div>
            )}

            {tab === 'profile' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-6 bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-6">
                  <h1 className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0] pb-3 border-b border-[#E3EAE3] dark:border-emerald-900/50">
                    Profil Identitas Resmi
                  </h1>
                  <dl className="mt-4 divide-y divide-[#E3EAE3] dark:divide-emerald-900/40 text-sm">
                    {[
                      ['Nama Lengkap', member.fullName],
                      ['Nomor ID', member.memberCode],
                      ['Kategori', member.category],
                      ['Kelas / Jabatan', getMemberClassOrRole(member)],
                      ['Nomor WhatsApp', member.whatsapp || '-'],
                      ['Email', member.email || '-'],
                      ['Alamat', member.address || '-'],
                      ['Tanggal Bergabung', formatIndonesianDate(member.joinDate)],
                      ['Status Keanggotaan', member.status],
                    ].map(([k, v]) => (
                      <div key={k} className="py-2.5 flex justify-between gap-4">
                        <dt className="text-[#718078] dark:text-[#93B0A1] shrink-0">{k}</dt>
                        <dd className="font-medium text-[#26352D] dark:text-[#ECF5F0] text-right">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="lg:col-span-6 space-y-6">
                  <form
                    onSubmit={handleSubmitChangeRequest}
                    className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-6 space-y-4"
                  >
                    <div>
                      <h2 className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">Ajukan Perubahan Data Pribadi</h2>
                      <p className="text-xs text-[#718078] dark:text-[#93B0A1] mt-0.5">
                        Data resmi tidak dapat diubah langsung oleh anggota. Pengajuan akan diverifikasi sekretariat.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Nomor WhatsApp Baru (Opsional)
                      </label>
                      <input
                        type="tel"
                        value={reqWhatsapp}
                        onChange={(e) => setReqWhatsapp(e.target.value)}
                        placeholder={member.whatsapp || '0812xxxxxxxx'}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Alamat Baru (Opsional)
                      </label>
                      <input
                        type="text"
                        value={reqAddress}
                        onChange={(e) => setReqAddress(e.target.value)}
                        placeholder="Isi jika pindah alamat"
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Email Baru (Opsional)
                      </label>
                      <input
                        type="email"
                        value={reqEmail}
                        onChange={(e) => setReqEmail(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                        Alasan Perubahan *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={reqReason}
                        onChange={(e) => setReqReason(e.target.value)}
                        placeholder="Contoh: Nomor WhatsApp wali telah berganti."
                        className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submittingReq}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      {submittingReq ? 'Mengirim...' : 'Kirim Pengajuan'}
                    </button>
                  </form>

                  {changeRequests.length > 0 && (
                    <div className="bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-5">
                      <h3 className="text-sm font-bold text-[#26352D] dark:text-[#ECF5F0] mb-3">Riwayat Pengajuan Saya</h3>
                      <div className="divide-y divide-[#E3EAE3] dark:divide-emerald-900/40 text-xs">
                        {changeRequests.map((cr) => (
                          <div key={cr.id} className="py-2.5">
                            <div className="flex justify-between font-semibold">
                              <span className="text-[#12452F] dark:text-emerald-300">{cr.status}</span>
                              <span className="text-[#718078] dark:text-[#93B0A1]">{formatIndonesianDate(cr.createdAt)}</span>
                            </div>
                            <div className="text-[#26352D] dark:text-[#ECF5F0] mt-0.5">{cr.reason}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'account' && (
              <div className="max-w-lg bg-white/95 dark:bg-[#0D1E16]/90 border border-[#E3EAE3] dark:border-emerald-900/50 rounded-2xl p-6 space-y-4">
                <h1 className="text-lg font-bold text-[#26352D] dark:text-[#ECF5F0]">Pengaturan Akun Portal</h1>
                <p className="text-xs text-[#718078] dark:text-[#93B0A1]">
                  Masuk sebagai <strong className="text-[#26352D] dark:text-[#ECF5F0]">@{user.username}</strong> ({member.memberCode})
                </p>
                <form onSubmit={handlePasswordChange} className="space-y-4 pt-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Kata Sandi Saat Ini
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF5F0] mb-1">
                      Kata Sandi Baru (Min. 8 karakter)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E3EAE3] dark:border-emerald-900/60 bg-white dark:bg-[#10241A] text-[#26352D] dark:text-[#ECF5F0] rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingPass}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg hover:bg-[#176B45] dark:hover:bg-emerald-500"
                  >
                    {savingPass ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </main>

      {/* QR Code Full View Modal */}
      {qrModalOpen && card && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-qr-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/45 p-4"
        >
          <div className="bg-white dark:bg-[#0D1E16] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl space-y-4">
            <h2 id="member-qr-title" className="text-base font-bold text-[#26352D] dark:text-[#ECF5F0]">
              QR Verifikasi Resmi
            </h2>
            {qrImageUrl && (
              <img
                src={qrImageUrl}
                alt="QR Code Verifikasi"
                referrerPolicy="no-referrer"
                className="w-56 h-56 mx-auto bg-white border border-[#E3EAE3] dark:border-emerald-900/50 rounded-xl p-2"
              />
            )}
            <p className="text-xs text-[#718078] dark:text-[#93B0A1]">
              Tunjukkan QR Code ini kepada pengajar atau petugas sekretariat untuk verifikasi keanggotaan instan.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="flex-1 py-2 text-xs font-semibold bg-[#FAF9F2] dark:bg-[#13291F] text-[#26352D] dark:text-[#ECF5F0] border border-[#E3EAE3] dark:border-emerald-900/60 rounded-lg"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrModalOpen(false);
                  onOpenVerify(card.verificationToken);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-white bg-[#12452F] dark:bg-emerald-600 rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Halaman Verifikasi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
