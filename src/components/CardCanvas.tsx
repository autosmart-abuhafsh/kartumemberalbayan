import React, { useEffect, useRef, useState } from 'react';
import type {
  CardElement,
  CardSide,
  CardTemplate,
  InstitutionSettings,
  Member,
  MemberCard,
} from '../types';
import { buildVerificationUrl, generateQrDataUrl } from '../utils/cardRenderer';
import { resolveDynamicFieldValue } from '../utils/domain';

interface CardCanvasProps {
  template: CardTemplate;
  side: CardSide;
  member: Member | null;
  card: MemberCard | null;
  settings: InstitutionSettings;
  widthPx?: number;
  interactive?: boolean;
  selectedElementId?: string | null;
  onSelectElement?: (id: string | null) => void;
  onUpdateElement?: (id: string, patch: Partial<CardElement>) => void;
}

export const CardCanvas: React.FC<CardCanvasProps> = ({
  template,
  side,
  member,
  card,
  settings,
  widthPx = 540,
  interactive = false,
  selectedElementId = null,
  onSelectElement,
  onUpdateElement,
}) => {
  const logicalW = template.orientation === 'portrait' ? 638 : 1011;
  const logicalH = template.orientation === 'portrait' ? 1011 : 638;
  const scale = widthPx / logicalW;
  const heightPx = Math.round(logicalH * scale);

  const [qrUrl, setQrUrl] = useState<string>('');
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const verifyUrl = card?.verificationToken
    ? buildVerificationUrl(card.verificationToken)
    : buildVerificationUrl('preview-sample-token');

  useEffect(() => {
    let mounted = true;
    generateQrDataUrl(verifyUrl, 260)
      .then((url) => {
        if (mounted) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [verifyUrl]);

  useEffect(() => {
    if (!interactive || !onUpdateElement) return;
    const handlePointerMove = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state) return;
      const dx = Math.round((e.clientX - state.startX) / scale);
      const dy = Math.round((e.clientY - state.startY) / scale);
      if (state.mode === 'move') {
        onUpdateElement(state.id, {
          x: Math.max(-100, Math.min(logicalW - 10, state.origX + dx)),
          y: Math.max(-100, Math.min(logicalH - 10, state.origY + dy)),
        });
      } else {
        onUpdateElement(state.id, {
          width: Math.max(24, state.origW + dx),
          height: Math.max(8, state.origH + dy),
        });
      }
    };
    const handlePointerUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [interactive, onUpdateElement, scale, logicalW, logicalH]);

  const bg = side === 'front' ? template.frontBackground : template.backBackground;
  const bgStyle: React.CSSProperties =
    bg.type === 'gradient' && bg.gradientTo
      ? { background: `linear-gradient(${bg.gradientAngle ?? 135}deg, ${bg.color}, ${bg.gradientTo})` }
      : { backgroundColor: bg.color || '#12452F' };

  const visibleElements = [...template.elements]
    .filter((el) => el.side === side && el.visible)
    .sort((a, b) => a.zIndex - b.zIndex);

  const logoSrc = card?.snapshot?.institutionLogo || settings.logoUrl;
  const photoSrc = card?.snapshot?.photoUrl || member?.photoUrl || '';
  const sigSrc = card?.snapshot?.signatureUrl || settings.signatureUrl;
  const stampSrc = card?.snapshot?.stampUrl || settings.stampUrl;
  const initials = (card?.snapshot?.fullName || member?.fullName || 'AB')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div
      data-testid={`card-canvas-${side}`}
      className="relative overflow-hidden select-none shadow-lg border border-[#C5A45D]/45"
      style={{
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        borderRadius: `${Math.round(30 * scale)}px`,
        ...bgStyle,
      }}
      onClick={() => {
        if (interactive && onSelectElement) onSelectElement(null);
      }}
    >
      {/* Background custom image */}
      {bg.type === 'image' && bg.imageUrl && (
        <img
          src={bg.imageUrl}
          alt="Latar kartu"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      )}

      {/* Subtle metallic sheen overlay */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(125deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.0) 42%, rgba(197,164,93,0.09) 100%)',
        }}
      />

      {/* Subtle Islamic geometric pattern overlay */}
      {bg.ornamentPattern !== 'none' && bg.ornamentOpacity > 0 && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox={`0 0 ${logicalW} ${logicalH}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id={`pat-${template.id}-${side}-${bg.ornamentPattern}`}
              width={bg.ornamentPattern === 'stars' ? 96 : 74}
              height={bg.ornamentPattern === 'stars' ? 96 : 74}
              patternUnits="userSpaceOnUse"
            >
              {bg.ornamentPattern === 'waves' ? (
                <path
                  d="M0 37 Q 18.5 18, 37 37 T 74 37"
                  fill="none"
                  stroke={bg.ornamentColor}
                  strokeWidth="1.4"
                  strokeOpacity={bg.ornamentOpacity}
                />
              ) : bg.ornamentPattern === 'arch' ? (
                <path
                  d="M0 74 Q 37 14 74 74"
                  fill="none"
                  stroke={bg.ornamentColor}
                  strokeWidth="1.4"
                  strokeOpacity={bg.ornamentOpacity}
                />
              ) : (
                <g
                  fill="none"
                  stroke={bg.ornamentColor}
                  strokeWidth="1.2"
                  strokeOpacity={bg.ornamentOpacity}
                >
                  <rect x="20" y="20" width="34" height="34" />
                  <rect x="20" y="20" width="34" height="34" transform="rotate(45 37 37)" />
                  <circle cx="37" cy="37" r="9" />
                </g>
              )}
            </pattern>
          </defs>
          <rect
            width={logicalW}
            height={logicalH}
            fill={`url(#pat-${template.id}-${side}-${bg.ornamentPattern})`}
          />
        </svg>
      )}

      {/* Executive Inner Guilloche Security Frame */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox={`0 0 ${logicalW} ${logicalH}`}
        aria-hidden="true"
      >
        <rect
          x="14"
          y="14"
          width={logicalW - 28}
          height={logicalH - 28}
          rx="20"
          fill="none"
          stroke={bg.ornamentColor || '#C5A45D'}
          strokeOpacity="0.28"
          strokeWidth="1.4"
        />
      </svg>

      {/* Scaled logical layer */}
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          width: `${logicalW}px`,
          height: `${logicalH}px`,
          transform: `scale(${scale})`,
        }}
      >
        {visibleElements.map((el) => {
          const isSelected = interactive && selectedElementId === el.id;
          const commonStyle: React.CSSProperties = {
            position: 'absolute',
            left: `${el.x}px`,
            top: `${el.y}px`,
            width: `${el.width}px`,
            height: `${el.height}px`,
            zIndex: el.zIndex,
            opacity: el.opacity ?? 1,
            cursor: interactive ? 'move' : 'default',
          };

          const startDrag = (mode: 'move' | 'resize') => (e: React.PointerEvent) => {
            if (!interactive) return;
            e.stopPropagation();
            if (onSelectElement) onSelectElement(el.id);
            dragRef.current = {
              id: el.id,
              mode,
              startX: e.clientX,
              startY: e.clientY,
              origX: el.x,
              origY: el.y,
              origW: el.width,
              origH: el.height,
            };
          };

          let content: React.ReactNode = null;

          if (el.type === 'shape' || el.type === 'line') {
            content = (
              <div
                className="w-full h-full"
                style={{
                  backgroundColor: el.backgroundColor || '#C5A45D',
                  borderRadius: `${el.borderRadius || 0}px`,
                }}
              />
            );
          } else if (el.type === 'chip') {
            const chipBase = el.color || '#D8B767';
            content = (
              <svg viewBox="0 0 84 60" className="w-full h-full" aria-hidden="true">
                <defs>
                  <linearGradient id={`chipGrad-${el.id}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#F8E7B0" />
                    <stop offset="50%" stopColor={chipBase} />
                    <stop offset="100%" stopColor="#9C7A33" />
                  </linearGradient>
                </defs>
                <rect x="2" y="2" width="80" height="56" rx="9" fill={`url(#chipGrad-${el.id})`} stroke="#FFF4D2" strokeWidth="1.2" />
                <path d="M2 22 H26 M2 38 H26 M58 22 H82 M58 38 H82 M32 2 V58 M52 2 V58" stroke="#6E531B" strokeOpacity="0.65" strokeWidth="1.5" fill="none" />
                <rect x="28" y="18" width="28" height="24" rx="4" fill="none" stroke="#6E531B" strokeOpacity="0.65" strokeWidth="1.5" />
              </svg>
            );
          } else if (el.type === 'ornament') {
            content = (
              <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
                <g fill="none" stroke={el.color || '#C5A45D'} strokeWidth="2.4">
                  <rect x="20" y="20" width="60" height="60" />
                  <rect x="20" y="20" width="60" height="60" transform="rotate(45 50 50)" />
                  <circle cx="50" cy="50" r="18" />
                </g>
              </svg>
            );
          } else if (el.type === 'logo') {
            content = (
              <div
                className="w-full h-full overflow-hidden flex items-center justify-center p-1"
                style={{
                  backgroundColor: el.backgroundColor || '#FFFFFF',
                  borderRadius: `${el.borderRadius || 12}px`,
                  border: el.borderWidth ? `${el.borderWidth}px solid ${el.borderColor || '#C5A45D'}` : undefined,
                }}
              >
                {logoSrc ? (
                  <img
                    src={logoSrc}
                    alt="Logo lembaga"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : (
                  <span className="font-bold text-[#12452F] text-lg">AB</span>
                )}
              </div>
            );
          } else if (el.type === 'photo') {
            content = (
              <div
                className="w-full h-full overflow-hidden flex items-center justify-center bg-[#E5F2E9]"
                style={{
                  borderRadius: `${el.borderRadius || 16}px`,
                  border: el.borderWidth ? `${el.borderWidth}px solid ${el.borderColor || '#C5A45D'}` : undefined,
                }}
              >
                {photoSrc ? (
                  <img
                    src={photoSrc}
                    alt="Foto anggota"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <span className="text-[64px] font-bold text-[#176B45] tracking-tight">{initials}</span>
                )}
              </div>
            );
          } else if (el.type === 'qr') {
            content = (
              <div
                className="w-full h-full overflow-hidden flex items-center justify-center p-2"
                style={{
                  backgroundColor: el.backgroundColor || '#FFFFFF',
                  borderRadius: `${el.borderRadius || 12}px`,
                  border: el.borderWidth ? `${el.borderWidth}px solid ${el.borderColor || '#C5A45D'}` : undefined,
                }}
              >
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt="QR Code Verifikasi"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : (
                  <span className="text-xs text-[#718078]">QR</span>
                )}
              </div>
            );
          } else if (el.type === 'signature') {
            content = sigSrc ? (
              <img
                src={sigSrc}
                alt="Tanda tangan pimpinan"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain pointer-events-none"
              />
            ) : (
              <svg viewBox="0 0 240 80" className="w-full h-full" aria-hidden="true">
                <path
                  d="M24 52 C 84 8, 132 74, 216 36"
                  fill="none"
                  stroke="#1C2E45"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </svg>
            );
          } else if (el.type === 'stamp') {
            content = stampSrc ? (
              <img
                src={stampSrc}
                alt="Stempel lembaga"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain pointer-events-none"
              />
            ) : (
              <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
                <circle cx="60" cy="60" r="52" fill="none" stroke="#176B45" strokeWidth="2.6" />
                <circle cx="60" cy="60" r="40" fill="none" stroke="#176B45" strokeWidth="1.6" />
                <text
                  x="60"
                  y="56"
                  textAnchor="middle"
                  fill="#176B45"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  AL BAYAN
                </text>
                <text
                  x="60"
                  y="73"
                  textAnchor="middle"
                  fill="#176B45"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  TAHFIDZ
                </text>
              </svg>
            );
          } else if (el.type === 'field' || el.type === 'text') {
            const textValue =
              el.type === 'field' && el.fieldKey
                ? resolveDynamicFieldValue(el.fieldKey, member, card, settings)
                : el.text || '';
            content = (
              <div
                className="w-full h-full whitespace-pre-line overflow-hidden"
                style={{
                  fontFamily: `"${el.fontFamily || 'Plus Jakarta Sans'}", sans-serif`,
                  fontSize: `${el.fontSize || 20}px`,
                  fontWeight: el.fontWeight || 500,
                  color: el.color || '#FFFFFF',
                  backgroundColor: el.backgroundColor || 'transparent',
                  borderRadius: el.borderRadius ? `${el.borderRadius}px` : undefined,
                  textAlign: el.textAlign || 'left',
                  letterSpacing: el.letterSpacing ? `${el.letterSpacing}px` : undefined,
                  lineHeight: el.backgroundColor ? `${el.height}px` : 1.34,
                  paddingLeft: el.backgroundColor ? '10px' : undefined,
                  paddingRight: el.backgroundColor ? '10px' : undefined,
                }}
              >
                {textValue}
              </div>
            );
          }

          return (
            <div
              key={el.id}
              style={commonStyle}
              onPointerDown={startDrag('move')}
              onClick={(e) => {
                if (interactive) {
                  e.stopPropagation();
                  onSelectElement?.(el.id);
                }
              }}
              className={
                isSelected
                  ? 'ring-3 ring-[#C5A45D] ring-offset-2 ring-offset-transparent'
                  : interactive
                  ? 'hover:ring-2 hover:ring-white/60'
                  : ''
              }
            >
              {content}
              {isSelected && (
                <div
                  onPointerDown={startDrag('resize')}
                  title="Tarik untuk ubah ukuran"
                  className="absolute -bottom-2 -right-2 w-5 h-5 rounded-sm bg-[#C5A45D] border-2 border-[#12452F] cursor-nwse-resize"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
