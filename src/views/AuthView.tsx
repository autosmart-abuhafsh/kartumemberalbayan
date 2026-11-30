import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, HelpCircle, QrCode, ShieldCheck, UserCheck } from 'lucide-react';
import { api, type AuthUser, setAuthToken } from '../api';

interface AuthViewProps {
  onAuthenticated: (user: AuthUser) => void;
  onOpenVerifyLookup: (token: string) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated, onOpenVerifyLookup }) => {
  const [portal, setPortal] = useState<'admin' | 'member'>('admin');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [institutionName, setInstitutionName] = useState('TPQ Tahfidz Al Bayan');
  const [institutionLogo, setInstitutionLogo] = useState('/src/assets/images/albayan_logo_1796005074570.jpg');
  const [institutionTagline, setInstitutionTagline] = useState('Sistem Manajemen Anggota & Kartu Identitas Digital');
  const [loadingStatus, setLoadingStatus] = useState(true);

  // Login / Setup fields
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('Super Admin Al Bayan');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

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
      .catch(() => {})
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
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await api.login({
          identifier: identifier.trim(),
          password,
          portal,
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memproses autentikasi.');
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
    <div className="min-h-screen bg-[#FAF9F2] flex flex-col lg:flex-row">
      {/* Left architectural showcase column */}
      <div className="relative lg:w-[48%] xl:w-[52%] min-h-[260px] lg:min-h-screen bg-[#12452F] overflow-hidden flex flex-col justify-between p-8 lg:p-12 text-white">
        <img
          src="/src/assets/images/login_architecture_1796005079557.jpg"
          alt="Lingkungan pendidikan Islam TPQ Tahfidz Al Bayan"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#12452F] via-[#12452F]/75 to-[#12452F]/50" />

        {/* Brand top */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center shrink-0">
            <img
              src={institutionLogo}
              alt={institutionName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight block leading-tight">AL BAYAN</span>
            <span className="text-xs text-[#E5F2E9]/85">{institutionName}</span>
          </div>
        </div>

        {/* Center editorial copy */}
        <div className="relative z-10 my-10 lg:my-0 max-w-lg">
          <p className="text-xs font-semibold tracking-widest uppercase text-[#C5A45D] mb-3">
            Digital Member Card & Identity System
          </p>
          <h1
            className="text-3xl lg:text-4xl font-bold leading-tight tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Pusat Identitas Digital Santri, Pengajar, dan Pengurus.
          </h1>
          <p className="mt-4 text-sm lg:text-base text-[#E5F2E9]/85 leading-relaxed">
            {institutionTagline}. Kelola database keanggotaan terstruktur, rancang kartu CR80 dua sisi secara visual,
            dan verifikasi keabsahan identitas secara instan melalui QR Code unik.
          </p>

          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-6">
            <div>
              <div className="text-lg font-bold text-[#C5A45D] tabular-nums">CR80</div>
              <div className="text-xs text-[#E5F2E9]/80 mt-0.5">Standar 85,6 × 53,98 mm</div>
            </div>
            <div>
              <div className="text-lg font-bold text-[#C5A45D]">2 Sisi</div>
              <div className="text-xs text-[#E5F2E9]/80 mt-0.5">Custom Visual Designer</div>
            </div>
            <div>
              <div className="text-lg font-bold text-[#C5A45D]">QR Live</div>
              <div className="text-xs text-[#E5F2E9]/80 mt-0.5">Verifikasi Token Unik</div>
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
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md">
          {/* Portal Switcher */}
          <div
            role="tablist"
            aria-label="Pilih portal masuk"
            className="grid grid-cols-2 gap-1 p-1 bg-[#E5F2E9]/70 border border-[#E3EAE3] rounded-xl mb-8"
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
                  : 'text-[#26352D] hover:text-[#12452F]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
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
                  : 'text-[#26352D] hover:text-[#12452F]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              Portal Anggota
            </button>
          </div>

          <div className="bg-white border border-[#E3EAE3] rounded-2xl p-6 sm:p-8 shadow-sm">
            {loadingStatus ? (
              <div className="py-12 text-center text-sm text-[#718078]">Memuat status sistem...</div>
            ) : (
              <>
                <div className="mb-6">
                  <h2 className="text-xl font-bold text-[#26352D]">
                    {portal === 'member'
                      ? 'Masuk Portal Anggota'
                      : needsSetup
                      ? 'Aktivasi Super Admin Pertama'
                      : 'Masuk Dashboard Pengelola'}
                  </h2>
                  <p className="text-sm text-[#718078] mt-1 leading-relaxed">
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
                    className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
                  >
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {portal === 'admin' && needsSetup && (
                    <div>
                      <label htmlFor="setup-fullname" className="block text-sm font-medium text-[#26352D] mb-1.5">
                        Nama Lengkap Pengelola
                      </label>
                      <input
                        id="setup-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ust. Ahmad Fauzi"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3EAE3] rounded-lg focus:border-[#176B45] focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-identifier" className="block text-sm font-medium text-[#26352D] mb-1.5">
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
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3EAE3] rounded-lg focus:border-[#176B45] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-sm font-medium text-[#26352D] mb-1.5">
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
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-[#E3EAE3] rounded-lg focus:border-[#176B45] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718078] hover:text-[#26352D] p-1"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {portal === 'admin' && needsSetup && (
                    <div>
                      <label htmlFor="auth-confirm" className="block text-sm font-medium text-[#26352D] mb-1.5">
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
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3EAE3] rounded-lg focus:border-[#176B45] focus:outline-none"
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
                      ? 'Aktifkan Super Admin & Masuk'
                      : portal === 'member'
                      ? 'Masuk ke Portal Anggota'
                      : 'Masuk Dashboard Admin'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="mt-6 pt-5 border-t border-[#E3EAE3] flex items-center justify-between text-xs text-[#718078]">
                  <button
                    type="button"
                    onClick={() => setHelpOpen(true)}
                    className="inline-flex items-center gap-1.5 hover:text-[#176B45] font-medium"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Lupa sandi / Bantuan
                  </button>
                  <span>{institutionName}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Help / Forgot Password Modal */}
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-help-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12452F]/40 backdrop-blur-[2px] p-4"
        >
          <div className="bg-white border border-[#E3EAE3] rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 id="auth-help-title" className="text-base font-bold text-[#26352D]">
              Bantuan Akses & Reset Kata Sandi
            </h3>
            <div className="mt-3 space-y-2.5 text-sm text-[#718078] leading-relaxed">
              <p>
                <strong className="text-[#26352D]">Anggota (Santri / Pengajar / Pengurus):</strong> Akun Portal Anggota
                dibuat dan diaktifkan oleh Super Admin pada menu <em>Manajemen Akun</em>. Hubungi Sekretariat TPQ
                Tahfidz Al Bayan apabila Anda lupa kata sandi untuk dilakukan reset secara aman.
              </p>
              <p>
                <strong className="text-[#26352D]">Pengelola Lembaga:</strong> Super Admin dapat mengatur ulang kata
                sandi akun Admin, Operator, dan Anggota langsung dari halaman Manajemen Akun.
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
