import React from 'react';

/**
 * Lightweight, GPU-composited animated ambient background.
 * Animates strictly `transform` and `opacity` on isolated layers so UI interactions stay responsive.
 */
export const AnimatedBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      style={{ contain: 'strict' }}
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 no-print"
    >
      {/* Static soft radial atmosphere (zero per-frame repaint cost) */}
      <div className="absolute -top-28 -left-24 w-[420px] h-[420px] sm:w-[540px] sm:h-[540px] rounded-full bg-[radial-gradient(circle,rgba(23,107,69,0.12)_0%,rgba(23,107,69,0.03)_55%,transparent_75%)] dark:bg-[radial-gradient(circle,rgba(23,107,69,0.24)_0%,rgba(18,69,47,0.06)_55%,transparent_75%)]" />
      <div className="absolute -bottom-32 -right-24 w-[440px] h-[440px] sm:w-[560px] sm:h-[560px] rounded-full bg-[radial-gradient(circle,rgba(197,164,93,0.14)_0%,rgba(197,164,93,0.03)_55%,transparent_75%)] dark:bg-[radial-gradient(circle,rgba(197,164,93,0.12)_0%,rgba(197,164,93,0.03)_55%,transparent_75%)]" />

      {/* Lightweight rotating geometric Rub-el-Hizb outline top-right */}
      <svg
        viewBox="0 0 200 200"
        className="animate-albayan-orbit absolute top-14 -right-20 w-72 h-72 sm:w-88 sm:h-88 opacity-[0.06] dark:opacity-[0.08] text-[#176B45] dark:text-[#C5A45D]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
      >
        <rect x="44" y="44" width="112" height="112" />
        <rect x="44" y="44" width="112" height="112" transform="rotate(45 100 100)" />
        <circle cx="100" cy="100" r="34" />
        <circle cx="100" cy="100" r="68" strokeDasharray="4 6" />
      </svg>

      {/* Secondary counter-rotating motif bottom-left */}
      <svg
        viewBox="0 0 200 200"
        className="animate-albayan-orbit-reverse absolute -bottom-20 -left-16 w-64 h-64 sm:w-76 sm:h-76 opacity-[0.05] dark:opacity-[0.07] text-[#C5A45D]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
      >
        <rect x="52" y="52" width="96" height="96" />
        <rect x="52" y="52" width="96" height="96" transform="rotate(45 100 100)" />
        <circle cx="100" cy="100" r="24" />
      </svg>
    </div>
  );
};
