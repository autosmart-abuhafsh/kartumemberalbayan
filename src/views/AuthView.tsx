import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { api, type AuthUser, setAuthToken } from '../api';
import { ThemeToggleButton } from '../components/ThemeContext';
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
          ) : (
            /* STEP 1: STANDARD CREDENTIALS PANEL */
            <div className="bg-white dark:bg-[#111F18] border border-[#E3EAE3] dark:border-[#243B2F] rounded-2xl p-6 sm:p-8 shadow-sm">
              {loadingStatus ? (
                <div className="py-12 text-center text-sm text-[#718078] dark:text-[#9BB0A5]">
                  Memuat status sistem...
                </div>
              ) : (
                <>
                  <div className="mb-6">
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

                  <div className="mt-6 pt-5 border-t border-[#E3EAE3] dark:border-[#243B2F] flex items-center justify-between text-xs text-[#718078] dark:text-[#9BB0A5]">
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
