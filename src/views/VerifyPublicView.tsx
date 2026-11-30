import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Phone,
  ShieldAlert,
  ShieldX,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { VerificationResult } from '../types';
import { formatIndonesianDate } from '../utils/domain';

interface VerifyPublicViewProps {
  token: string;
  onBackToApp: () => void;
}

export const VerifyPublicView: React.FC<VerifyPublicViewProps> = ({ token, onBackToApp }) => {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    api
      .verifyToken(token)
      .then((data) => setResult(data))
      .catch((err: any) => {
        setResult(null);
        setError(err?.message || 'Kartu identitas tidak ditemukan.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const statusMeta = (code: VerificationResult['statusCode']) => {
    switch (code) {
      case 'ACTIVE':
        return {
          title: 'IDENTITAS TERVERIFIKASI AKTIF',
          subtitle: 'Kartu identitas ini resmi, sah, dan aktif terdaftar di lembaga.',
          bg: 'bg-[#E5F2E9]',
          border: 'border-[#176B45]/30',
          text: 'text-[#12452F]',
          Icon: CheckCircle2,
        };
      case 'PENDING':
        return {
          title: 'MENUNGGU VERIFIKASI',
          subtitle: 'Kartu masih dalam tahap draf atau menunggu pengesahan pimpinan.',
          bg: 'bg-amber-50',
          border: 'border-amber-300',
          text: 'text-amber-900',
          Icon: Clock,
        };
      case 'EXPIRED':
        return {
          title: 'MASA BERLAKU KARTU HABIS',
          subtitle: 'Masa berlaku kartu identitas ini telah berakhir. Mohon perbarui di sekretariat.',
          bg: 'bg-amber-50',
          border: 'border-amber-300',
          text: 'text-amber-900',
          Icon: ShieldAlert,
        };
      case 'REVOKED':
        return {
          title: 'KARTU DICABUT',
          subtitle: 'Kartu ini telah dicabut oleh pengelola lembaga dan tidak berlaku lagi.',
          bg: 'bg-red-50',
          border: 'border-red-300',
          text: 'text-red-900',
          Icon: ShieldX,
        };
      default:
        return {
          title: 'KARTU TIDAK AKTIF',
          subtitle: 'Status kartu atau keanggotaan saat ini nonaktif.',
          bg: 'bg-red-50',
          border: 'border-red-300',
          text: 'text-red-900',
          Icon: XCircle,
        };
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F2] islamic-lattice-subtle py-8 px-4">
      <div className="max-w-xl mx-auto">
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#12452F] hover:text-[#176B45]"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Portal Al Bayan
          </button>
          <span className="text-xs text-[#718078] font-mono">Verifikasi Resmi QR</span>
        </div>

        <div className="bg-white border border-[#E3EAE3] rounded-2xl overflow-hidden shadow-sm">
          {/* Header Lembaga */}
          <div className="bg-[#12452F] px-6 py-5 text-white flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center">
              <img
                src={result?.institutionLogo || '/src/assets/images/albayan_logo_1796005074570.jpg'}
                alt="Logo TPQ Tahfidz Al Bayan"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h1 className="text-base font-bold leading-snug">
                {result?.institutionName || 'TPQ Tahfidz Al Bayan'}
              </h1>
              <p className="text-xs text-[#E5F2E9]/85 mt-0.5">
                Sistem Verifikasi Keabsahan Kartu Identitas Digital
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {loading ? (
              <div className="py-12 text-center text-sm text-[#718078]">
                Memeriksa keabsahan token kartu...
              </div>
            ) : error || !result ? (
              <div className="rounded-xl bg-red-50 border border-red-200 p-6 text-center">
                <XCircle className="w-10 h-10 text-red-600 mx-auto" />
                <h2 className="mt-3 text-base font-bold text-red-900">Identitas Tidak Valid</h2>
                <p className="mt-1.5 text-sm text-red-800">{error}</p>
              </div>
            ) : (
              <>
                {(() => {
                  const meta = statusMeta(result.statusCode);
                  const Icon = meta.Icon;
                  return (
                    <div
                      data-testid="verify-status-banner"
                      className={`rounded-xl border ${meta.bg} ${meta.border} ${meta.text} p-4 flex items-start gap-3.5`}
                    >
                      <Icon className="w-6 h-6 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold tracking-wide">{meta.title}</div>
                        <p className="text-xs mt-1 opacity-90">{meta.subtitle}</p>
                      </div>
                    </div>
                  );
                })()}

                {/* Public Member Identity */}
                <div className="mt-6 flex flex-col sm:flex-row items-center sm:items-start gap-5 pb-6 border-b border-[#E3EAE3]">
                  <div className="w-24 h-28 rounded-xl overflow-hidden bg-[#E5F2E9] border border-[#E3EAE3] shrink-0 flex items-center justify-center">
                    {result.photoUrl ? (
                      <img
                        src={result.photoUrl}
                        alt={result.fullName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-2xl font-bold text-[#176B45]">
                        {result.fullName
                          .split(' ')
                          .slice(0, 2)
                          .map((s) => s[0])
                          .join('')
                          .toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="text-center sm:text-left flex-1">
                    <div className="text-xs font-semibold text-[#176B45] tracking-wide">
                      {result.category} · Versi v{result.version}
                    </div>
                    <h2 className="text-xl font-bold text-[#26352D] mt-1">{result.fullName}</h2>
                    <div className="text-sm font-mono font-semibold text-[#12452F] mt-1 tabular-nums">
                      {result.memberCode}
                    </div>
                    <div className="text-sm text-[#718078] mt-1">{result.classOrRole}</div>
                  </div>
                </div>

                {/* Structured verification metadata */}
                <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="border-b border-[#E3EAE3] pb-3">
                    <dt className="text-xs text-[#718078]">Status Kartu</dt>
                    <dd className="font-semibold text-[#26352D] mt-0.5">
                      {result.cardStatus} ({result.statusCode})
                    </dd>
                  </div>
                  <div className="border-b border-[#E3EAE3] pb-3">
                    <dt className="text-xs text-[#718078]">Status Keanggotaan</dt>
                    <dd className="font-semibold text-[#26352D] mt-0.5">{result.memberStatus}</dd>
                  </div>
                  <div className="border-b border-[#E3EAE3] pb-3">
                    <dt className="text-xs text-[#718078]">Tanggal Penerbitan</dt>
                    <dd className="font-medium text-[#26352D] mt-0.5 tabular-nums">
                      {formatIndonesianDate(result.issuedAt)}
                    </dd>
                  </div>
                  <div className="border-b border-[#E3EAE3] pb-3">
                    <dt className="text-xs text-[#718078]">Berlaku Hingga</dt>
                    <dd className="font-medium text-[#26352D] mt-0.5 tabular-nums">
                      {formatIndonesianDate(result.expiresAt)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 pt-4 text-xs text-[#718078] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>{result.institutionAddress}</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#12452F] whitespace-nowrap">
                    <Phone className="w-3.5 h-3.5" />
                    {result.institutionWhatsapp}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
