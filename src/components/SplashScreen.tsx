import React, { useEffect, useState } from 'react';
import { OFFICIAL_LOGO_URL } from '../utils/domain';

interface SplashScreenProps {
  logoUrl?: string;
  institutionName?: string;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  logoUrl = OFFICIAL_LOGO_URL,
  institutionName = 'TPQ Tahfidz Al Bayan',
  onFinish,
}) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 3150);
    const doneTimer = window.setTimeout(() => onFinish(), 3600);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      role="status"
      aria-label="Memuat sistem AL BAYAN"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1C14] via-[#12452F] to-[#0E2F21] text-white px-6 transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle geometric backdrop */}
      <div className="absolute inset-0 islamic-lattice-dark opacity-50 pointer-events-none" />
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* Crest with expanding aura ring */}
        <div className="relative flex items-center justify-center mb-7">
          <span className="absolute inset-0 -m-3 rounded-full border border-[#C5A45D]/50 animate-albayan-pulse-ring" />
          <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-white p-2 shadow-2xl ring-4 ring-[#C5A45D]/70 overflow-hidden flex items-center justify-center">
            <img
              src={logoUrl || OFFICIAL_LOGO_URL}
              alt={institutionName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
        </div>

        <p className="text-[11px] font-semibold tracking-[0.25em] uppercase text-[#C5A45D]">
          Digital Identity System
        </p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          AL BAYAN
        </h1>
        <p className="mt-1 text-sm text-[#E5F2E9]/85">{institutionName}</p>

        {/* GPU-composited scaleX progress bar */}
        <div className="mt-7 w-full max-w-[240px]">
          <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
            <div className="h-full w-full rounded-full bg-gradient-to-r from-[#C5A45D] via-[#F2D99B] to-[#C5A45D] animate-albayan-progress" />
          </div>
          <p className="mt-2.5 text-xs text-[#E5F2E9]/70">
            Menyiapkan portal anggota &amp; kartu identitas...
          </p>
        </div>
      </div>
    </div>
  );
};
