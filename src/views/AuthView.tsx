import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Database,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
} from 'lucide-react';
import { api, type AuthUser, setAuthToken } from '../api';
import { ThemeToggleButton } from '../components/ThemeContext';
import type { AppsScriptConfig } from '../types';
import { OFFICIAL_LOGO_URL } from '../utils/domain';

interface AuthViewProps {
  onAuthenticated: (user: AuthUser) => void;
  onOpenVerifyLookup: (token: string) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated, onOpenVerifyLookup }) => {
  const [portal, setPortal] = useState<'admin' | 'member'>('admin');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [institutionName, setInstitutionName] = useState('TPQ Tahfidz Al Bayan');
  const [institutionLogo, setInstitutionLogo] = useState(OFFICIAL_LOGO_URL);
  const [institutionTagline, setInstitutionTagline] = useState('Sistem Manajemen Anggota & Kartu Identitas Digital');
  const [loadingStatus, setLoadingStatus] = useState(true);

  // Step 1 Login / Setup fields
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('Super Admin Al Bayan');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Step 0 Permanent Padlock Gate for Admin Login
  const [gateToken, setGateToken] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [showGateCode, setShowGateCode] = useState(false);
  const [unlockingGate, setUnlockingGate] = useState(false);
  const [gateError, setGateError] = useState('');

  // Inline Apps Script /exec sync inside Login Admin
  const [appsScriptOpen, setAppsScriptOpen] = useState(false);
  const [appsCfg, setAppsCfg] = useState<AppsScriptConfig | null>(null);
  const [scriptUrl, setScriptUrl] = useState('');
  const [scriptSecret, setScriptSecret] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [connectingScript, setConnectingScript] = useState(false);
  const [scriptFeedback, setScriptFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [appsScriptSyncToken, setAppsScriptSyncToken] = useState('');

  // Step 2 Admin MFA Security fields
  const [mfaChallenge, setMfaChallenge] = useState<{ mfaToken: string; user: AuthUser } | null>(null);
  const [mfaPassword, setMfaPassword] = useState('');
  const [mfaPin, setMfaPin] = useState('');
  const [showMfaPassword, setShowMfaPassword] = useState(false);
  const [showMfaPin, setShowMfaPin] = useState(false);

  // Help / Forgot password modal
  const [helpOpen, setHelpOpen] = useState(false);
  const [verifyInput, setVerifyInput] = useState('');

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        if (res.institutionName) setInstitutionName(res.institutionName);
        if (res.institutionLogo) setInstitutionLogo(res.institutionLogo);
        if (res.institutionTagline) setInstitutionTagline(res.institutionTagline);
        if (res.needsSetup) setIdentifier('superadmin');
      })
      .catch((err: any) => {
        setError(err?.message || 'Tidak dapat terhubung ke server API.');
      })
      .finally(() => setLoadingStatus(false));
  }, []);

  const handleUnlockGate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    setUnlockingGate(true);
    try {
      const res = await api.unlockAdminGate(gateCode.trim());
      setGateToken(res.gateToken);
      setGateCode('');
      setAppsCfg(res.appsScript);
      if (res.appsScript?.webAppUrl) {
        setScriptUrl(res.appsScript.webAppUrl);
        setAutoSync(res.appsScript.autoSync);
      }
    } catch (err: any) {
      setGateError(err?.message || 'Kode Gembok tidak valid.');
    } finally {
      setUnlockingGate(false);
    }
  };

  const handleConnectAppsScript = async (mode: 'connect' | 'pull' | 'push' = 'connect') => {
    if (!gateToken) return;
    setScriptFeedback(null);
    setConnectingScript(true);
    try {
      const res = await api.connectAppsScriptFromLogin({
        gateToken,
        webAppUrl: scriptUrl.trim(),
        secret: scriptSecret.trim() || undefined,
        autoSync,
        mode,
      });
      setAppsCfg(res.config);
      setAppsScriptSyncToken(res.appsScriptSyncToken);
      setScriptSecret('');
      const actionMsg =
        res.syncAction === 'pushed_initial'
          ? `Terkoneksi ke "${res.spreadsheetName}" & sinkron awal data berhasil.`
          : res.syncAction === 'pushed'
          ? `Data berhasil dikirim ke "${res.spreadsheetName}".`
          : `Terkoneksi ke "${res.spreadsheetName}" · ${res.importedCount} data anggota disinkronkan.`;
      setScriptFeedback({ type: 'success', text: actionMsg });
    } catch (err: any) {
      setScriptFeedback({
        type: 'error',
        text: err?.message || 'Gagal menghubungkan ke URL /exec Google Apps Script.',
      });
    } finally {
      setConnectingScript(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (portal === 'admin' && needsSetup) {
        if (password.length < 8) {
          throw new Error('Kata sandi minimal 8 karakter.');
        }
        if (password !== confirmPassword) {
          throw new Error('Konfirmasi kata sandi tidak cocok.');
        }
        const res = await api.setupAdmin({
          username: identifier.trim().toLowerCase(),
          fullName: fullName.trim() || 'Super Admin Al Bayan',
          password,
        });
        if (res.mfaRequired && res.mfaToken) {
          setMfaChallenge({ mfaToken: res.mfaToken, user: res.user });
          setMfaPassword('');
          setMfaPin('');
          return;
        }
        if (res.token) {
          setAuthToken(res.token);
          onAuthenticated(res.user);
        }
      } else {
        const res = await api.login({
          identifier: identifier.trim(),
          password,
          portal,
          gateToken: portal === 'admin' ? gateToken : undefined,
          appsScriptSyncToken: portal === 'admin' && appsScriptSyncToken ? appsScriptSyncToken : undefined,
        });
        if (res.mfaRequired && res.mfaToken) {
          setMfaChallenge({ mfaToken: res.mfaToken, user: res.user });
          setMfaPassword('');
          setMfaPin('');
          return;
        }
        if (res.token) {
          setAuthToken(res.token);
          onAuthenticated(res.user);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memproses autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge) return;
    setError('');

    const cleanPin = mfaPin.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) {
      setError('Kode PIN Keamanan wajib tepat 6 digit angka.');
      return;
    }
    if (!mfaPassword.trim()) {
      setError('Password MFA Portal Admin wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.verifyMfa({
        mfaToken: mfaChallenge.mfaToken,
        mfaPassword: mfaPassword.trim(),
        mfaPin: cleanPin,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Verifikasi MFA gagal. Periksa Password MFA dan Kode PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = verifyInput.trim().split('/verify/').pop()?.trim() || '';
    if (!cleaned) return;
    onOpenVerifyLookup(cleaned);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Left architectural showcase column */}
      <div className="relative lg:w-[48%] xl:w-[52%] min-h-[260px] lg:min-h-screen bg-[#12452F] overflow-hidden flex flex-col justify-between p-6 sm:p-8 lg:p-12 text-white">
        <img
          src="/src/assets/images/login_architecture_1796005079557.jpg"
          alt="Lingkungan pendidikan Islam TPQ Tahfidz Al Bayan"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D2E20] via-[#12452F]/75 to-[#12452F]/55" />

        {/* Brand top */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-full bg-white p-1 shadow-md ring-2 ring-[#C5A45D]/70 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={institutionLogo || OFFICIAL_LOGO_URL}
                alt={institutionName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0">
              <span className="text-lg font-bold tracking-tight block leading-tight">AL BAYAN</span>
              <span className="text-xs text-[#E5F2E9]/85 truncate block">{institutionName}</span>
            </div>
          </div>
          <div className="lg:hidden">
            <ThemeToggleButton compact />
          </div>
        </div>

        {/* Center editorial copy */}
        <div className="relative z-10 my-8 lg:my-0 max-w-lg">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#C5A45D] mb-3">
            Digital Member Card &amp; Identity System
          </p>
          <h1
            className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Pusat Identitas Digital Santri, Pengajar, dan Pengurus.
          </h1>
          <p className="mt-4 text-sm lg:text-base text-[#E5F2E9]/85 leading-relaxed">
            {institutionTagline}. Kelola database keanggotaan terstruktur, rancang kartu CR80 dua sisi secara visual,
            dan verifikasi keabsahan identitas secara instan melalui QR Code unik.
          </p>

          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-4 sm:gap-6">
            <div>
              <div className="text-base sm:text-lg font-bold text-[#C5A45D] tabular-nums">CR80</div>
              <div className="text-[11px] sm:text-xs text-[#E5F2E9]/80 mt-0.5">Standar 85,6 × 53,98 mm</div>
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold text-[#C5A45D]">2 Sisi</div>
              <div className="text-[11px] sm:text-xs text-[#E5F2E9]/80 mt-0.5">Custom Visual Designer</div>
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold text-[#C5A45D]">QR Live</div>
              <div className="text-[11px] sm:text-xs text-[#E5F2E9]/80 mt-0.5">Verifikasi Token Unik</div>
            </div>
          </div>
        </div>

        {/* Bottom QR Verification quick check */}
        <div className="relative z-10 border-t border-white/15 pt-5">
          <form onSubmit={handleVerifyLookup} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <QrCode className="w-4 h-4 text-[#C5A45D] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder="Cek keabsahan kartu: tempel token atau tautan QR..."
                aria-label="Token verifikasi QR"
                className="w-full pl-10 pr-3 py-2.5 text-sm rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-[#E5F2E9]/60 focus:bg-white/15 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-[#C5A45D] text-[#12452F] text-sm font-semibold hover:bg-[#d6b66f] whitespace-nowrap shrink-0"
            >
              Verifikasi QR
            </button>
          </form>
        </div>
      </div>

      {/* Right form column */}
      <div className="flex-1 flex flex-col justify-center p-5 sm:p-10 lg:p-14 relative">
        <div className="hidden lg:flex justify-end mb-4 max-w-md w-full mx-auto">
          <ThemeToggleButton />
        </div>

        <div className="w-full max-w-md mx-auto">
          {/* Portal Switcher (hidden while completing Step 2 MFA) */}
          {!mfaChallenge && (
            <div
              role="tablist"
              aria-label="Pilih portal masuk"
              className="grid grid-cols-2 gap-1 p-1 bg-[#E5F2E9]/70 dark:bg-[#13241B] border border-[#E3EAE3] dark:border-[#243B2F] rounded-xl mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={portal === 'admin'}
                onClick={() => {
                  setPortal('admin');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold whitespace-nowrap ${
                  portal === 'admin'
                    ? 'bg-[#12452F] text-white shadow-sm'
                    : 'text-[#26352D] dark:text-[#CBE0D4] hover:text-[#12452F] dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Login Admin
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={portal === 'member'}
                onClick={() => {
                  setPortal('member');
                  setError('');
                  if (identifier === 'superadmin') setIdentifier('');
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold whitespace-nowrap ${
                  portal === 'member'
                    ? 'bg-[#12452F] text-white shadow-sm'
                    : 'text-[#26352D] dark:text-[#CBE0D4] hover:text-[#12452F] dark:hover:text-white'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                Portal Anggota
              </button>
            </div>
          )}

          {mfaChallenge ? (
            /* STEP 2: MFA SECURITY & 6-DIGIT PIN PANEL */
            <div className="bg-[#0B1220] border border-[#1E2B42] rounded-2xl p-6 sm:p-8 shadow-xl text-white">
              <div className="flex items-start justify-between gap-3 mb-5 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-400/30 flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5 text-red-400" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                      Verifikasi Keamanan MFA Admin
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Akun: {mfaChallenge.user.fullName} (@{mfaChallenge.user.username})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMfaChallenge(null);
                    setError('');
                    setMfaPassword('');
                    setMfaPin('');
                  }}
                  aria-label="Kembali ke form login"
                  className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Ganti Akun
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-xs sm:text-sm text-red-200"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="mfa-portal-password"
                    className="block text-sm font-semibold text-white mb-2"
                  >
                    Password MFA Portal Admin
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-sky-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="mfa-portal-password"
                      type={showMfaPassword ? 'text' : 'password'}
                      required
                      autoFocus
                      autoComplete="off"
                      value={mfaPassword}
                      onChange={(e) => setMfaPassword(e.target.value)}
                      placeholder="Masukkan password MFA Portal Admin"
                      className="w-full pl-10 pr-11 py-3 text-sm bg-[#0F172A] border border-slate-700 rounded-xl text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMfaPassword((v) => !v)}
                      aria-label={showMfaPassword ? 'Sembunyikan Password MFA' : 'Tampilkan Password MFA'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    >
                      {showMfaPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mfa-security-pin"
                    className="block text-sm font-semibold text-white mb-2"
                  >
                    Kode PIN Keamanan (6 Digit)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-red-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="mfa-security-pin"
                      type={showMfaPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      autoComplete="off"
                      value={mfaPin}
                      onChange={(e) => setMfaPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full pl-10 pr-11 py-3 text-sm font-mono tracking-[0.3em] bg-[#0F172A] border border-slate-700 rounded-xl text-white placeholder:text-slate-400 focus:border-red-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMfaPin((v) => !v)}
                      aria-label={showMfaPin ? 'Sembunyikan Kode PIN' : 'Tampilkan Kode PIN'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    >
                      {showMfaPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full mt-2 py-3 px-4 rounded-xl bg-[#EF233C] hover:bg-[#DC1E35] text-white text-sm font-bold shadow-lg disabled:opacity-50"
                >
                  {submitting ? 'Memverifikasi Keamanan MFA...' : 'Verifikasi MFA & Buka Portal Admin'}
                </button>
              </form>
            </div>
          ) : portal === 'admin' && !gateToken ? (
            /* STEP 0: PERMANENT ADMIN PADLOCK GATE (2026) */
            <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-2xl p-6 sm:p-8 shadow-sm">
              {loadingStatus ? (
                <div className="py-12 text-center text-sm text-[#718078] dark:text-[#9BB0A5]">
                  Memuat status sistem...
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-3.5 mb-5">
                    <div className="w-12 h-12 rounded-2xl bg-[#E5F2E9] dark:bg-[#183326] border border-[#C5A45D]/50 flex items-center justify-center shrink-0">
                      <Lock className="w-6 h-6 text-[#12452F] dark:text-[#C5A45D]" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-[#26352D] dark:text-[#ECF3EE]">
                        Login Admin Terkunci
                      </h2>
                      <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-1 leading-relaxed">
                        Masukkan Kode Gembok permanen untuk membuka akses form Login Pengelola dan sinkronisasi database Apps Script.
                      </p>
                    </div>
                  </div>

                  {gateError && (
                    <div
                      role="alert"
                      className="mb-5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-800 dark:text-red-200"
                    >
                      {gateError}
                    </div>
                  )}

                  <form onSubmit={handleUnlockGate} className="space-y-4">
                    <div>
                      <label
                        htmlFor="admin-gate-code"
                        className="block text-sm font-medium text-[#26352D] dark:text-[#ECF3EE] mb-1.5"
                      >
                        Kode Gembok Portal Admin
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="admin-gate-code"
                          type={showGateCode ? 'text' : 'password'}
                          inputMode="numeric"
                          required
                          autoFocus
                          autoComplete="off"
                          value={gateCode}
                          onChange={(e) => setGateCode(e.target.value)}
                          placeholder="Masukkan kode gembok permanen"
                          className="w-full pl-10 pr-11 py-2.5 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none tracking-widest"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGateCode((v) => !v)}
                          aria-label={showGateCode ? 'Sembunyikan kode gembok' : 'Tampilkan kode gembok'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718078] dark:text-[#9BB0A5] hover:text-[#26352D] dark:hover:text-white p-1"
                        >
                          {showGateCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={unlockingGate}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#12452F] text-white text-sm font-semibold hover:bg-[#176B45] disabled:opacity-50"
                    >
                      <Unlock className="w-4 h-4" />
                      {unlockingGate ? 'Memeriksa Kode Gembok...' : 'Buka Gembok Admin'}
                    </button>
                  </form>

                  <div className="mt-6 pt-4 border-t border-[#E3EAE3] dark:border-[#243B2F] flex items-center justify-between text-xs text-[#718078] dark:text-[#9BB0A5]">
                    <span>Portal Anggota tetap terbuka tanpa gembok</span>
                    <span>{institutionName}</span>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* STEP 1: STANDARD CREDENTIALS PANEL */
            <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-2xl p-6 sm:p-8 shadow-sm">
              {loadingStatus ? (
                <div className="py-12 text-center text-sm text-[#718078] dark:text-[#9BB0A5]">
                  Memuat status sistem...
                </div>
              ) : (
                <>
                  <div className="mb-6 flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-[#26352D] dark:text-[#ECF3EE]">
                        {portal === 'member'
                          ? 'Masuk Portal Anggota'
                          : needsSetup
                          ? 'Aktivasi Super Admin Pertama'
                          : 'Masuk Dashboard Pengelola'}
                      </h2>
                      <p className="text-sm text-[#718078] dark:text-[#9BB0A5] mt-1 leading-relaxed">
                        {portal === 'member'
                          ? 'Gunakan Nomor ID Anggota atau username yang diterbitkan sekretariat untuk mengakses kartu digital Anda.'
                          : needsSetup
                          ? 'Buat akun Super Admin perdana untuk mengelola TPQ Tahfidz Al Bayan. Kata sandi disimpan terenkripsi di server.'
                          : 'Masuk menggunakan akun Super Admin, Admin, atau Operator lembaga.'}
                      </p>
                    </div>
                    {portal === 'admin' && gateToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setGateToken('');
                          setError('');
                        }}
                        title="Kunci kembali gembok Login Admin"
                        aria-label="Kunci kembali Login Admin"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F] text-[#718078] dark:text-[#9BB0A5] hover:text-[#12452F] dark:hover:text-white shrink-0"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Kunci
                      </button>
                    )}
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="mb-5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-800 dark:text-red-200"
                    >
                      {error}
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    {portal === 'admin' && needsSetup && (
                      <div>
                        <label
                          htmlFor="setup-fullname"
                          className="block text-sm font-medium text-[#26352D] dark:text-[#ECF3EE] mb-1.5"
                        >
                          Nama Lengkap Pengelola
                        </label>
                        <input
                          id="setup-fullname"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Ust. Ahmad Fauzi"
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="auth-identifier"
                        className="block text-sm font-medium text-[#26352D] dark:text-[#ECF3EE] mb-1.5"
                      >
                        {portal === 'member' ? 'Nomor ID Anggota atau Username' : 'Username Pengelola'}
                      </label>
                      <input
                        id="auth-identifier"
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={portal === 'member' ? 'Contoh: ALB-STR-2026-001' : 'superadmin'}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="auth-password"
                        className="block text-sm font-medium text-[#26352D] dark:text-[#ECF3EE] mb-1.5"
                      >
                        Kata Sandi
                      </label>
                      <div className="relative">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete={needsSetup ? 'new-password' : 'current-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={needsSetup ? 'Minimal 8 karakter' : 'Masukkan kata sandi'}
                          className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718078] dark:text-[#9BB0A5] hover:text-[#26352D] dark:hover:text-white p-1"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {portal === 'admin' && needsSetup && (
                      <div>
                        <label
                          htmlFor="auth-confirm"
                          className="block text-sm font-medium text-[#26352D] dark:text-[#ECF3EE] mb-1.5"
                        >
                          Konfirmasi Kata Sandi
                        </label>
                        <input
                          id="auth-confirm"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Ulangi kata sandi"
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1813] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full mt-2 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#12452F] text-white text-sm font-semibold hover:bg-[#176B45] disabled:opacity-50"
                    >
                      {submitting
                        ? 'Memproses...'
                        : portal === 'admin' && needsSetup
                        ? 'Aktifkan Super Admin & Lanjutkan'
                        : portal === 'member'
                        ? 'Masuk ke Portal Anggota'
                        : 'Lanjutkan ke Verifikasi MFA'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {/* Inline Apps Script /exec Database Sync inside Login Admin */}
                  {portal === 'admin' && gateToken && (
                    <div className="mt-5 pt-4 border-t border-[#E3EAE3] dark:border-[#243B2F]">
                      <button
                        type="button"
                        aria-expanded={appsScriptOpen}
                        onClick={() => setAppsScriptOpen((v) => !v)}
                        className="w-full flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F] text-left hover:border-[#176B45]/50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Database className="w-4 h-4 text-[#176B45] dark:text-[#C5A45D] shrink-0" />
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-[#26352D] dark:text-[#ECF3EE] truncate">
                              Sinkronisasi Server Apps Script (/exec)
                            </span>
                            <span className="block text-[11px] text-[#718078] dark:text-[#9BB0A5] truncate">
                              {appsCfg?.webAppUrl
                                ? appsCfg.lastSyncStatus || 'URL Web App tersimpan'
                                : 'Hubungkan database Google Sheet langsung'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                              appsCfg?.webAppUrl
                                ? 'bg-[#E5F2E9] dark:bg-[#183528] text-[#176B45] dark:text-[#7ADBA8]'
                                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {appsCfg?.webAppUrl ? 'Terhubung' : 'Belum'}
                          </span>
                          {appsScriptOpen ? (
                            <ChevronUp className="w-4 h-4 text-[#718078]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#718078]" />
                          )}
                        </div>
                      </button>

                      {appsScriptOpen && (
                        <div className="mt-3 p-3.5 rounded-xl bg-[#FAF9F2] dark:bg-[#0D1813] border border-[#E3EAE3] dark:border-[#243B2F] space-y-3">
                          <div>
                            <label
                              htmlFor="login-apps-script-url"
                              className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1"
                            >
                              URL Web App Apps Script (/exec)
                            </label>
                            <input
                              id="login-apps-script-url"
                              type="url"
                              value={scriptUrl}
                              onChange={(e) => setScriptUrl(e.target.value)}
                              placeholder="https://script.google.com/macros/s/.../exec"
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#111F18] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="login-apps-script-secret"
                              className="block text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] mb-1"
                            >
                              Secret Token Apps Script (Opsional)
                            </label>
                            <input
                              id="login-apps-script-secret"
                              type="password"
                              value={scriptSecret}
                              onChange={(e) => setScriptSecret(e.target.value)}
                              placeholder={
                                appsCfg?.hasSecret
                                  ? `Tersimpan (${appsCfg.secretPreview}) · kosongkan untuk mempertahankan`
                                  : 'Kosongkan jika Code.gs tanpa secret'
                              }
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#111F18] text-[#26352D] dark:text-[#ECF3EE] border border-[#E3EAE3] dark:border-[#243B2F] rounded-lg focus:border-[#176B45] focus:outline-none"
                            />
                          </div>

                          <label className="flex items-center gap-2 text-xs text-[#26352D] dark:text-[#CBE0D4] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoSync}
                              onChange={(e) => setAutoSync(e.target.checked)}
                              className="rounded border-[#E3EAE3] text-[#176B45] focus:ring-[#176B45]"
                            />
                            Aktifkan sinkronisasi otomatis ke Google Sheet
                          </label>

                          {scriptFeedback && (
                            <div
                              role="status"
                              className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs border ${
                                scriptFeedback.type === 'success'
                                  ? 'bg-[#E5F2E9] dark:bg-[#163124] border-[#176B45]/30 text-[#12452F] dark:text-[#A4E4C1]'
                                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-200'
                              }`}
                            >
                              {scriptFeedback.type === 'success' && (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              )}
                              <span>{scriptFeedback.text}</span>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={connectingScript || !scriptUrl.trim()}
                              onClick={() => handleConnectAppsScript('connect')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#176B45] hover:bg-[#12452F] text-white text-xs font-semibold disabled:opacity-50"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${connectingScript ? 'animate-spin' : ''}`} />
                              {connectingScript ? 'Menghubungkan...' : 'Hubungkan & Sinkronkan'}
                            </button>
                            {appsCfg?.webAppUrl && (
                              <button
                                type="button"
                                disabled={connectingScript}
                                onClick={() => handleConnectAppsScript('pull')}
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] text-[#26352D] dark:text-[#ECF3EE] text-xs font-semibold hover:bg-[#E5F2E9]/60 disabled:opacity-50"
                              >
                                <CloudDownload className="w-3.5 h-3.5" />
                                Tarik Data
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-5 pt-4 border-t border-[#E3EAE3] dark:border-[#243B2F] flex items-center justify-between text-xs text-[#718078] dark:text-[#9BB0A5]">
                    <button
                      type="button"
                      onClick={() => setHelpOpen(true)}
                      className="inline-flex items-center gap-1.5 hover:text-[#176B45] dark:hover:text-[#C5A45D] font-medium"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      Lupa sandi / Bantuan
                    </button>
                    <span>{institutionName}</span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Help / Forgot Password Modal */}
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-help-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 id="auth-help-title" className="text-base font-bold text-[#26352D] dark:text-[#ECF3EE]">
              Bantuan Akses &amp; Reset Kata Sandi
            </h3>
            <div className="mt-3 space-y-2.5 text-sm text-[#718078] dark:text-[#9BB0A5] leading-relaxed">
              <p>
                <strong className="text-[#26352D] dark:text-[#ECF3EE]">Anggota (Santri / Pengajar / Pengurus):</strong> Akun Portal Anggota
                dibuat dan diaktifkan oleh Super Admin pada menu <em>Manajemen Akun</em>. Hubungi Sekretariat TPQ
                Tahfidz Al Bayan apabila Anda lupa kata sandi untuk dilakukan reset secara aman.
              </p>
              <p>
                <strong className="text-[#26352D] dark:text-[#ECF3EE]">Pengelola Lembaga:</strong> Login Admin dilindungi oleh
                verifikasi MFA &amp; Kode PIN Keamanan 6 digit. Super Admin dapat memperbarui Password MFA dan PIN pada menu Pengaturan Lembaga.
              </p>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#12452F] text-white text-sm font-semibold hover:bg-[#176B45]"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
