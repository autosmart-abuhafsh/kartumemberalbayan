import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Row as ExcelRow } from 'write-excel-file/browser';
import type {
  CardElement,
  CardSide,
  CardTemplate,
  InstitutionSettings,
  Member,
  MemberCard,
} from '../types';
import {
  computeCardDimensionsPx,
  CR80_HEIGHT_MM,
  CR80_WIDTH_MM,
  formatIndonesianDate,
  getMemberClassOrRole,
  resolveDynamicFieldValue,
} from './domain';

export function buildVerificationUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  return `${origin}/verify/${token}`;
}

export async function generateQrDataUrl(text: string, size = 320): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 1,
    color: { dark: '#12452F', light: '#FFFFFF' },
    errorCorrectionLevel: 'M',
  });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawRubElHizb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  opacity: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.globalAlpha = opacity;
  ctx.lineWidth = Math.max(1.5, radius * 0.03);
  const side = radius * 1.35;
  ctx.strokeRect(-side / 2, -side / 2, side, side);
  ctx.rotate(Math.PI / 4);
  ctx.strokeRect(-side / 2, -side / 2, side, side);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pattern: string,
  color: string,
  opacity: number
) {
  if (!pattern || pattern === 'none' || opacity <= 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = opacity;
  ctx.lineWidth = 1.4;

  if (pattern === 'lattice' || pattern === 'stars') {
    const step = pattern === 'stars' ? 96 : 74;
    for (let x = 0; x <= width + step; x += step) {
      for (let y = 0; y <= height + step; y += step) {
        drawRubElHizb(ctx, x, y, step * 0.3, color, opacity);
      }
    }
  } else if (pattern === 'arch') {
    const step = 120;
    for (let x = 0; x <= width + step; x += step) {
      ctx.beginPath();
      ctx.arc(x, height, step * 0.65, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + step / 2, 0, step * 0.65, 0, Math.PI);
      ctx.stroke();
    }
  } else if (pattern === 'waves') {
    for (let y = 40; y < height; y += 64) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 24) {
        const wy = y + Math.sin(x * 0.015) * 14;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  align: 'left' | 'center' | 'right'
) {
  const paragraphs = text.split('\n');
  let cursorY = y;
  for (const para of paragraphs) {
    const words = para.split(' ');
    let line = '';
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        const drawX = align === 'center' ? x + maxWidth / 2 : align === 'right' ? x + maxWidth : x;
        ctx.fillText(line, drawX, cursorY);
        line = words[i];
        cursorY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      const drawX = align === 'center' ? x + maxWidth / 2 : align === 'right' ? x + maxWidth : x;
      ctx.fillText(line, drawX, cursorY);
      cursorY += lineHeight;
    }
  }
}

/**
 * Renders a single card side onto an offscreen 300-DPI HTML5 Canvas and returns PNG Data URL.
 */
export async function renderCardSideToDataUrl(params: {
  template: CardTemplate;
  side: CardSide;
  member: Member | null;
  card: MemberCard | null;
  settings: InstitutionSettings;
  dpi?: number;
}): Promise<string> {
  const { template, side, member, card, settings, dpi = 300 } = params;
  const dims = computeCardDimensionsPx(template.orientation, template.widthMm, template.heightMm, dpi);
  const logicalW = template.orientation === 'portrait' ? 638 : 1011;
  const logicalH = template.orientation === 'portrait' ? 1011 : 638;

  const canvas = document.createElement('canvas');
  canvas.width = dims.widthPx;
  canvas.height = dims.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia.');

  const scaleX = dims.widthPx / logicalW;
  const scaleY = dims.heightPx / logicalH;
  ctx.scale(scaleX, scaleY);

  const bg = side === 'front' ? template.frontBackground : template.backBackground;

  // 1. Background fill
  if (bg.type === 'gradient' && bg.gradientTo) {
    const angleRad = ((bg.gradientAngle ?? 135) * Math.PI) / 180;
    const x1 = logicalW / 2 - (Math.cos(angleRad) * logicalW) / 2;
    const y1 = logicalH / 2 - (Math.sin(angleRad) * logicalH) / 2;
    const x2 = logicalW / 2 + (Math.cos(angleRad) * logicalW) / 2;
    const y2 = logicalH / 2 + (Math.sin(angleRad) * logicalH) / 2;
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, bg.color || '#12452F');
    grad.addColorStop(1, bg.gradientTo);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, logicalW, logicalH);
  } else {
    ctx.fillStyle = bg.color || '#12452F';
    ctx.fillRect(0, 0, logicalW, logicalH);
  }

  if (bg.type === 'image' && bg.imageUrl) {
    const bgImg = await loadImage(bg.imageUrl);
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, logicalW, logicalH);
    }
  }

  // 2. Subtle metallic sheen & Islamic geometric pattern overlay
  const sheen = ctx.createLinearGradient(0, 0, logicalW, logicalH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(197,164,93,0.09)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, logicalW, logicalH);

  drawBackgroundPattern(ctx, logicalW, logicalH, bg.ornamentPattern, bg.ornamentColor, bg.ornamentOpacity);

  // Executive inner security border
  ctx.save();
  ctx.strokeStyle = bg.ornamentColor || '#C5A45D';
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1.4;
  drawRoundedRectPath(ctx, 14, 14, logicalW - 28, logicalH - 28, 20);
  ctx.stroke();
  ctx.restore();

  // Preload QR code & images
  const verifyUrl = card?.verificationToken
    ? buildVerificationUrl(card.verificationToken)
    : buildVerificationUrl('preview-sample-token');
  const qrDataUrl = await generateQrDataUrl(verifyUrl, 360);
  const [logoImg, photoImg, qrImg, sigImg, stampImg] = await Promise.all([
    loadImage(card?.snapshot?.institutionLogo || settings.logoUrl),
    loadImage(card?.snapshot?.photoUrl || member?.photoUrl || ''),
    loadImage(qrDataUrl),
    loadImage(card?.snapshot?.signatureUrl || settings.signatureUrl),
    loadImage(card?.snapshot?.stampUrl || settings.stampUrl),
  ]);

  const sideElements = [...template.elements]
    .filter((el) => el.side === side && el.visible)
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const el of sideElements) {
    ctx.save();
    ctx.globalAlpha = el.opacity ?? 1;

    if (el.type === 'shape' || el.type === 'line') {
      ctx.fillStyle = el.backgroundColor || '#C5A45D';
      drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 0);
      ctx.fill();
    } else if (el.type === 'chip') {
      const chipGrad = ctx.createLinearGradient(el.x, el.y, el.x + el.width, el.y + el.height);
      chipGrad.addColorStop(0, '#F8E7B0');
      chipGrad.addColorStop(0.5, el.color || '#D8B767');
      chipGrad.addColorStop(1, '#9C7A33');
      ctx.fillStyle = chipGrad;
      drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 9);
      ctx.fill();
      ctx.strokeStyle = '#FFF4D2';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(110, 83, 27, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(el.x, el.y + el.height * 0.37);
      ctx.lineTo(el.x + el.width * 0.31, el.y + el.height * 0.37);
      ctx.moveTo(el.x, el.y + el.height * 0.63);
      ctx.lineTo(el.x + el.width * 0.31, el.y + el.height * 0.63);
      ctx.moveTo(el.x + el.width * 0.69, el.y + el.height * 0.37);
      ctx.lineTo(el.x + el.width, el.y + el.height * 0.37);
      ctx.moveTo(el.x + el.width * 0.69, el.y + el.height * 0.63);
      ctx.lineTo(el.x + el.width, el.y + el.height * 0.63);
      ctx.moveTo(el.x + el.width * 0.38, el.y);
      ctx.lineTo(el.x + el.width * 0.38, el.y + el.height);
      ctx.moveTo(el.x + el.width * 0.62, el.y);
      ctx.lineTo(el.x + el.width * 0.62, el.y + el.height);
      ctx.stroke();
      drawRoundedRectPath(
        ctx,
        el.x + el.width * 0.33,
        el.y + el.height * 0.3,
        el.width * 0.34,
        el.height * 0.4,
        4
      );
      ctx.stroke();
    } else if (el.type === 'ornament') {
      drawRubElHizb(
        ctx,
        el.x + el.width / 2,
        el.y + el.height / 2,
        Math.min(el.width, el.height) * 0.48,
        el.color || '#C5A45D',
        el.opacity ?? 0.25
      );
    } else if (el.type === 'logo') {
      drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 12);
      ctx.fillStyle = el.backgroundColor || '#FFFFFF';
      ctx.fill();
      if (logoImg) {
        ctx.save();
        drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 12);
        ctx.clip();
        ctx.drawImage(logoImg, el.x + 4, el.y + 4, el.width - 8, el.height - 8);
        ctx.restore();
      }
      if (el.borderWidth && el.borderColor) {
        drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 12);
        ctx.strokeStyle = el.borderColor;
        ctx.lineWidth = el.borderWidth;
        ctx.stroke();
      }
    } else if (el.type === 'photo') {
      drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 16);
      ctx.fillStyle = '#E5F2E9';
      ctx.fill();
      if (photoImg) {
        ctx.save();
        drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 16);
        ctx.clip();
        // Cover-fit crop
        const imgRatio = photoImg.width / photoImg.height;
        const boxRatio = el.width / el.height;
        let sx = 0, sy = 0, sw = photoImg.width, sh = photoImg.height;
        if (imgRatio > boxRatio) {
          sw = photoImg.height * boxRatio;
          sx = (photoImg.width - sw) / 2;
        } else {
          sh = photoImg.width / boxRatio;
          sy = (photoImg.height - sh) / 2;
        }
        ctx.drawImage(photoImg, sx, sy, sw, sh, el.x, el.y, el.width, el.height);
        ctx.restore();
      } else {
        const initials = (card?.snapshot?.fullName || member?.fullName || 'AB')
          .split(' ')
          .slice(0, 2)
          .map((s) => s[0])
          .join('')
          .toUpperCase();
        ctx.fillStyle = '#176B45';
        ctx.font = '700 64px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, el.x + el.width / 2, el.y + el.height / 2);
      }
      if (el.borderWidth && el.borderColor) {
        drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 16);
        ctx.strokeStyle = el.borderColor;
        ctx.lineWidth = el.borderWidth;
        ctx.stroke();
      }
    } else if (el.type === 'qr') {
      drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 12);
      ctx.fillStyle = el.backgroundColor || '#FFFFFF';
      ctx.fill();
      if (qrImg) {
        const pad = 10;
        ctx.drawImage(qrImg, el.x + pad, el.y + pad, el.width - pad * 2, el.height - pad * 2);
      }
      if (el.borderWidth && el.borderColor) {
        drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 12);
        ctx.strokeStyle = el.borderColor;
        ctx.lineWidth = el.borderWidth;
        ctx.stroke();
      }
    } else if (el.type === 'signature') {
      if (sigImg) {
        ctx.drawImage(sigImg, el.x, el.y, el.width, el.height);
      } else {
        // Subtle formal cursive-like vector line fallback
        ctx.strokeStyle = '#1C2E45';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(el.x + 24, el.y + el.height * 0.65);
        ctx.bezierCurveTo(
          el.x + el.width * 0.35,
          el.y + 8,
          el.x + el.width * 0.55,
          el.y + el.height - 6,
          el.x + el.width - 24,
          el.y + el.height * 0.45
        );
        ctx.stroke();
      }
    } else if (el.type === 'stamp') {
      if (stampImg) {
        ctx.drawImage(stampImg, el.x, el.y, el.width, el.height);
      } else {
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const r = Math.min(el.width, el.height) * 0.44;
        ctx.strokeStyle = '#176B45';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#176B45';
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('AL BAYAN', cx, cy - 6);
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('TAHFIDZ', cx, cy + 9);
      }
    } else if (el.type === 'field' || el.type === 'text') {
      const value =
        el.type === 'field' && el.fieldKey
          ? resolveDynamicFieldValue(el.fieldKey, member, card, settings)
          : el.text || '';

      if (el.backgroundColor) {
        drawRoundedRectPath(ctx, el.x, el.y, el.width, el.height, el.borderRadius || 6);
        ctx.fillStyle = el.backgroundColor;
        ctx.fill();
      }

      const fontSize = el.fontSize || 20;
      const fontWeight = el.fontWeight || 500;
      const fontFamily = el.fontFamily || 'Plus Jakarta Sans';
      ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
      ctx.fillStyle = el.color || '#FFFFFF';
      ctx.textAlign = el.textAlign || 'left';
      ctx.textBaseline = el.backgroundColor ? 'middle' : 'top';

      if (el.backgroundColor) {
        const tx =
          el.textAlign === 'center'
            ? el.x + el.width / 2
            : el.textAlign === 'right'
            ? el.x + el.width - 10
            : el.x + 10;
        ctx.fillText(value, tx, el.y + el.height / 2, el.width - 16);
      } else {
        drawWrappedText(ctx, value, el.x, el.y, el.width, fontSize * 1.38, el.textAlign || 'left');
      }
    }

    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

export function triggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Generates an exact-millimeter CR80 PDF (2 pages: Front & Back) or Single-Side PDF.
 */
export async function downloadCardPdf(params: {
  template: CardTemplate;
  member: Member | null;
  card: MemberCard | null;
  settings: InstitutionSettings;
  sides: 'front' | 'back' | 'both';
}): Promise<void> {
  const { template, member, card, settings, sides } = params;
  const dims = computeCardDimensionsPx(template.orientation, template.widthMm, template.heightMm, 300);
  const orientation = dims.widthMm >= dims.heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [dims.widthMm, dims.heightMm],
  });

  const safeCode = (card?.snapshot?.memberCode || member?.memberCode || 'kartu').replace(/[^a-zA-Z0-9_-]/g, '');

  if (sides === 'front' || sides === 'both') {
    const frontPng = await renderCardSideToDataUrl({ template, side: 'front', member, card, settings, dpi: 300 });
    doc.addImage(frontPng, 'PNG', 0, 0, dims.widthMm, dims.heightMm);
  }
  if (sides === 'both') {
    doc.addPage([dims.widthMm, dims.heightMm], orientation);
  }
  if (sides === 'back' || sides === 'both') {
    const backPng = await renderCardSideToDataUrl({ template, side: 'back', member, card, settings, dpi: 300 });
    doc.addImage(backPng, 'PNG', 0, 0, dims.widthMm, dims.heightMm);
  }

  doc.save(`Kartu_${safeCode}_${sides}.pdf`);
}

/**
 * Generates an A4 print-ready sheet containing exact CR80 cards (85.60 x 53.98 mm) with cut guides & configurable margins.
 */
export async function downloadA4PrintSheetPdf(params: {
  items: Array<{ card: MemberCard; member: Member | null; template: CardTemplate }>;
  settings: InstitutionSettings;
  marginMm: number;
  includeBackPage: boolean;
  cardWidthMm?: number;
  cardHeightMm?: number;
}): Promise<void> {
  const { items, settings, marginMm, includeBackPage, cardWidthMm, cardHeightMm } = params;
  if (items.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const cardW = cardWidthMm || CR80_WIDTH_MM;
  const cardH = cardHeightMm || CR80_HEIGHT_MM;
  const gap = 6;
  const cols = Math.max(1, Math.floor((pageW - marginMm * 2 + gap) / (cardW + gap)));
  const rows = Math.max(1, Math.floor((pageH - marginMm * 2 + gap) / (cardH + gap)));
  const perPage = cols * rows;

  const renderedFronts: string[] = [];
  const renderedBacks: string[] = [];

  for (const item of items) {
    renderedFronts.push(
      await renderCardSideToDataUrl({
        template: item.template,
        side: 'front',
        member: item.member,
        card: item.card,
        settings,
        dpi: 300,
      })
    );
    if (includeBackPage) {
      renderedBacks.push(
        await renderCardSideToDataUrl({
          template: item.template,
          side: 'back',
          member: item.member,
          card: item.card,
          settings,
          dpi: 300,
        })
      );
    }
  }

  const totalPages = Math.ceil(items.length / perPage);
  for (let p = 0; p < totalPages; p++) {
    if (p > 0) doc.addPage('a4', 'portrait');
    const slice = items.slice(p * perPage, (p + 1) * perPage);
    slice.forEach((_, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = marginMm + col * (cardW + gap);
      const y = marginMm + row * (cardH + gap);
      doc.addImage(renderedFronts[p * perPage + idx], 'PNG', x, y, cardW, cardH);
      doc.setDrawColor(200, 210, 204);
      doc.setLineWidth(0.15);
      doc.rect(x, y, cardW, cardH);
    });

    if (includeBackPage) {
      doc.addPage('a4', 'portrait');
      slice.forEach((_, idx) => {
        const col = idx % cols;
        // Mirror column index horizontally for duplex printing alignment
        const mirroredCol = cols - 1 - col;
        const row = Math.floor(idx / cols);
        const x = marginMm + mirroredCol * (cardW + gap);
        const y = marginMm + row * (cardH + gap);
        doc.addImage(renderedBacks[p * perPage + idx], 'PNG', x, y, cardW, cardH);
        doc.setDrawColor(200, 210, 204);
        doc.setLineWidth(0.15);
        doc.rect(x, y, cardW, cardH);
      });
    }
  }

  doc.save(`Cetak_A4_CR80_AlBayan_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ---- EXCEL / CSV & REPORT EXPORTS ----

function writeRowsToExcelFile(
  headers: string[],
  rows: string[][],
  sheetName: string,
  filename: string
): void {
  const sheetData: ExcelRow[] = [
    headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
    ...rows.map((r) => r.map((cell) => ({ value: cell ?? '' }))),
  ];
  void writeXlsxFile(sheetData, { sheet: sheetName }).toFile(filename);
}

export function exportMembersToExcel(members: Member[], filename = 'Daftar_Anggota_AlBayan.xlsx'): void {
  const headers = [
    'Nomor ID',
    'Nama Lengkap',
    'Kategori',
    'Kelas/Jabatan',
    'Jenis Kelamin',
    'Nomor WhatsApp',
    'Email',
    'Tanggal Bergabung',
    'Status Anggota',
    'Status Kartu',
  ];
  const rows = members.map((m) => [
    m.memberCode,
    m.fullName,
    m.category,
    getMemberClassOrRole(m),
    m.gender,
    m.whatsapp,
    m.email,
    m.joinDate,
    m.status,
    m.cardStatus || 'Belum Diterbitkan',
  ]);
  writeRowsToExcelFile(headers, rows, 'Anggota', filename);
}

export function exportMembersToPdf(members: Member[], institutionName: string): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(14);
  doc.setTextColor(18, 69, 47);
  doc.text(`${institutionName} — Daftar Anggota`, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(113, 128, 120);
  doc.text(`Dicetak pada ${formatIndonesianDate(new Date().toISOString())} · Total ${members.length} anggota`, 14, 22);

  let y = 30;
  doc.setFillColor(229, 242, 233);
  doc.rect(14, y - 5, 269, 7, 'F');
  doc.setTextColor(38, 53, 45);
  doc.setFontSize(8.5);
  doc.text('Nomor ID', 16, y);
  doc.text('Nama Lengkap', 54, y);
  doc.text('Kategori', 118, y);
  doc.text('Kelas / Jabatan', 144, y);
  doc.text('WhatsApp', 196, y);
  doc.text('Status Anggota', 230, y);
  doc.text('Status Kartu', 258, y);

  y += 7;
  for (const m of members) {
    if (y > 194) {
      doc.addPage('a4', 'landscape');
      y = 20;
    }
    doc.text(m.memberCode.slice(0, 20), 16, y);
    doc.text(m.fullName.slice(0, 32), 54, y);
    doc.text(m.category.slice(0, 14), 118, y);
    doc.text(getMemberClassOrRole(m).slice(0, 26), 144, y);
    doc.text((m.whatsapp || '-').slice(0, 16), 196, y);
    doc.text(m.status, 230, y);
    doc.text(m.cardStatus || 'Belum Terbit', 258, y);
    doc.setDrawColor(227, 234, 227);
    doc.line(14, y + 2, 283, y + 2);
    y += 7;
  }

  doc.save(`Laporan_Anggota_AlBayan_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportCardsReportExcel(cards: MemberCard[]): void {
  const headers = [
    'Nomor ID',
    'Nama Anggota',
    'Kategori',
    'Template',
    'Versi',
    'Status Kartu',
    'Tanggal Terbit',
    'Berlaku Hingga',
  ];
  const rows = cards.map((c) => [
    c.snapshot.memberCode,
    c.snapshot.fullName,
    c.snapshot.category,
    c.templateName || c.templateId,
    `v${c.version}`,
    c.status,
    formatIndonesianDate(c.issuedAt),
    formatIndonesianDate(c.expiresAt),
  ]);
  writeRowsToExcelFile(
    headers,
    rows,
    'Laporan Kartu',
    `Laporan_Kartu_AlBayan_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const cleaned = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"' && cleaned[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

export async function parseSpreadsheetFile(file: File): Promise<Array<Record<string, unknown>>> {
  const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';
  let matrix: unknown[][];

  if (isCsv) {
    const text = await file.text();
    matrix = parseCsvText(text);
  } else {
    matrix = await readSheet(file);
  }

  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => String(h ?? '').trim());
  const records: Array<Record<string, unknown>> = [];

  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i];
    if (!line || line.every((cell) => cell === null || cell === undefined || String(cell).trim() === '')) {
      continue;
    }
    const obj: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      if (!header) return;
      const val = line[idx];
      obj[header] = val === null || val === undefined ? '' : val instanceof Date ? val.toISOString().slice(0, 10) : String(val);
    });
    records.push(obj);
  }
  return records;
}

export function downloadImportTemplateCsv(): void {
  const headers = [
    'Nama Lengkap',
    'Kategori',
    'Kelas/Jabatan',
    'Jenis Kelamin',
    'Nomor WhatsApp',
    'Email',
    'Tahun Masuk',
    'Nama Wali',
    'WhatsApp Wali',
    'Alamat',
  ];
  const rows = [
    [
      'Umar Al-Faruq',
      'Santri',
      'Tahfidz Juz 30',
      'Laki-laki',
      '081234567890',
      'wali.umar@example.id',
      '2026',
      'Bapak Hasan',
      '081234567890',
      'Jl. Cilandak Raya No. 12',
    ],
  ];
  writeRowsToExcelFile(headers, rows, 'Template Import', 'Template_Import_Anggota_AlBayan.xlsx');
}
