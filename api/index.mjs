// server/app.ts
import express from "express";

// src/utils/domain.ts
var CR80_WIDTH_MM = 85.6;
var CR80_HEIGHT_MM = 53.98;
var OFFICIAL_LOGO_URL = "/assets/aistudio/LOGO_TPQ_AL_BAYAN_1024X1024_36f0cad9.jpg";
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/webp"]);
var MAX_IMAGE_BYTES = 2 * 1024 * 1024;
function generateMemberCode(format, category, year, existingCodes) {
  const cleanFormat = (format || "ALB-{CAT}-{YEAR}-{SEQ}").trim();
  const catCode = categoryToShortCode(category);
  const yearStr = String(year || (/* @__PURE__ */ new Date()).getFullYear());
  const existingSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  let seq = 1;
  while (seq < 1e5) {
    const seqStr = String(seq).padStart(3, "0");
    let candidate = cleanFormat.replace(/\{CAT\}/gi, catCode).replace(/\{YEAR\}/gi, yearStr).replace(/\{SEQ\}/gi, seqStr);
    if (!cleanFormat.toUpperCase().includes("{SEQ}")) {
      candidate = `${candidate}-${seqStr}`;
    }
    if (!existingSet.has(candidate.toUpperCase())) {
      return candidate;
    }
    seq += 1;
  }
  return `ALB-${catCode}-${yearStr}-${Date.now().toString().slice(-4)}`;
}
function categoryToShortCode(category) {
  const normalized = (category || "ANG").trim().toLowerCase();
  if (normalized === "santri") return "STR";
  if (normalized === "pengajar") return "PGR";
  if (normalized === "pengurus") return "PRS";
  return normalized.replace(/[^a-z0-9]/g, "").slice(0, 3).toUpperCase() || "ANG";
}
function normalizeWhatsapp(raw) {
  const digits = (raw || "").replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+62")) return `0${digits.slice(3)}`;
  if (digits.startsWith("62") && digits.length >= 10) return `0${digits.slice(2)}`;
  return digits;
}
function validateMemberInput(input) {
  const errors = {};
  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = "Nama lengkap minimal 2 karakter.";
  }
  if (!input.category || !input.category.trim()) {
    errors.category = "Kategori anggota wajib dipilih.";
  }
  if (input.email && input.email.trim() !== "") {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim());
    if (!emailOk) {
      errors.email = "Format email tidak valid.";
    }
  }
  if (input.whatsapp && input.whatsapp.trim() !== "") {
    const cleaned = input.whatsapp.replace(/[^\d+]/g, "");
    if (cleaned.length < 8 || cleaned.length > 16) {
      errors.whatsapp = "Nomor WhatsApp harus antara 8 hingga 16 digit.";
    }
  }
  if (input.category === "Santri" && !input.className?.trim()) {
    errors.className = "Kelas santri wajib diisi.";
  }
  if (input.category === "Pengajar" && !input.position?.trim()) {
    errors.position = "Jabatan pengajar wajib diisi.";
  }
  if (input.category === "Pengurus" && !input.position?.trim()) {
    errors.position = "Jabatan pengurus wajib diisi.";
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}
function getMemberClassOrRole(member) {
  if (member.category === "Santri") {
    return member.className || "Santri Tahfidz";
  }
  if (member.category === "Pengurus") {
    if (member.position && member.division) return `${member.position} \xB7 ${member.division}`;
    return member.position || member.division || "Pengurus Lembaga";
  }
  return member.position || "Pengajar Tahfidz";
}
function mapCardStatusToVerificationCode(cardStatus, memberStatus, expiresAt, nowIso) {
  if (cardStatus === "Dicabut") return "REVOKED";
  if (cardStatus === "Kadaluarsa") return "EXPIRED";
  if (cardStatus === "Nonaktif") return "INACTIVE";
  if (cardStatus === "Draft" || cardStatus === "Menunggu Verifikasi") return "PENDING";
  if (memberStatus !== "Aktif") return "INACTIVE";
  if (expiresAt) {
    const now = nowIso ? new Date(nowIso).getTime() : Date.now();
    const exp = new Date(expiresAt).getTime();
    if (!Number.isNaN(exp) && exp < now) {
      return "EXPIRED";
    }
  }
  return "ACTIVE";
}
var ROLE_PERMISSIONS = {
  super_admin: /* @__PURE__ */ new Set([
    "view_dashboard",
    "view_members",
    "create_member",
    "edit_member",
    "delete_member",
    "manage_cards",
    "issue_cards",
    "revoke_cards",
    "design_cards",
    "manage_templates",
    "view_reports",
    "manage_announcements",
    "manage_settings",
    "manage_accounts"
  ]),
  admin: /* @__PURE__ */ new Set([
    "view_dashboard",
    "view_members",
    "create_member",
    "edit_member",
    "delete_member",
    "manage_cards",
    "issue_cards",
    "revoke_cards",
    "view_reports",
    "manage_announcements"
  ]),
  operator: /* @__PURE__ */ new Set([
    "view_dashboard",
    "view_members",
    "create_member",
    "edit_member",
    "manage_cards"
  ]),
  member: /* @__PURE__ */ new Set(["member_portal"])
};
function canPerformAction(role, action) {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}
function isSafeImageUrl(url) {
  if (!url) return true;
  const trimmed = url.trim();
  if (trimmed === "") return true;
  if (trimmed.startsWith("/src/assets/images/") || trimmed.startsWith("/assets/") || trimmed.startsWith("/uploads/")) {
    return !trimmed.includes("..");
  }
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) return false;
  const [, mime, base64] = match;
  if (!ALLOWED_IMAGE_MIMES.has(mime)) return false;
  const estimatedBytes = Math.ceil(base64.length * 3 / 4);
  return estimatedBytes <= MAX_IMAGE_BYTES;
}
var ALLOWED_APPS_SCRIPT_HOSTS = /* @__PURE__ */ new Set([
  "script.google.com",
  "script.googleusercontent.com"
]);
function validateAppsScriptUrl(rawUrl) {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    return { valid: true, normalizedUrl: "" };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Format URL Apps Script tidak valid." };
  }
  if (parsed.protocol !== "https:") {
    return { valid: false, error: "URL Apps Script wajib menggunakan protokol HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: "URL Apps Script tidak boleh mengandung kredensial." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_APPS_SCRIPT_HOSTS.has(host)) {
    return {
      valid: false,
      error: "Host harus berasal dari script.google.com atau script.googleusercontent.com."
    };
  }
  if (!parsed.pathname.includes("/macros/")) {
    return {
      valid: false,
      error: "Gunakan URL Web App Deployment Google Apps Script (/macros/s/.../exec)."
    };
  }
  return { valid: true, normalizedUrl: parsed.toString() };
}
function validateSixDigitPin(pin) {
  return /^\d{6}$/.test((pin || "").trim());
}
function computeDashboardMetrics(members, cards) {
  const totalMembers = members.length;
  const totalSantri = members.filter((m) => m.category === "Santri").length;
  const totalPengajar = members.filter((m) => m.category === "Pengajar").length;
  const totalPengurus = members.filter((m) => m.category === "Pengurus").length;
  const memberIdsWithCard = new Set(cards.map((c) => c.memberId));
  const activeCards = cards.filter((c) => c.status === "Aktif").length;
  const pendingCards = cards.filter((c) => c.status === "Menunggu Verifikasi" || c.status === "Draft").length;
  const inactiveCards = cards.filter(
    (c) => c.status === "Nonaktif" || c.status === "Kadaluarsa" || c.status === "Dicabut"
  ).length;
  const unissuedMembers = members.filter((m) => !memberIdsWithCard.has(m.id)).length;
  const categoryCounts = /* @__PURE__ */ new Map();
  for (const m of members) {
    categoryCounts.set(m.category, (categoryCounts.get(m.category) || 0) + 1);
  }
  const categoryBreakdown = Array.from(categoryCounts.entries()).map(([category, count]) => ({
    category,
    count,
    percentage: totalMembers > 0 ? Math.round(count / totalMembers * 100) : 0
  }));
  const monthCounts = /* @__PURE__ */ new Map();
  const sortedByJoin = [...members].sort((a, b) => (a.joinDate || "").localeCompare(b.joinDate || ""));
  for (const m of sortedByJoin) {
    const key = (m.joinDate || m.createdAt || "2026-01").slice(0, 7);
    monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
  }
  const sortedMonths = Array.from(monthCounts.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-6);
  let running = 0;
  const monthlyGrowth = sortedMonths.map(([month, count]) => {
    running += count;
    return { month, count, cumulative: running };
  });
  const allCardStatuses = [
    "Aktif",
    "Menunggu Verifikasi",
    "Draft",
    "Nonaktif",
    "Kadaluarsa",
    "Dicabut"
  ];
  const cardStatusBreakdown = allCardStatuses.map((status) => ({
    status,
    count: cards.filter((c) => c.status === status).length
  }));
  return {
    totalMembers,
    totalSantri,
    totalPengajar,
    totalPengurus,
    activeCards,
    unissuedMembers,
    pendingCards,
    inactiveCards,
    categoryBreakdown,
    monthlyGrowth,
    cardStatusBreakdown
  };
}

// server/db.ts
import fs2 from "node:fs";
import path2 from "node:path";

// src/utils/defaultTemplates.ts
function buildStandardFrontElements(palette) {
  const els = [];
  if (palette.headerBandBg) {
    els.push({
      id: "front-header-band",
      side: "front",
      type: "shape",
      label: "Header Band",
      x: 0,
      y: 0,
      width: 1011,
      height: 150,
      zIndex: 1,
      visible: true,
      backgroundColor: palette.headerBandBg,
      borderRadius: 0,
      opacity: 1
    });
  }
  els.push(
    {
      id: "front-footer-dock",
      side: "front",
      type: "shape",
      label: "Panel Bawah Kartu",
      x: 0,
      y: 506,
      width: 1011,
      height: 132,
      zIndex: 1,
      visible: true,
      backgroundColor: palette.footerBandBg,
      borderRadius: 0,
      opacity: 0.42
    },
    {
      id: "front-ornament",
      side: "front",
      type: "ornament",
      label: "Ornamen Geometri",
      x: 760,
      y: -44,
      width: 260,
      height: 260,
      zIndex: 2,
      visible: true,
      color: palette.accent,
      opacity: 0.22,
      ornamentStyle: "rub_el_hizb"
    },
    {
      id: "front-logo",
      side: "front",
      type: "logo",
      label: "Logo Lembaga",
      x: 44,
      y: 30,
      width: 92,
      height: 92,
      zIndex: 6,
      visible: true,
      borderRadius: 46,
      backgroundColor: "#FFFFFF",
      borderColor: palette.accent,
      borderWidth: 3
    },
    {
      id: "front-institution",
      side: "front",
      type: "field",
      fieldKey: "institution_name",
      label: "Nama Lembaga",
      x: 154,
      y: 34,
      width: 560,
      height: 44,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 30,
      fontWeight: 800,
      color: palette.headerText,
      textAlign: "left"
    },
    {
      id: "front-card-title",
      side: "front",
      type: "field",
      fieldKey: "card_title",
      label: "Judul Kartu",
      x: 154,
      y: 80,
      width: 480,
      height: 28,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 15,
      fontWeight: 700,
      color: palette.accent,
      letterSpacing: 3.2,
      textAlign: "left"
    },
    {
      id: "front-smart-chip",
      side: "front",
      type: "chip",
      label: "Chip Keamanan EMV",
      x: 882,
      y: 44,
      width: 82,
      height: 58,
      zIndex: 6,
      visible: true,
      color: palette.chipColor || palette.accent,
      borderRadius: 10,
      opacity: 0.95
    },
    {
      id: "front-gold-line",
      side: "front",
      type: "line",
      label: "Garis Aksen",
      x: 44,
      y: 144,
      width: 923,
      height: 3,
      zIndex: 5,
      visible: true,
      backgroundColor: palette.dividerColor,
      opacity: 0.9
    },
    {
      id: "front-photo",
      side: "front",
      type: "photo",
      label: "Foto Anggota",
      x: 48,
      y: 176,
      width: 224,
      height: 288,
      zIndex: 7,
      visible: true,
      borderRadius: 20,
      borderColor: palette.photoBorder,
      borderWidth: 4
    },
    {
      id: "front-category",
      side: "front",
      type: "field",
      fieldKey: "category",
      label: "Kategori Anggota",
      x: 304,
      y: 180,
      width: 210,
      height: 36,
      zIndex: 7,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 800,
      color: palette.badgeText,
      backgroundColor: palette.badgeBg,
      borderRadius: 8,
      textAlign: "center",
      letterSpacing: 2.2
    },
    {
      id: "front-member-name",
      side: "front",
      type: "field",
      fieldKey: "member_name",
      label: "Nama Anggota",
      x: 304,
      y: 232,
      width: 466,
      height: 76,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 31,
      fontWeight: 700,
      color: palette.nameText,
      textAlign: "left"
    },
    {
      id: "front-member-code",
      side: "front",
      type: "field",
      fieldKey: "member_code",
      label: "Nomor ID Anggota",
      x: 304,
      y: 314,
      width: 450,
      height: 34,
      zIndex: 8,
      visible: true,
      fontFamily: "JetBrains Mono",
      fontSize: 22,
      fontWeight: 700,
      color: palette.accent,
      textAlign: "left"
    },
    {
      id: "front-class-role",
      side: "front",
      type: "field",
      fieldKey: "class_or_role",
      label: "Kelas / Jabatan",
      x: 304,
      y: 356,
      width: 466,
      height: 34,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 21,
      fontWeight: 600,
      color: palette.mutedText,
      textAlign: "left"
    },
    {
      id: "front-entry-year",
      side: "front",
      type: "field",
      fieldKey: "entry_year",
      label: "Tahun Masuk",
      x: 304,
      y: 398,
      width: 280,
      height: 28,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 500,
      color: palette.mutedText,
      textAlign: "left"
    },
    {
      id: "front-valid-until",
      side: "front",
      type: "field",
      fieldKey: "valid_until",
      label: "Tanggal Berlaku",
      x: 48,
      y: 522,
      width: 460,
      height: 28,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 600,
      color: palette.mutedText,
      textAlign: "left"
    },
    {
      id: "front-status",
      side: "front",
      type: "field",
      fieldKey: "card_status",
      label: "Status Kartu",
      x: 48,
      y: 558,
      width: 240,
      height: 28,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 800,
      color: palette.accent,
      letterSpacing: 1.8,
      textAlign: "left"
    },
    {
      id: "front-security-tag",
      side: "front",
      type: "text",
      label: "Teks Keamanan",
      text: "OFFICIAL VERIFIED DIGITAL ID",
      x: 304,
      y: 562,
      width: 420,
      height: 24,
      zIndex: 7,
      visible: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      fontWeight: 600,
      color: palette.mutedText,
      letterSpacing: 1.8,
      opacity: 0.78,
      textAlign: "left"
    },
    {
      id: "front-qr",
      side: "front",
      type: "qr",
      label: "QR Code Verifikasi",
      x: 790,
      y: 392,
      width: 174,
      height: 174,
      zIndex: 9,
      visible: true,
      backgroundColor: "#FFFFFF",
      borderColor: palette.accent,
      borderWidth: 3,
      borderRadius: 16
    },
    {
      id: "front-qr-label",
      side: "front",
      type: "text",
      label: "Label Scan QR",
      text: "PINDAI VERIFIKASI",
      x: 790,
      y: 574,
      width: 174,
      height: 22,
      zIndex: 9,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 11,
      fontWeight: 700,
      color: palette.accent,
      letterSpacing: 1.5,
      textAlign: "center"
    }
  );
  return els;
}
function buildStandardBackElements(palette) {
  return [
    {
      id: "back-ornament",
      side: "back",
      type: "ornament",
      label: "Ornamen Belakang",
      x: 778,
      y: 26,
      width: 192,
      height: 192,
      zIndex: 1,
      visible: true,
      color: palette.accent,
      opacity: 0.16,
      ornamentStyle: "rub_el_hizb"
    },
    {
      id: "back-logo",
      side: "back",
      type: "logo",
      label: "Logo Belakang",
      x: 48,
      y: 34,
      width: 72,
      height: 72,
      zIndex: 5,
      visible: true,
      borderRadius: 36,
      backgroundColor: "#FFFFFF",
      borderColor: palette.accent,
      borderWidth: 2
    },
    {
      id: "back-institution",
      side: "back",
      type: "field",
      fieldKey: "institution_name",
      label: "Nama Lembaga",
      x: 136,
      y: 38,
      width: 620,
      height: 36,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 27,
      fontWeight: 800,
      color: palette.titleText,
      textAlign: "left"
    },
    {
      id: "back-address",
      side: "back",
      type: "field",
      fieldKey: "institution_address",
      label: "Alamat Lembaga",
      x: 136,
      y: 78,
      width: 640,
      height: 28,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 500,
      color: palette.bodyText,
      textAlign: "left"
    },
    {
      id: "back-line",
      side: "back",
      type: "line",
      label: "Garis Pembatas",
      x: 48,
      y: 124,
      width: 915,
      height: 2.5,
      zIndex: 4,
      visible: true,
      backgroundColor: palette.dividerColor,
      opacity: 0.75
    },
    {
      id: "back-usage-heading",
      side: "back",
      type: "text",
      label: "Judul Ketentuan",
      text: "KETENTUAN PENGGUNAAN KARTU",
      x: 48,
      y: 148,
      width: 520,
      height: 28,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 800,
      color: palette.accent,
      letterSpacing: 1.8,
      textAlign: "left"
    },
    {
      id: "back-usage-info",
      side: "back",
      type: "field",
      fieldKey: "usage_info",
      label: "Informasi Penggunaan",
      x: 48,
      y: 182,
      width: 660,
      height: 118,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 400,
      color: palette.bodyText,
      textAlign: "left"
    },
    {
      id: "back-return-info",
      side: "back",
      type: "field",
      fieldKey: "return_info",
      label: "Informasi Pengembalian",
      x: 48,
      y: 308,
      width: 660,
      height: 70,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 16,
      fontWeight: 600,
      color: palette.titleText,
      textAlign: "left"
    },
    {
      id: "back-qr",
      side: "back",
      type: "qr",
      label: "QR Verifikasi Belakang",
      x: 794,
      y: 160,
      width: 168,
      height: 168,
      zIndex: 7,
      visible: true,
      backgroundColor: "#FFFFFF",
      borderColor: palette.accent,
      borderWidth: 2.5,
      borderRadius: 14
    },
    {
      id: "back-qr-caption",
      side: "back",
      type: "text",
      label: "Label Scan QR",
      text: "Pindai untuk Verifikasi",
      x: 774,
      y: 338,
      width: 208,
      height: 24,
      zIndex: 7,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 13,
      fontWeight: 700,
      color: palette.bodyText,
      textAlign: "center"
    },
    {
      id: "back-stamp",
      side: "back",
      type: "stamp",
      label: "Stempel Lembaga",
      x: 560,
      y: 392,
      width: 116,
      height: 116,
      zIndex: 7,
      visible: true,
      opacity: 0.85
    },
    {
      id: "back-signature",
      side: "back",
      type: "signature",
      label: "Tanda Tangan Pimpinan",
      x: 660,
      y: 400,
      width: 240,
      height: 80,
      zIndex: 8,
      visible: true,
      opacity: 1
    },
    {
      id: "back-leader-name",
      side: "back",
      type: "field",
      fieldKey: "leader_name",
      label: "Nama Pimpinan",
      x: 610,
      y: 484,
      width: 340,
      height: 28,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 18,
      fontWeight: 700,
      color: palette.titleText,
      textAlign: "center"
    },
    {
      id: "back-leader-title",
      side: "back",
      type: "field",
      fieldKey: "leader_title",
      label: "Jabatan Pimpinan",
      x: 610,
      y: 512,
      width: 340,
      height: 24,
      zIndex: 8,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 15,
      fontWeight: 500,
      color: palette.bodyText,
      textAlign: "center"
    },
    {
      id: "back-footer-band",
      side: "back",
      type: "shape",
      label: "Footer Kontak",
      x: 0,
      y: 566,
      width: 1011,
      height: 72,
      zIndex: 2,
      visible: true,
      backgroundColor: palette.footerBg,
      borderRadius: 0,
      opacity: 1
    },
    {
      id: "back-contact",
      side: "back",
      type: "field",
      fieldKey: "institution_contact",
      label: "Kontak Lembaga",
      x: 48,
      y: 588,
      width: 440,
      height: 28,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 600,
      color: palette.footerText,
      textAlign: "left"
    },
    {
      id: "back-website",
      side: "back",
      type: "field",
      fieldKey: "institution_website",
      label: "Website Lembaga",
      x: 520,
      y: 588,
      width: 440,
      height: 28,
      zIndex: 6,
      visible: true,
      fontFamily: "Plus Jakarta Sans",
      fontSize: 17,
      fontWeight: 500,
      color: palette.footerText,
      textAlign: "right"
    }
  ];
}
function createStarterTemplates() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return [
    {
      id: "tpl-emerald-premium",
      name: "Emerald Royal Sovereign",
      description: "Desain utama TPQ Tahfidz Al Bayan dengan gradien hijau zamrud royal, chip emas EMV, dan bingkai presisi.",
      categoryTarget: "Semua",
      orientation: "landscape",
      widthMm: CR80_WIDTH_MM,
      heightMm: CR80_HEIGHT_MM,
      frontBackground: {
        type: "gradient",
        color: "#0D3B27",
        gradientTo: "#176B45",
        gradientAngle: 132,
        ornamentPattern: "lattice",
        ornamentColor: "#D6B66B",
        ornamentOpacity: 0.14
      },
      backBackground: {
        type: "solid",
        color: "#FAF9F2",
        ornamentPattern: "lattice",
        ornamentColor: "#176B45",
        ornamentOpacity: 0.06
      },
      elements: [
        ...buildStandardFrontElements({
          headerText: "#FFFFFF",
          accent: "#D8B767",
          nameText: "#FFFFFF",
          mutedText: "#D7EAE0",
          badgeBg: "#D8B767",
          badgeText: "#0E3825",
          photoBorder: "#D8B767",
          dividerColor: "#D8B767",
          footerBandBg: "#092B1D",
          chipColor: "#E5C67A"
        }),
        ...buildStandardBackElements({
          titleText: "#12452F",
          bodyText: "#44584E",
          accent: "#176B45",
          dividerColor: "#C5A45D",
          footerBg: "#12452F",
          footerText: "#FAF9F2"
        })
      ],
      isDefault: true,
      createdAt: now,
      updatedAt: now
    },
    {
      id: "tpl-forest-gold",
      name: "Forest Gold Sovereign",
      description: "Nuansa hijau hutan pekat dengan chip emas & aksen ornamen bintang eksklusif untuk Pengajar dan Pimpinan.",
      categoryTarget: "Pengajar",
      orientation: "landscape",
      widthMm: CR80_WIDTH_MM,
      heightMm: CR80_HEIGHT_MM,
      frontBackground: {
        type: "gradient",
        color: "#092418",
        gradientTo: "#134932",
        gradientAngle: 122,
        ornamentPattern: "stars",
        ornamentColor: "#E0C070",
        ornamentOpacity: 0.17
      },
      backBackground: {
        type: "solid",
        color: "#0E3323",
        ornamentPattern: "stars",
        ornamentColor: "#C5A45D",
        ornamentOpacity: 0.12
      },
      elements: [
        ...buildStandardFrontElements({
          headerText: "#FAF9F2",
          accent: "#E2C379",
          nameText: "#FFFFFF",
          mutedText: "#CBE0D4",
          badgeBg: "#1F5D40",
          badgeText: "#F5DB9A",
          photoBorder: "#E2C379",
          dividerColor: "#E2C379",
          footerBandBg: "#061A11",
          chipColor: "#E2C379"
        }),
        ...buildStandardBackElements({
          titleText: "#FAF9F2",
          bodyText: "#D5E4DC",
          accent: "#E2C379",
          dividerColor: "#C5A45D",
          footerBg: "#071F15",
          footerText: "#E9CFA0"
        })
      ],
      isDefault: false,
      createdAt: now,
      updatedAt: now
    },
    {
      id: "tpl-islamic-classic",
      name: "Islamic Classic Ivory",
      description: "Perpaduan gading hangat dan zamrud klasik dengan header royal untuk kartu Santri.",
      categoryTarget: "Santri",
      orientation: "landscape",
      widthMm: CR80_WIDTH_MM,
      heightMm: CR80_HEIGHT_MM,
      frontBackground: {
        type: "solid",
        color: "#FAF9F2",
        ornamentPattern: "arch",
        ornamentColor: "#C5A45D",
        ornamentOpacity: 0.15
      },
      backBackground: {
        type: "solid",
        color: "#FAF9F2",
        ornamentPattern: "arch",
        ornamentColor: "#176B45",
        ornamentOpacity: 0.08
      },
      elements: [
        ...buildStandardFrontElements({
          headerBandBg: "#12452F",
          headerText: "#FFFFFF",
          accent: "#C5A45D",
          nameText: "#12452F",
          mutedText: "#4F6359",
          badgeBg: "#E5F2E9",
          badgeText: "#12452F",
          photoBorder: "#176B45",
          dividerColor: "#C5A45D",
          footerBandBg: "#E5F2E9",
          chipColor: "#C5A45D"
        }),
        ...buildStandardBackElements({
          titleText: "#12452F",
          bodyText: "#495C52",
          accent: "#C5A45D",
          dividerColor: "#C5A45D",
          footerBg: "#176B45",
          footerText: "#FFFFFF"
        })
      ],
      isDefault: false,
      createdAt: now,
      updatedAt: now
    },
    {
      id: "tpl-minimalist-ivory",
      name: "Minimalist Ivory Studio",
      description: "Desain ultra-bersih berlatar putih mutiara dengan tipografi tajam untuk cetak PVC presisi.",
      categoryTarget: "Santri",
      orientation: "landscape",
      widthMm: CR80_WIDTH_MM,
      heightMm: CR80_HEIGHT_MM,
      frontBackground: {
        type: "solid",
        color: "#FFFFFF",
        ornamentPattern: "lattice",
        ornamentColor: "#176B45",
        ornamentOpacity: 0.05
      },
      backBackground: {
        type: "solid",
        color: "#FFFFFF",
        ornamentPattern: "none",
        ornamentColor: "#176B45",
        ornamentOpacity: 0.04
      },
      elements: [
        ...buildStandardFrontElements({
          headerText: "#12452F",
          accent: "#176B45",
          nameText: "#26352D",
          mutedText: "#65776E",
          badgeBg: "#E5F2E9",
          badgeText: "#176B45",
          photoBorder: "#176B45",
          dividerColor: "#176B45",
          footerBandBg: "#E5F2E9",
          chipColor: "#C5A45D"
        }),
        ...buildStandardBackElements({
          titleText: "#26352D",
          bodyText: "#5F7067",
          accent: "#176B45",
          dividerColor: "#E3EAE3",
          footerBg: "#E5F2E9",
          footerText: "#12452F"
        })
      ],
      isDefault: false,
      createdAt: now,
      updatedAt: now
    },
    {
      id: "tpl-modern-education",
      name: "Modern Education Navy",
      description: "Aksen biru dongker kelembagaan dan hijau zamrud modern untuk Pengurus dan staf operasional.",
      categoryTarget: "Pengurus",
      orientation: "landscape",
      widthMm: CR80_WIDTH_MM,
      heightMm: CR80_HEIGHT_MM,
      frontBackground: {
        type: "gradient",
        color: "#17273D",
        gradientTo: "#12452F",
        gradientAngle: 140,
        ornamentPattern: "waves",
        ornamentColor: "#C5A45D",
        ornamentOpacity: 0.14
      },
      backBackground: {
        type: "solid",
        color: "#FAF9F2",
        ornamentPattern: "waves",
        ornamentColor: "#1C2E45",
        ornamentOpacity: 0.07
      },
      elements: [
        ...buildStandardFrontElements({
          headerText: "#FFFFFF",
          accent: "#D6B66B",
          nameText: "#FFFFFF",
          mutedText: "#CFDCE6",
          badgeBg: "#176B45",
          badgeText: "#FFFFFF",
          photoBorder: "#D6B66B",
          dividerColor: "#D6B66B",
          footerBandBg: "#0E1C2E",
          chipColor: "#D6B66B"
        }),
        ...buildStandardBackElements({
          titleText: "#1C2E45",
          bodyText: "#4A5B6C",
          accent: "#176B45",
          dividerColor: "#1C2E45",
          footerBg: "#1C2E45",
          footerText: "#FFFFFF"
        })
      ],
      isDefault: false,
      createdAt: now,
      updatedAt: now
    }
  ];
}

// server/security.ts
import crypto from "node:crypto";
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}
function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function getTokenSigningSecret() {
  return process.env.SESSION_SECRET?.trim() || process.env.ADMIN_PASSCODE?.trim() || process.env.ADMIN_MFA_PASSWORD?.trim() || "albayan-tpq-identity-hmac-signing-key-2026";
}
function signAuthToken(payload, secret = getTokenSigningSecret()) {
  const fullPayload = {
    ...payload,
    jti: crypto.randomBytes(12).toString("hex")
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `alb1.${encoded}.${sig}`;
}
function verifyAuthToken(token, expectedType, secret = getTokenSigningSecret()) {
  if (!token || !token.startsWith("alb1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  if (!timingSafeStringEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || parsed.type !== expectedType || !parsed.uid || !parsed.username || typeof parsed.exp !== "number" || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function generateVerificationToken() {
  return crypto.randomBytes(16).toString("hex");
}
function generateId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString("hex")}`;
}
function sanitizeText(value, maxLength = 500) {
  if (value === null || value === void 0) return "";
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, maxLength);
}
function validateImagePayload(value) {
  const url = typeof value === "string" ? value.trim() : "";
  if (!url) return "";
  if (!isSafeImageUrl(url)) {
    throw new Error("Format gambar tidak valid atau melebihi batas 2MB (hanya PNG, JPG, WEBP).");
  }
  return url;
}

// server/sqliteAdapter.ts
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
function normalizeParams(params) {
  if (params.length === 0) return void 0;
  return params.map((p) => {
    if (p === void 0) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    return p;
  });
}
function createSqlJsAdapter(rawDb, dbPath) {
  let txDepth = 0;
  const persist = () => {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const bytes = rawDb.export();
    fs.writeFileSync(dbPath, Buffer.from(bytes));
  };
  const adapter = {
    prepare(sql) {
      return {
        get(...params) {
          const stmt = rawDb.prepare(sql);
          try {
            const bound = normalizeParams(params);
            if (bound) stmt.bind(bound);
            if (!stmt.step()) return void 0;
            return stmt.getAsObject();
          } finally {
            stmt.free();
          }
        },
        all(...params) {
          const stmt = rawDb.prepare(sql);
          const rows = [];
          try {
            const bound = normalizeParams(params);
            if (bound) stmt.bind(bound);
            while (stmt.step()) {
              rows.push(stmt.getAsObject());
            }
            return rows;
          } finally {
            stmt.free();
          }
        },
        run(...params) {
          const stmt = rawDb.prepare(sql);
          try {
            const bound = normalizeParams(params);
            if (bound) stmt.bind(bound);
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = rawDb.getRowsModified();
          if (txDepth === 0) {
            persist();
          }
          return { changes };
        }
      };
    },
    exec(sql) {
      rawDb.exec(sql);
      if (txDepth === 0) {
        persist();
      }
    },
    pragma(pragmaStr) {
      if (pragmaStr.toLowerCase().includes("journal_mode")) {
        return "memory";
      }
      rawDb.exec(`PRAGMA ${pragmaStr};`);
      return void 0;
    },
    transaction(fn) {
      const wrapped = ((...args) => {
        const isOuter = txDepth === 0;
        txDepth += 1;
        if (isOuter) {
          rawDb.run("BEGIN TRANSACTION");
        }
        try {
          const result = fn(...args);
          if (isOuter) {
            rawDb.run("COMMIT");
            persist();
          }
          return result;
        } catch (err) {
          if (isOuter) {
            try {
              rawDb.run("ROLLBACK");
            } catch {
            }
          }
          throw err;
        } finally {
          txDepth -= 1;
        }
      });
      return wrapped;
    },
    close() {
      try {
        persist();
      } finally {
        rawDb.close();
      }
    }
  };
  return adapter;
}
async function openSqliteDatabase(dbPath, options) {
  if (options.preferNative) {
    try {
      const req = createRequire(path.resolve(process.cwd(), "package.json"));
      const nativePkg = ["better", "sqlite3"].join("-");
      const BetterSqlite = req(nativePkg);
      const nativeDb = new BetterSqlite(dbPath);
      return { db: nativeDb, engine: "better-sqlite3" };
    } catch {
    }
  }
  const resolvedInitSqlJs = typeof initSqlJs === "function" ? initSqlJs : initSqlJs?.default;
  if (typeof resolvedInitSqlJs !== "function") {
    throw new Error("Gagal memuat modul SQL.js WASM.");
  }
  const SQL = await resolvedInitSqlJs();
  let existingData;
  if (fs.existsSync(dbPath)) {
    existingData = new Uint8Array(fs.readFileSync(dbPath));
  }
  const sqlJsDb = existingData ? new SQL.Database(existingData) : new SQL.Database();
  return {
    db: createSqlJsAdapter(sqlJsDb, dbPath),
    engine: "sql.js"
  };
}

// server/db.ts
var LEGACY_LOGO_URL = "/src/assets/images/albayan_logo_1796005074570.jpg";
var DEFAULT_SUPERADMIN_USERNAME = "superadmin";
var DEFAULT_SUPERADMIN_PASSWORD_FALLBACK = "albayan2026";
function isVercelRuntime() {
  return process.env.VERCEL === "1" || process.env.VERCEL === "true" || Boolean(process.env.VERCEL_ENV);
}
function resolveDataDir() {
  if (isVercelRuntime()) {
    return path2.join("/tmp", "albayan-data");
  }
  const preferred = path2.resolve(process.cwd(), "data");
  try {
    if (!fs2.existsSync(preferred)) {
      fs2.mkdirSync(preferred, { recursive: true });
    }
    fs2.accessSync(preferred, fs2.constants.W_OK);
    return preferred;
  } catch {
    return path2.join("/tmp", "albayan-data");
  }
}
var dbInstance = null;
var dbEngine = null;
var dbInitPromise = null;
async function ensureDbReady() {
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;
  dbInitPromise = (async () => {
    const dataDir = resolveDataDir();
    if (!fs2.existsSync(dataDir)) {
      fs2.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = path2.join(dataDir, "albayan.db");
    const opened = await openSqliteDatabase(dbPath, {
      preferNative: !isVercelRuntime()
    });
    opened.db.pragma("journal_mode = WAL");
    opened.db.pragma("foreign_keys = ON");
    dbInstance = opened.db;
    dbEngine = opened.engine;
    runSafeMigration(opened.db);
    seedInitialData(opened.db);
    return opened.db;
  })();
  try {
    return await dbInitPromise;
  } catch (err) {
    dbInitPromise = null;
    throw err;
  }
}
function getDb() {
  if (!dbInstance) {
    throw new Error("Database belum diinisialisasi. Pastikan ensureDbReady() telah dijalankan.");
  }
  return dbInstance;
}
function getDbEngine() {
  return dbEngine;
}
function ensureColumns(db, table, requiredColumns, addedColumns) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all();
  const existingNames = new Set(existing.map((c) => c.name));
  for (const col of requiredColumns) {
    if (!existingNames.has(col.name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col.name} ${col.definition}`);
      addedColumns.push(`${table}.${col.name}`);
    }
  }
}
function runSafeMigration(db) {
  const addedColumns = [];
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      member_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      category TEXT NOT NULL,
      gender TEXT DEFAULT 'Laki-laki',
      birth_place TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      address TEXT DEFAULT '',
      whatsapp TEXT DEFAULT '',
      email TEXT DEFAULT '',
      class_name TEXT DEFAULT '',
      entry_year TEXT DEFAULT '',
      guardian_name TEXT DEFAULT '',
      guardian_whatsapp TEXT DEFAULT '',
      student_status TEXT DEFAULT '',
      position TEXT DEFAULT '',
      teaching_field TEXT DEFAULT '',
      teacher_status TEXT DEFAULT '',
      division TEXT DEFAULT '',
      service_period TEXT DEFAULT '',
      join_date TEXT NOT NULL,
      admin_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Aktif',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      member_id TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mfa_challenges (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS card_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      category_target TEXT DEFAULT 'Semua',
      orientation TEXT NOT NULL DEFAULT 'landscape',
      width_mm REAL NOT NULL DEFAULT 85.6,
      height_mm REAL NOT NULL DEFAULT 53.98,
      front_background TEXT NOT NULL,
      back_background TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_elements (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      side TEXT NOT NULL,
      type TEXT NOT NULL,
      config_json TEXT NOT NULL,
      z_index INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (template_id) REFERENCES card_templates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS member_cards (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      verification_token TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft',
      version INTEGER NOT NULL DEFAULT 1,
      issued_at TEXT,
      expires_at TEXT,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
      FOREIGN KEY (template_id) REFERENCES card_templates(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS card_versions (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      template_id TEXT NOT NULL,
      status TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      change_note TEXT DEFAULT '',
      created_by TEXT DEFAULT 'Sistem',
      created_at TEXT NOT NULL,
      FOREIGN KEY (card_id) REFERENCES member_cards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      card_id TEXT,
      token TEXT NOT NULL,
      result_status TEXT NOT NULL,
      user_agent TEXT DEFAULT '',
      verified_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      target_category TEXT NOT NULL DEFAULT 'Semua',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS change_requests (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      requested_fields_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu',
      admin_note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      detail TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL
    );
  `);
  ensureColumns(db, "members", [{ name: "service_period", definition: "TEXT DEFAULT ''" }], addedColumns);
  ensureColumns(db, "card_templates", [{ name: "category_target", definition: "TEXT DEFAULT 'Semua'" }], addedColumns);
  return {
    checkedTables: [
      "settings",
      "members",
      "users",
      "sessions",
      "mfa_challenges",
      "revoked_tokens",
      "card_templates",
      "card_elements",
      "member_cards",
      "card_versions",
      "verifications",
      "announcements",
      "change_requests",
      "activity_log"
    ],
    addedColumns,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
}
var DEFAULT_SETTINGS = {
  name: "TPQ Tahfidz Al Bayan",
  tagline: "Mencetak Generasi Qurani Berakhlak Mulia",
  logoUrl: OFFICIAL_LOGO_URL,
  address: "Jl. Masjid Al-Bayan No. 14, Cilandak, Jakarta Selatan 12430",
  whatsapp: "0812-8840-2026",
  email: "sekretariat@tpqalbayan.sch.id",
  website: "www.tpqalbayan.sch.id",
  leaderName: "Ust. H. Ahmad Fauzi, Lc., M.A.",
  leaderTitle: "Pimpinan TPQ Tahfidz Al Bayan",
  signatureUrl: "",
  stampUrl: "",
  cardValidityYears: 3,
  memberIdFormat: "ALB-{CAT}-{YEAR}-{SEQ}",
  categories: ["Santri", "Pengajar", "Pengurus"],
  usageInfo: "1. Kartu ini adalah identitas resmi anggota TPQ Tahfidz Al Bayan.\n2. Wajib dibawa saat kegiatan belajar, tahfidz, dan ujian munaqasyah.\n3. Tidak diperkenankan dipindahtangankan kepada pihak lain.",
  returnInfo: "Apabila menemukan kartu ini, mohon mengembalikannya ke Sekretariat TPQ Tahfidz Al Bayan atau hubungi nomor WhatsApp tertera."
};
function getSettings(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get("institution");
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      logoUrl: !parsed.logoUrl || parsed.logoUrl === LEGACY_LOGO_URL ? OFFICIAL_LOGO_URL : parsed.logoUrl
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
function saveSettings(db, settings) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run("institution", JSON.stringify(settings), now);
}
var DEFAULT_UNIFIED_MFA_CODE = "292802";
function getOrSeedMfaRecord(db) {
  const row = db.prepare("SELECT value, updated_at FROM settings WHERE key = ?").get("mfa_security");
  if (row) {
    try {
      const parsed = JSON.parse(row.value);
      return {
        mfaEnabled: parsed.mfaEnabled !== false,
        mfaPasswordHash: parsed.mfaPasswordHash || hashPassword(DEFAULT_UNIFIED_MFA_CODE),
        mfaPinHash: parsed.mfaPinHash || hashPassword(DEFAULT_UNIFIED_MFA_CODE),
        isDefaultUnifiedPin: Boolean(parsed.isDefaultUnifiedPin),
        updatedAt: parsed.updatedAt || row.updated_at
      };
    } catch {
    }
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const initialPassword = process.env.ADMIN_MFA_PASSWORD?.trim() || DEFAULT_UNIFIED_MFA_CODE;
  const initialPin = process.env.ADMIN_MFA_PIN?.trim() || DEFAULT_UNIFIED_MFA_CODE;
  const record = {
    mfaEnabled: true,
    mfaPasswordHash: hashPassword(initialPassword),
    mfaPinHash: hashPassword(initialPin),
    isDefaultUnifiedPin: initialPassword === DEFAULT_UNIFIED_MFA_CODE && initialPin === DEFAULT_UNIFIED_MFA_CODE,
    updatedAt: now
  };
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run("mfa_security", JSON.stringify(record), now);
  return record;
}
function getMfaSecuritySummary(db) {
  const rec = getOrSeedMfaRecord(db);
  return {
    mfaEnabled: rec.mfaEnabled,
    isDefaultUnifiedPin: rec.isDefaultUnifiedPin,
    updatedAt: rec.updatedAt || null
  };
}
function verifyAdminMfaCredentials(db, mfaPassword, mfaPin) {
  const rec = getOrSeedMfaRecord(db);
  const envPass = process.env.ADMIN_MFA_PASSWORD?.trim();
  const envPin = process.env.ADMIN_MFA_PIN?.trim();
  const passOk = envPass ? timingSafeStringEqual(mfaPassword, envPass) : verifyPassword(mfaPassword, rec.mfaPasswordHash);
  const pinOk = envPin ? timingSafeStringEqual(mfaPin, envPin) : verifyPassword(mfaPin, rec.mfaPinHash);
  return passOk && pinOk;
}
function saveMfaSecurityConfig(db, opts) {
  const current = getOrSeedMfaRecord(db);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const nextPassHash = opts.newMfaPassword ? hashPassword(opts.newMfaPassword) : current.mfaPasswordHash;
  const nextPinHash = opts.newMfaPin ? hashPassword(opts.newMfaPin) : current.mfaPinHash;
  const isDefault = opts.newMfaPassword || opts.newMfaPin ? opts.newMfaPassword === DEFAULT_UNIFIED_MFA_CODE && opts.newMfaPin === DEFAULT_UNIFIED_MFA_CODE : current.isDefaultUnifiedPin;
  const nextRecord = {
    mfaEnabled: opts.mfaEnabled,
    mfaPasswordHash: nextPassHash,
    mfaPinHash: nextPinHash,
    isDefaultUnifiedPin: isDefault,
    updatedAt: now
  };
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run("mfa_security", JSON.stringify(nextRecord), now);
  return {
    mfaEnabled: nextRecord.mfaEnabled,
    isDefaultUnifiedPin: nextRecord.isDefaultUnifiedPin,
    updatedAt: now
  };
}
function cleanupExpiredMfaChallenges(db) {
  db.prepare("DELETE FROM mfa_challenges WHERE expires_at < ?").run((/* @__PURE__ */ new Date()).toISOString());
}
function getAppsScriptServerConfig(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get("apps_script");
  let stored = {};
  if (row) {
    try {
      stored = JSON.parse(row.value);
    } catch {
      stored = {};
    }
  }
  return {
    webAppUrl: (stored.webAppUrl || process.env.APPS_SCRIPT_URL || "").trim(),
    secret: (stored.secret || process.env.APPS_SCRIPT_SECRET || "").trim(),
    autoSync: Boolean(stored.autoSync),
    lastSyncAt: stored.lastSyncAt || null,
    lastSyncStatus: stored.lastSyncStatus || "Belum terhubung"
  };
}
function maskSecret(secret) {
  if (!secret) return "";
  if (secret.length <= 4) return "\u2022\u2022\u2022\u2022";
  return `${secret.slice(0, 2)}\u2022\u2022\u2022\u2022\u2022\u2022${secret.slice(-2)}`;
}
function getAppsScriptPublicConfig(db) {
  const rec = getAppsScriptServerConfig(db);
  return {
    webAppUrl: rec.webAppUrl,
    hasSecret: Boolean(rec.secret),
    secretPreview: maskSecret(rec.secret),
    autoSync: rec.autoSync,
    lastSyncAt: rec.lastSyncAt,
    lastSyncStatus: rec.lastSyncStatus
  };
}
function saveAppsScriptServerConfig(db, patch) {
  const current = getAppsScriptServerConfig(db);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const next = {
    webAppUrl: patch.webAppUrl !== void 0 ? patch.webAppUrl.trim() : current.webAppUrl,
    secret: patch.secret !== void 0 ? patch.secret.trim() : current.secret,
    autoSync: patch.autoSync !== void 0 ? Boolean(patch.autoSync) : current.autoSync,
    lastSyncAt: patch.lastSyncAt !== void 0 ? patch.lastSyncAt : current.lastSyncAt,
    lastSyncStatus: patch.lastSyncStatus !== void 0 ? patch.lastSyncStatus : current.lastSyncStatus
  };
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run("apps_script", JSON.stringify(next), now);
  return getAppsScriptPublicConfig(db);
}
function saveTemplateToDb(db, tpl) {
  const insertTpl = db.prepare(`
    INSERT INTO card_templates (
      id, name, description, category_target, orientation, width_mm, height_mm,
      front_background, back_background, is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      category_target = excluded.category_target,
      orientation = excluded.orientation,
      width_mm = excluded.width_mm,
      height_mm = excluded.height_mm,
      front_background = excluded.front_background,
      back_background = excluded.back_background,
      is_default = excluded.is_default,
      updated_at = excluded.updated_at
  `);
  const delEl = db.prepare("DELETE FROM card_elements WHERE template_id = ?");
  const insEl = db.prepare(`
    INSERT INTO card_elements (id, template_id, side, type, config_json, z_index)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const tx = db.transaction(() => {
    if (tpl.isDefault) {
      db.prepare("UPDATE card_templates SET is_default = 0 WHERE id != ?").run(tpl.id);
    }
    insertTpl.run(
      tpl.id,
      tpl.name,
      tpl.description || "",
      tpl.categoryTarget || "Semua",
      tpl.orientation,
      tpl.widthMm,
      tpl.heightMm,
      JSON.stringify(tpl.frontBackground),
      JSON.stringify(tpl.backBackground),
      tpl.isDefault ? 1 : 0,
      tpl.createdAt,
      tpl.updatedAt
    );
    delEl.run(tpl.id);
    for (const el of tpl.elements) {
      insEl.run(`${tpl.id}__${el.id}`, tpl.id, el.side, el.type, JSON.stringify(el), el.zIndex);
    }
  });
  tx();
}
function listTemplatesFromDb(db) {
  const rows = db.prepare("SELECT * FROM card_templates ORDER BY is_default DESC, created_at ASC").all();
  const elStmt = db.prepare(
    "SELECT config_json FROM card_elements WHERE template_id = ? ORDER BY z_index ASC"
  );
  return rows.map((row) => {
    const elRows = elStmt.all(row.id);
    const elements = elRows.map((er) => JSON.parse(er.config_json));
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      categoryTarget: row.category_target,
      orientation: row.orientation,
      widthMm: row.width_mm,
      heightMm: row.height_mm,
      frontBackground: JSON.parse(row.front_background),
      backBackground: JSON.parse(row.back_background),
      elements,
      isDefault: Boolean(row.is_default),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  });
}
function mapMemberRow(row) {
  return {
    id: String(row.id),
    memberCode: String(row.member_code),
    fullName: String(row.full_name),
    photoUrl: String(row.photo_url || ""),
    category: String(row.category),
    gender: row.gender === "Perempuan" ? "Perempuan" : "Laki-laki",
    birthPlace: String(row.birth_place || ""),
    birthDate: String(row.birth_date || ""),
    address: String(row.address || ""),
    whatsapp: String(row.whatsapp || ""),
    email: String(row.email || ""),
    className: String(row.class_name || ""),
    entryYear: String(row.entry_year || ""),
    guardianName: String(row.guardian_name || ""),
    guardianWhatsapp: String(row.guardian_whatsapp || ""),
    studentStatus: String(row.student_status || ""),
    position: String(row.position || ""),
    teachingField: String(row.teaching_field || ""),
    teacherStatus: String(row.teacher_status || ""),
    division: String(row.division || ""),
    servicePeriod: String(row.service_period || ""),
    joinDate: String(row.join_date || ""),
    adminNotes: String(row.admin_notes || ""),
    status: String(row.status || "Aktif"),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
    cardId: row.card_id ? String(row.card_id) : null,
    cardStatus: row.card_status ? String(row.card_status) : null,
    cardToken: row.card_token ? String(row.card_token) : null,
    cardVersion: row.card_version ? Number(row.card_version) : null
  };
}
function buildCardSnapshot(member, settings) {
  return {
    memberCode: member.memberCode,
    fullName: member.fullName,
    photoUrl: member.photoUrl,
    category: member.category,
    classOrRole: getMemberClassOrRole(member),
    entryYear: member.entryYear || member.joinDate.slice(0, 4),
    memberStatus: member.status,
    institutionName: settings.name,
    institutionLogo: settings.logoUrl,
    institutionAddress: settings.address,
    institutionWhatsapp: settings.whatsapp,
    institutionWebsite: settings.website,
    leaderName: settings.leaderName,
    leaderTitle: settings.leaderTitle,
    signatureUrl: settings.signatureUrl,
    stampUrl: settings.stampUrl
  };
}
function logActivity(db, actorName, actorRole, action, entityType, entityId, detail) {
  db.prepare(
    `INSERT INTO activity_log (id, actor_name, actor_role, action, entity_type, entity_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(generateId("log"), actorName, actorRole, action, entityType, entityId, detail, (/* @__PURE__ */ new Date()).toISOString());
}
function upgradeLegacyLogosAndStarterTemplates(db) {
  const instRow = db.prepare("SELECT value FROM settings WHERE key = ?").get("institution");
  if (instRow) {
    try {
      const parsed = JSON.parse(instRow.value);
      if (!parsed.logoUrl || parsed.logoUrl === LEGACY_LOGO_URL) {
        parsed.logoUrl = OFFICIAL_LOGO_URL;
        saveSettings(db, parsed);
      }
    } catch {
    }
  }
  const cardRows = db.prepare("SELECT id, snapshot_json FROM member_cards").all();
  const updCard = db.prepare("UPDATE member_cards SET snapshot_json = ? WHERE id = ?");
  for (const row of cardRows) {
    if (row.snapshot_json.includes(LEGACY_LOGO_URL)) {
      updCard.run(row.snapshot_json.split(LEGACY_LOGO_URL).join(OFFICIAL_LOGO_URL), row.id);
    }
  }
  const starterIds = /* @__PURE__ */ new Set([
    "tpl-emerald-premium",
    "tpl-forest-gold",
    "tpl-islamic-classic",
    "tpl-minimalist-ivory",
    "tpl-modern-education"
  ]);
  const existingTemplates = listTemplatesFromDb(db);
  const starters = createStarterTemplates();
  for (const existing of existingTemplates) {
    if (!starterIds.has(existing.id)) continue;
    const hasChip = existing.elements.some((el) => el.type === "chip");
    if (!hasChip) {
      const updated = starters.find((s) => s.id === existing.id);
      if (updated) {
        saveTemplateToDb(db, { ...updated, isDefault: existing.isDefault });
      }
    }
  }
}
function seedInitialData(db) {
  const superAdminCount = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get().cnt;
  if (superAdminCount === 0) {
    const initialAdminPass = process.env.ADMIN_PASSCODE?.trim() || DEFAULT_SUPERADMIN_PASSWORD_FALLBACK;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, last_login_at, created_at)
       VALUES (?, ?, ?, 'Super Admin Al Bayan', 'super_admin', NULL, 1, NULL, ?)`
    ).run("usr-superadmin-default", DEFAULT_SUPERADMIN_USERNAME, hashPassword(initialAdminPass), now);
  }
  const instRow = db.prepare("SELECT key FROM settings WHERE key = ?").get("institution");
  if (!instRow) {
    saveSettings(db, DEFAULT_SETTINGS);
  }
  getOrSeedMfaRecord(db);
  const tplCount = db.prepare("SELECT COUNT(*) as cnt FROM card_templates").get().cnt;
  if (tplCount === 0) {
    for (const tpl of createStarterTemplates()) {
      saveTemplateToDb(db, tpl);
    }
  } else {
    upgradeLegacyLogosAndStarterTemplates(db);
  }
  const memberCount = db.prepare("SELECT COUNT(*) as cnt FROM members").get().cnt;
  if (memberCount === 0) {
    const settings = getSettings(db);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const demoMembers = [
      {
        id: "mem-str-001",
        memberCode: "ALB-STR-2026-001",
        fullName: "Muhammad Fatih Al-Hafidz",
        photoUrl: "/src/assets/images/santri_avatar_1_1796005076915.jpg",
        category: "Santri",
        gender: "Laki-laki",
        birthPlace: "Jakarta",
        birthDate: "2015-04-12",
        address: "Jl. Kemang Selatan VIII No. 21, Jakarta Selatan",
        whatsapp: "081234560101",
        email: "fatih.wali@example.id",
        className: "Tahfidz Juz 30 (Reguler)",
        entryYear: "2025",
        guardianName: "Bapak Hendra Wijaya",
        guardianWhatsapp: "081234560101",
        studentStatus: "Aktif",
        position: "",
        teachingField: "",
        teacherStatus: "",
        division: "",
        servicePeriod: "",
        joinDate: "2025-07-14",
        adminNotes: "Hafalan lancar Juz 30, persiapan munaqasyah.",
        status: "Aktif"
      },
      {
        id: "mem-str-002",
        memberCode: "ALB-STR-2026-002",
        fullName: "Aisyah Humaira Zahra",
        photoUrl: "/src/assets/images/santri_avatar_2_1796005076672.jpg",
        category: "Santri",
        gender: "Perempuan",
        birthPlace: "Depok",
        birthDate: "2016-01-23",
        address: "Jl. Cinere Raya Blok C4, Depok",
        whatsapp: "081377880202",
        email: "aisyah.wali@example.id",
        className: "Tahfidz Juz 29 (Unggulan)",
        entryYear: "2025",
        guardianName: "Ibu Nurul Hidayah",
        guardianWhatsapp: "081377880202",
        studentStatus: "Aktif",
        position: "",
        teachingField: "",
        teacherStatus: "",
        division: "",
        servicePeriod: "",
        joinDate: "2025-08-03",
        adminNotes: "Santri teladan semester ganjil.",
        status: "Aktif"
      },
      {
        id: "mem-str-003",
        memberCode: "ALB-STR-2026-003",
        fullName: "Zaid Abdurrahman Hakim",
        photoUrl: "",
        category: "Santri",
        gender: "Laki-laki",
        birthPlace: "Tangerang Selatan",
        birthDate: "2014-09-18",
        address: "Komplek Griya Bintaro Indah No. 8",
        whatsapp: "085699110303",
        email: "",
        className: "Tahsin & Tilawah B",
        entryYear: "2026",
        guardianName: "Bapak Arif Rahman",
        guardianWhatsapp: "085699110303",
        studentStatus: "Aktif",
        position: "",
        teachingField: "",
        teacherStatus: "",
        division: "",
        servicePeriod: "",
        joinDate: "2026-01-12",
        adminNotes: "Pendaftar gelombang 1 tahun 2026.",
        status: "Aktif"
      },
      {
        id: "mem-str-004",
        memberCode: "ALB-STR-2026-004",
        fullName: "Khadijah Salsabila Putri",
        photoUrl: "",
        category: "Santri",
        gender: "Perempuan",
        birthPlace: "Jakarta",
        birthDate: "2015-11-05",
        address: "Jl. Ampera Raya No. 45, Jakarta Selatan",
        whatsapp: "081944550404",
        email: "",
        className: "Tahfidz Juz 30 (Reguler)",
        entryYear: "2026",
        guardianName: "Ibu Rina Kusuma",
        guardianWhatsapp: "081944550404",
        studentStatus: "Aktif",
        position: "",
        teachingField: "",
        teacherStatus: "",
        division: "",
        servicePeriod: "",
        joinDate: "2026-02-05",
        adminNotes: "Menunggu penerbitan kartu cetak perdana.",
        status: "Aktif"
      },
      {
        id: "mem-pgr-001",
        memberCode: "ALB-PGR-2026-001",
        fullName: "Ust. Salman Al-Farisi, S.Pd.I",
        photoUrl: "/src/assets/images/pengajar_avatar_1_1796005078635.jpg",
        category: "Pengajar",
        gender: "Laki-laki",
        birthPlace: "Bogor",
        birthDate: "1991-06-15",
        address: "Jl. Ragunan Raya No. 19, Pasar Minggu",
        whatsapp: "081211220505",
        email: "salman.alfarisi@tpqalbayan.sch.id",
        className: "",
        entryYear: "2023",
        guardianName: "",
        guardianWhatsapp: "",
        studentStatus: "",
        position: "Koordinator Tahfidz",
        teachingField: "Tahfidz Al-Quran & Tajwid",
        teacherStatus: "Tetap",
        division: "",
        servicePeriod: "",
        joinDate: "2025-09-01",
        adminNotes: "Pembimbing halaqah Juz 29 dan Juz 30.",
        status: "Aktif"
      },
      {
        id: "mem-pgr-002",
        memberCode: "ALB-PGR-2026-002",
        fullName: "Ustdz. Maryam Az-Zahra, S.Ag",
        photoUrl: "",
        category: "Pengajar",
        gender: "Perempuan",
        birthPlace: "Bandung",
        birthDate: "1994-03-08",
        address: "Jl. Pejaten Barat II No. 12, Jakarta Selatan",
        whatsapp: "081355660606",
        email: "maryam.azzahra@tpqalbayan.sch.id",
        className: "",
        entryYear: "2024",
        guardianName: "",
        guardianWhatsapp: "",
        studentStatus: "",
        position: "Pengajar Senior",
        teachingField: "Tahsin Metode Ummi & Adab",
        teacherStatus: "Tetap",
        division: "",
        servicePeriod: "",
        joinDate: "2025-10-15",
        adminNotes: "Pengampu kelas tahsin anak.",
        status: "Aktif"
      },
      {
        id: "mem-prs-001",
        memberCode: "ALB-PRS-2026-001",
        fullName: "Ustdz. Fathimah Az-Zahra, M.Pd",
        photoUrl: "/src/assets/images/pengurus_avatar_1_1796005079594.jpg",
        category: "Pengurus",
        gender: "Perempuan",
        birthPlace: "Jakarta",
        birthDate: "1993-10-20",
        address: "Jl. Cilandak Tengah III No. 7, Jakarta Selatan",
        whatsapp: "081288990707",
        email: "fathimah@tpqalbayan.sch.id",
        className: "",
        entryYear: "2024",
        guardianName: "",
        guardianWhatsapp: "",
        studentStatus: "",
        position: "Sekretaris Lembaga",
        teachingField: "",
        teacherStatus: "",
        division: "Kesekretariatan & Akademik",
        servicePeriod: "2024\u20132027",
        joinDate: "2025-11-20",
        adminNotes: "Penanggung jawab administrasi santri & kartu digital.",
        status: "Aktif"
      },
      {
        id: "mem-str-005",
        memberCode: "ALB-STR-2025-019",
        fullName: "Ibrahim Naufal Pratama",
        photoUrl: "",
        category: "Santri",
        gender: "Laki-laki",
        birthPlace: "Jakarta",
        birthDate: "2012-08-14",
        address: "Jl. Fatmawati No. 88, Jakarta Selatan",
        whatsapp: "081522330808",
        email: "",
        className: "Alumni Khatam Juz 30",
        entryYear: "2022",
        guardianName: "Bapak Dwi Pratama",
        guardianWhatsapp: "081522330808",
        studentStatus: "Lulus",
        position: "",
        teachingField: "",
        teacherStatus: "",
        division: "",
        servicePeriod: "",
        joinDate: "2025-07-01",
        adminNotes: "Lulus wisuda tahfidz angkatan IV.",
        status: "Lulus"
      }
    ];
    const insMember = db.prepare(`
      INSERT INTO members (
        id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
        address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
        student_status, position, teaching_field, teacher_status, division, service_period,
        join_date, admin_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insCard = db.prepare(`
      INSERT INTO member_cards (
        id, member_id, template_id, verification_token, status, version,
        issued_at, expires_at, snapshot_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insVer = db.prepare(`
      INSERT INTO card_versions (
        id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const seedCardsSpec = [
      {
        memberId: "mem-str-001",
        templateId: "tpl-emerald-premium",
        status: "Aktif",
        issuedAt: "2026-01-15T08:00:00.000Z",
        expiresAt: "2029-01-15T08:00:00.000Z"
      },
      {
        memberId: "mem-str-002",
        templateId: "tpl-islamic-classic",
        status: "Aktif",
        issuedAt: "2026-01-18T09:30:00.000Z",
        expiresAt: "2029-01-18T09:30:00.000Z"
      },
      {
        memberId: "mem-pgr-001",
        templateId: "tpl-forest-gold",
        status: "Aktif",
        issuedAt: "2026-01-10T07:45:00.000Z",
        expiresAt: "2029-01-10T07:45:00.000Z"
      },
      {
        memberId: "mem-prs-001",
        templateId: "tpl-modern-education",
        status: "Aktif",
        issuedAt: "2026-01-12T10:15:00.000Z",
        expiresAt: "2029-01-12T10:15:00.000Z"
      },
      {
        memberId: "mem-str-003",
        templateId: "tpl-minimalist-ivory",
        status: "Menunggu Verifikasi",
        issuedAt: null,
        expiresAt: "2029-02-01T00:00:00.000Z"
      },
      {
        memberId: "mem-str-005",
        templateId: "tpl-emerald-premium",
        status: "Nonaktif",
        issuedAt: "2025-07-02T08:00:00.000Z",
        expiresAt: "2026-07-02T08:00:00.000Z"
      }
    ];
    const tx = db.transaction(() => {
      for (const m of demoMembers) {
        insMember.run(
          m.id,
          m.memberCode,
          m.fullName,
          m.photoUrl,
          m.category,
          m.gender,
          m.birthPlace,
          m.birthDate,
          m.address,
          m.whatsapp,
          m.email,
          m.className,
          m.entryYear,
          m.guardianName,
          m.guardianWhatsapp,
          m.studentStatus,
          m.position,
          m.teachingField,
          m.teacherStatus,
          m.division,
          m.servicePeriod,
          m.joinDate,
          m.adminNotes,
          m.status,
          now,
          now
        );
      }
      for (const spec of seedCardsSpec) {
        const memberObj = demoMembers.find((m) => m.id === spec.memberId);
        if (!memberObj) continue;
        const fullMember = { ...memberObj, createdAt: now, updatedAt: now };
        const snap = buildCardSnapshot(fullMember, settings);
        const cardId = generateId("crd");
        const token = generateVerificationToken();
        insCard.run(
          cardId,
          spec.memberId,
          spec.templateId,
          token,
          spec.status,
          1,
          spec.issuedAt,
          spec.expiresAt,
          JSON.stringify(snap),
          now,
          now
        );
        insVer.run(
          generateId("ver"),
          cardId,
          1,
          spec.templateId,
          spec.status,
          JSON.stringify(snap),
          "Penerbitan kartu identitas perdana",
          "Sistem Al Bayan",
          now
        );
      }
    });
    tx();
  }
  const annCount = db.prepare("SELECT COUNT(*) as cnt FROM announcements").get().cnt;
  if (annCount === 0) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const insAnn = db.prepare(`
      INSERT INTO announcements (id, title, content, target_category, is_pinned, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insAnn.run(
      "ann-001",
      "Penerbitan Kartu Identitas Digital Semester Genap",
      "Seluruh santri, pengajar, dan pengurus TPQ Tahfidz Al Bayan kini dapat mengunduh kartu identitas digital melalui Portal Anggota dan memverifikasi keabsahan kartu lewat QR Code.",
      "Semua",
      1,
      "Sekretariat Al Bayan",
      now
    );
    insAnn.run(
      "ann-002",
      "Jadwal Munaqasyah Tahfidz Juz 30 & 29",
      "Ujian munaqasyah akan dilaksanakan pada hari Ahad pekan kedua bulan ini. Santri peserta wajib membawa kartu identitas resmi saat registrasi ulang.",
      "Santri",
      0,
      "Koordinator Tahfidz",
      now
    );
    insAnn.run(
      "ann-003",
      "Rapat Evaluasi Pengajar & Kurikulum Tahsin",
      "Dimohon kehadiran seluruh asatidz pada hari Sabtu pukul 09.00 WIB di Ruang Utama TPQ Al Bayan untuk penyelarasan target hafalan triwulan.",
      "Pengajar",
      0,
      "Pimpinan Lembaga",
      now
    );
  }
  const logCount = db.prepare("SELECT COUNT(*) as cnt FROM activity_log").get().cnt;
  if (logCount === 0) {
    logActivity(
      db,
      "Sistem Al Bayan",
      "system",
      "MIGRATION_CHECK",
      "database",
      "albayan.db",
      "Inisialisasi database dan 5 template kartu identitas standar CR80 selesai dengan aman."
    );
  }
}

// server/app.ts
var SESSION_DURATION_MS = 1e3 * 60 * 60 * 12;
var MFA_CHALLENGE_DURATION_MS = 1e3 * 60 * 10;
function createSessionForUser(user) {
  const db = getDb();
  const now = /* @__PURE__ */ new Date();
  const expiresMs = now.getTime() + SESSION_DURATION_MS;
  const expiresAt = new Date(expiresMs).toISOString();
  const token = signAuthToken({
    type: "session",
    uid: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    memberId: user.memberId,
    exp: expiresMs
  });
  const tokenHash = hashSessionToken(token);
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, user.id, expiresAt, now.toISOString());
  return token;
}
function createMfaChallengeForUser(user) {
  const db = getDb();
  cleanupExpiredMfaChallenges(db);
  const now = /* @__PURE__ */ new Date();
  const expiresMs = now.getTime() + MFA_CHALLENGE_DURATION_MS;
  const expiresAt = new Date(expiresMs).toISOString();
  const token = signAuthToken({
    type: "mfa",
    uid: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    memberId: user.memberId,
    exp: expiresMs
  });
  const tokenHash = hashSessionToken(token);
  db.prepare(
    "INSERT INTO mfa_challenges (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, user.id, expiresAt, now.toISOString());
  return token;
}
function authMiddleware(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Sesi tidak ditemukan. Silakan masuk kembali." });
    return;
  }
  const rawToken = header.slice(7).trim();
  if (!rawToken) {
    res.status(401).json({ error: "Token sesi tidak valid." });
    return;
  }
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const revoked = db.prepare("SELECT token_hash FROM revoked_tokens WHERE token_hash = ?").get(tokenHash);
  if (revoked) {
    res.status(401).json({ error: "Sesi telah keluar. Silakan masuk kembali." });
    return;
  }
  const row = db.prepare(
    `SELECT s.token_hash, s.expires_at, u.id, u.username, u.full_name, u.role, u.member_id, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
  ).get(tokenHash);
  if (row) {
    if (!row.is_active) {
      res.status(401).json({ error: "Sesi tidak valid atau akun dinonaktifkan." });
      return;
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
      res.status(401).json({ error: "Sesi telah berakhir. Silakan masuk kembali." });
      return;
    }
    req.user = {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      role: row.role,
      memberId: row.member_id
    };
    req.sessionTokenHash = tokenHash;
    req.sessionExpiresAt = row.expires_at;
    next();
    return;
  }
  const verifiedPayload = verifyAuthToken(rawToken, "session");
  if (!verifiedPayload) {
    res.status(401).json({ error: "Sesi tidak valid atau telah berakhir. Silakan masuk kembali." });
    return;
  }
  const dbUser = db.prepare("SELECT id, username, full_name, role, member_id, is_active FROM users WHERE id = ?").get(verifiedPayload.uid);
  if (dbUser) {
    if (!dbUser.is_active) {
      res.status(401).json({ error: "Sesi tidak valid atau akun dinonaktifkan." });
      return;
    }
    req.user = {
      id: dbUser.id,
      username: dbUser.username,
      fullName: dbUser.full_name,
      role: dbUser.role,
      memberId: dbUser.member_id
    };
  } else {
    req.user = {
      id: verifiedPayload.uid,
      username: verifiedPayload.username,
      fullName: verifiedPayload.fullName,
      role: verifiedPayload.role,
      memberId: verifiedPayload.memberId
    };
  }
  req.sessionTokenHash = tokenHash;
  req.sessionExpiresAt = new Date(verifiedPayload.exp).toISOString();
  next();
}
function requireAction(action) {
  return (req, res, next) => {
    if (!req.user || !canPerformAction(req.user.role, action)) {
      res.status(403).json({ error: "Anda tidak memiliki hak akses untuk tindakan ini." });
      return;
    }
    next();
  };
}
function getAllMembersWithLatestCard() {
  const db = getDb();
  const rows = db.prepare(
    `SELECT m.*,
              mc.id AS card_id,
              mc.status AS card_status,
              mc.verification_token AS card_token,
              mc.version AS card_version
       FROM members m
       LEFT JOIN member_cards mc ON mc.id = (
         SELECT id FROM member_cards WHERE member_id = m.id ORDER BY updated_at DESC LIMIT 1
       )
       ORDER BY m.created_at DESC`
  ).all();
  return rows.map(mapMemberRow);
}
function getAllCardsWithMembers() {
  const db = getDb();
  const rows = db.prepare(
    `SELECT mc.*, ct.name AS template_name, m.member_code AS m_code, m.full_name AS m_name,
              m.category AS m_category, m.status AS m_status, m.photo_url AS m_photo,
              m.class_name AS m_class, m.position AS m_position, m.division AS m_division
       FROM member_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN card_templates ct ON ct.id = mc.template_id
       ORDER BY mc.updated_at DESC`
  ).all();
  return rows.map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    templateId: String(r.template_id),
    verificationToken: String(r.verification_token),
    status: String(r.status),
    version: Number(r.version),
    issuedAt: r.issued_at ? String(r.issued_at) : null,
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    snapshot: JSON.parse(String(r.snapshot_json)),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    templateName: r.template_name ? String(r.template_name) : "Template"
  }));
}
function buildAppsScriptSyncPayload(db) {
  const settings = getSettings(db);
  const members = getAllMembersWithLatestCard();
  const cards = getAllCardsWithMembers();
  const templates = listTemplatesFromDb(db);
  const announcements = db.prepare("SELECT * FROM announcements ORDER BY is_pinned DESC, created_at DESC LIMIT 100").all().map((r) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    targetCategory: r.target_category,
    isPinned: Boolean(r.is_pinned),
    createdBy: r.created_by,
    createdAt: r.created_at
  }));
  const verifications = db.prepare("SELECT * FROM verifications ORDER BY verified_at DESC LIMIT 150").all().map((r) => ({
    id: r.id,
    cardId: r.card_id,
    token: r.token,
    resultStatus: r.result_status,
    userAgent: r.user_agent,
    verifiedAt: r.verified_at
  }));
  const activityLogs = db.prepare("SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 150").all().map((r) => ({
    id: r.id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    detail: r.detail,
    createdAt: r.created_at
  }));
  return {
    settings,
    members,
    cards,
    templates: templates.map((t) => ({
      id: t.id,
      name: t.name,
      categoryTarget: t.categoryTarget,
      orientation: t.orientation,
      widthMm: t.widthMm,
      heightMm: t.heightMm,
      isDefault: t.isDefault,
      updatedAt: t.updatedAt
    })),
    announcements,
    verifications,
    activityLogs
  };
}
async function invokeAppsScript(webAppUrl, secret, action, data) {
  const urlCheck = validateAppsScriptUrl(webAppUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || "URL Web App Google Apps Script belum diisi.");
  }
  const response = await fetch(urlCheck.normalizedUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      action,
      ...secret ? { secret } : {},
      data
    }),
    redirect: "follow",
    signal: AbortSignal.timeout(9e3)
  });
  if (response.url) {
    const finalParsed = new URL(response.url);
    const finalHost = finalParsed.hostname.toLowerCase();
    if (finalParsed.protocol !== "https:" || finalHost !== "script.google.com" && finalHost !== "script.googleusercontent.com") {
      throw new Error("Redirect tujuan Apps Script berada di luar domain resmi Google.");
    }
  }
  const rawText = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      `Respon Apps Script bukan JSON valid (HTTP ${response.status}). Pastikan akses Web App disetel ke "Anyone".`
    );
  }
  if (!response.ok || parsed.ok === false) {
    throw new Error(parsed.error || `Gagal sinkronisasi ke Apps Script (HTTP ${response.status}).`);
  }
  return parsed;
}
function scheduleAppsScriptAutoSync() {
  setTimeout(() => {
    void (async () => {
      try {
        const db = getDb();
        const cfg = getAppsScriptServerConfig(db);
        if (!cfg.autoSync || !cfg.webAppUrl) return;
        const urlCheck = validateAppsScriptUrl(cfg.webAppUrl);
        if (!urlCheck.valid || !urlCheck.normalizedUrl) return;
        const payload = buildAppsScriptSyncPayload(db);
        await invokeAppsScript(urlCheck.normalizedUrl, cfg.secret, "sync_all", payload);
        saveAppsScriptServerConfig(db, {
          lastSyncAt: (/* @__PURE__ */ new Date()).toISOString(),
          lastSyncStatus: "Sinkronisasi otomatis berhasil"
        });
      } catch (err) {
        try {
          const db = getDb();
          saveAppsScriptServerConfig(db, {
            lastSyncStatus: `Gagal sinkron otomatis: ${sanitizeText(err?.message || "Timeout", 120)}`
          });
        } catch {
        }
      }
    })();
  }, 15);
}
var PERMANENT_ADMIN_GATE_CODE = "2026";
var GATE_TOKEN_DURATION_MS = 1e3 * 60 * 60 * 4;
function pullAppsScriptDataIntoDb(db, remoteResult) {
  const remoteMembers = Array.isArray(remoteResult.members) ? remoteResult.members : [];
  const remoteAnnouncements = Array.isArray(remoteResult.announcements) ? remoteResult.announcements : [];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let importedCount = 0;
  const upsertMember = db.prepare(`
    INSERT INTO members (
      id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
      address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
      student_status, position, teaching_field, teacher_status, division, service_period,
      join_date, admin_notes, status, created_at, updated_at
    ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(member_code) DO UPDATE SET
      full_name = excluded.full_name,
      category = excluded.category,
      gender = excluded.gender,
      whatsapp = excluded.whatsapp,
      email = excluded.email,
      class_name = excluded.class_name,
      position = excluded.position,
      division = excluded.division,
      status = excluded.status,
      updated_at = excluded.updated_at
  `);
  const upsertAnn = db.prepare(`
    INSERT INTO announcements (id, title, content, target_category, is_pinned, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      target_category = excluded.target_category,
      is_pinned = excluded.is_pinned
  `);
  const tx = db.transaction(() => {
    for (const rm of remoteMembers.slice(0, 1e3)) {
      const code = sanitizeText(rm.memberCode, 60);
      const fullName = sanitizeText(rm.fullName, 140);
      if (!code || !fullName) continue;
      const id = sanitizeText(rm.id, 80) || generateId("mem");
      const category = sanitizeText(rm.category || "Santri", 60);
      const gender = rm.gender === "Perempuan" ? "Perempuan" : "Laki-laki";
      const status = ["Aktif", "Nonaktif", "Lulus", "Mengundurkan diri"].includes(rm.status) ? rm.status : "Aktif";
      upsertMember.run(
        id,
        code,
        fullName,
        category,
        gender,
        sanitizeText(rm.birthPlace, 80),
        sanitizeText(rm.birthDate, 20),
        sanitizeText(rm.address, 300),
        normalizeWhatsapp(sanitizeText(rm.whatsapp, 30)),
        sanitizeText(rm.email, 120),
        sanitizeText(rm.className, 100),
        sanitizeText(rm.entryYear || String((/* @__PURE__ */ new Date()).getFullYear()), 10),
        sanitizeText(rm.guardianName, 120),
        normalizeWhatsapp(sanitizeText(rm.guardianWhatsapp, 30)),
        category === "Santri" ? "Aktif" : "",
        sanitizeText(rm.position, 100),
        sanitizeText(rm.teachingField, 120),
        category === "Pengajar" ? "Tetap" : "",
        sanitizeText(rm.division, 100),
        sanitizeText(rm.servicePeriod, 60),
        sanitizeText(rm.joinDate || now.slice(0, 10), 20),
        sanitizeText(rm.adminNotes, 400),
        status,
        now,
        now
      );
      importedCount += 1;
    }
    for (const ra of remoteAnnouncements.slice(0, 100)) {
      const id = sanitizeText(ra.id, 80);
      const title = sanitizeText(ra.title, 140);
      const content = sanitizeText(ra.content, 1500);
      if (!id || !title || !content) continue;
      upsertAnn.run(
        id,
        title,
        content,
        sanitizeText(ra.targetCategory || "Semua", 50),
        ra.isPinned ? 1 : 0,
        sanitizeText(ra.createdBy || "Google Sheets", 100),
        sanitizeText(ra.createdAt || now, 40)
      );
    }
  });
  tx();
  return importedCount;
}
function createApiRouter() {
  const router = express.Router();
  router.get("/health", (_req, res) => {
    res.json({
      ok: true,
      engine: getDbEngine(),
      vercel: isVercelRuntime(),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  router.get("/public/settings", (_req, res) => {
    const db = getDb();
    const s = getSettings(db);
    res.json({
      name: s.name,
      tagline: s.tagline,
      logoUrl: s.logoUrl,
      address: s.address,
      whatsapp: s.whatsapp,
      website: s.website
    });
  });
  router.get("/auth/status", (_req, res) => {
    const db = getDb();
    const superAdminCount = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get().cnt;
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const settings = getSettings(db);
    const mfaSummary = getMfaSecuritySummary(db);
    const appsCfg = getAppsScriptPublicConfig(db);
    res.json({
      needsSetup: superAdminCount === 0 && !hasEnvPasscode,
      hasEnvPasscode,
      mfaEnabled: mfaSummary.mfaEnabled,
      adminGateRequired: true,
      appsScriptConnected: Boolean(appsCfg.webAppUrl),
      institutionName: settings.name,
      institutionLogo: settings.logoUrl,
      institutionTagline: settings.tagline
    });
  });
  router.post("/auth/unlock-gate", (req, res) => {
    const db = getDb();
    const gateCode = typeof req.body?.gateCode === "string" ? req.body.gateCode.trim() : "";
    if (!gateCode) {
      res.status(400).json({ error: "Masukkan Kode Gembok Login Admin terlebih dahulu." });
      return;
    }
    if (!timingSafeStringEqual(gateCode, PERMANENT_ADMIN_GATE_CODE)) {
      logActivity(db, "Anonim", "guest", "ADMIN_GATE_FAILED", "auth", "gate", "Percobaan kode gembok Login Admin gagal.");
      res.status(401).json({ error: "Kode Gembok salah. Akses halaman Login Admin ditolak." });
      return;
    }
    const gateToken = signAuthToken({
      type: "gate",
      uid: "admin-gate",
      username: "admin-gate",
      fullName: "Admin Gate",
      role: "super_admin",
      memberId: null,
      exp: Date.now() + GATE_TOKEN_DURATION_MS
    });
    res.json({
      ok: true,
      gateToken,
      appsScript: getAppsScriptPublicConfig(db)
    });
  });
  router.post("/auth/apps-script/connect", async (req, res) => {
    const db = getDb();
    const gateToken = typeof req.body?.gateToken === "string" ? req.body.gateToken.trim() : "";
    if (!verifyAuthToken(gateToken, "gate")) {
      res.status(403).json({ error: "Kunci Gembok Login Admin wajib dibuka terlebih dahulu." });
      return;
    }
    const current = getAppsScriptServerConfig(db);
    const webAppUrlInput = typeof req.body?.webAppUrl === "string" ? req.body.webAppUrl.trim() : current.webAppUrl;
    const autoSync = req.body?.autoSync !== void 0 ? Boolean(req.body.autoSync) : current.autoSync;
    const mode = req.body?.mode === "push" ? "push" : req.body?.mode === "pull" ? "pull" : "connect";
    const urlCheck = validateAppsScriptUrl(webAppUrlInput);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.error || "Masukkan URL Web App Apps Script (/exec) yang valid." });
      return;
    }
    const effectiveSecret = "";
    try {
      saveAppsScriptServerConfig(db, {
        webAppUrl: urlCheck.normalizedUrl,
        secret: "",
        autoSync
      });
      const pingResult = await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, "ping");
      const spreadsheetName = sanitizeText(pingResult.spreadsheetName || "Google Sheets", 80);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let syncAction = "pulled";
      let importedCount = 0;
      if (mode === "push") {
        const payload = buildAppsScriptSyncPayload(db);
        await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, "sync_all", payload);
        syncAction = "pushed";
        saveAppsScriptServerConfig(db, {
          lastSyncAt: now,
          lastSyncStatus: `Terkoneksi \xB7 Push ${payload.members.length} anggota ke ${spreadsheetName}`
        });
      } else {
        const pullResult = await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, "pull_all");
        const remoteMembers = Array.isArray(pullResult.members) ? pullResult.members : [];
        const remoteAnnouncements = Array.isArray(pullResult.announcements) ? pullResult.announcements : [];
        if (remoteMembers.length > 0 || remoteAnnouncements.length > 0 || mode === "pull") {
          importedCount = pullAppsScriptDataIntoDb(db, pullResult);
          syncAction = "pulled";
          saveAppsScriptServerConfig(db, {
            lastSyncAt: now,
            lastSyncStatus: `Terkoneksi (${spreadsheetName}) \xB7 ${importedCount} data ditarik`
          });
        } else {
          const payload = buildAppsScriptSyncPayload(db);
          await invokeAppsScript(urlCheck.normalizedUrl, effectiveSecret, "sync_all", payload);
          syncAction = "pushed_initial";
          saveAppsScriptServerConfig(db, {
            lastSyncAt: now,
            lastSyncStatus: `Terkoneksi (${spreadsheetName}) \xB7 Sinkron awal ${payload.members.length} anggota`
          });
        }
      }
      logActivity(
        db,
        "Portal Login Admin",
        "super_admin",
        "APPS_SCRIPT_LOGIN_SYNC",
        "integration",
        "apps_script",
        `Menghubungkan & sinkronisasi Apps Script (${spreadsheetName}, mode: ${syncAction}).`
      );
      const appsScriptSyncToken = signAuthToken({
        type: "apps_script",
        uid: "apps-script-sync",
        username: "apps-script-sync",
        fullName: "Apps Script Sync",
        role: "super_admin",
        memberId: null,
        exp: Date.now() + 1e3 * 60 * 60 * 12,
        meta: {
          webAppUrl: urlCheck.normalizedUrl,
          secret: effectiveSecret,
          autoSync
        }
      });
      res.json({
        ok: true,
        spreadsheetName,
        syncAction,
        importedCount,
        config: getAppsScriptPublicConfig(db),
        appsScriptSyncToken
      });
    } catch (err) {
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal koneksi: ${sanitizeText(err?.message || "Timeout", 120)}`
      });
      res.status(400).json({
        error: err?.message || "Gagal menghubungkan ke URL /exec Google Apps Script.",
        config: config2
      });
    }
  });
  router.post("/auth/setup", (req, res) => {
    const db = getDb();
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (hasEnvPasscode) {
      res.status(409).json({ error: "Konfigurasi sandi server sudah aktif. Silakan masuk langsung." });
      return;
    }
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName || "Super Admin Al Bayan", 120);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      res.status(400).json({ error: "Username minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah)." });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "Kata sandi minimal 8 karakter." });
      return;
    }
    const userId = generateId("usr");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const passHash = hashPassword(password);
    const claimTx = db.transaction(() => {
      const existingSuper = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get().cnt;
      if (existingSuper > 0) {
        return false;
      }
      db.prepare(
        `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, last_login_at, created_at)
         VALUES (?, ?, ?, ?, 'super_admin', NULL, 1, ?, ?)`
      ).run(userId, username, passHash, fullName, now, now);
      return true;
    });
    const claimed = claimTx();
    if (!claimed) {
      res.status(409).json({ error: "Akun Super Admin sudah dibuat sebelumnya. Silakan login." });
      return;
    }
    logActivity(db, fullName, "super_admin", "SETUP_ADMIN", "user", userId, `Aktivasi akun Super Admin (${username}).`);
    const mfaSummary = getMfaSecuritySummary(db);
    const createdUser = { id: userId, username, fullName, role: "super_admin", memberId: null };
    if (mfaSummary.mfaEnabled) {
      const mfaToken = createMfaChallengeForUser(createdUser);
      res.status(201).json({
        mfaRequired: true,
        mfaToken,
        user: createdUser
      });
      return;
    }
    const token = createSessionForUser(createdUser);
    res.status(201).json({
      token,
      user: createdUser
    });
  });
  router.post("/auth/login", (req, res) => {
    const db = getDb();
    const identifier = sanitizeText(req.body?.identifier || req.body?.username, 80);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const portalType = req.body?.portal === "member" ? "member" : "admin";
    if (portalType === "admin") {
      const gateToken = typeof req.body?.gateToken === "string" ? req.body.gateToken.trim() : "";
      if (!verifyAuthToken(gateToken, "gate")) {
        res.status(403).json({ error: "Kunci Gembok Login Admin wajib dibuka dengan kode akses yang benar." });
        return;
      }
      const appsSyncToken = typeof req.body?.appsScriptSyncToken === "string" ? req.body.appsScriptSyncToken.trim() : "";
      if (appsSyncToken && !getAppsScriptServerConfig(db).webAppUrl) {
        const verifiedSync = verifyAuthToken(appsSyncToken, "apps_script");
        const meta = verifiedSync?.meta;
        if (meta && typeof meta.webAppUrl === "string" && meta.webAppUrl) {
          saveAppsScriptServerConfig(db, {
            webAppUrl: meta.webAppUrl,
            secret: typeof meta.secret === "string" ? meta.secret : "",
            autoSync: Boolean(meta.autoSync),
            lastSyncStatus: "Terkoneksi via sesi Login Admin"
          });
        }
      }
    }
    if (!identifier || !password) {
      res.status(400).json({ error: "ID/Username dan kata sandi wajib diisi." });
      return;
    }
    const mfaSummary = getMfaSecuritySummary(db);
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (portalType === "admin" && envPasscode && envPasscode.length > 0) {
      if ((identifier.toLowerCase() === "admin" || identifier.toLowerCase() === "superadmin") && timingSafeStringEqual(password, envPasscode)) {
        let envAdmin = db.prepare("SELECT * FROM users WHERE role = 'super_admin' ORDER BY created_at ASC LIMIT 1").get();
        const now2 = (/* @__PURE__ */ new Date()).toISOString();
        if (!envAdmin) {
          const id = generateId("usr");
          db.prepare(
            `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, last_login_at, created_at)
             VALUES (?, 'superadmin', ?, 'Super Admin Al Bayan', 'super_admin', NULL, 1, ?, ?)`
          ).run(id, hashPassword(envPasscode), now2, now2);
          envAdmin = { id, username: "superadmin", full_name: "Super Admin Al Bayan", role: "super_admin", member_id: null };
        }
        const userDto2 = {
          id: envAdmin.id,
          username: envAdmin.username,
          fullName: envAdmin.full_name,
          role: envAdmin.role,
          memberId: envAdmin.member_id
        };
        if (mfaSummary.mfaEnabled) {
          const mfaToken = createMfaChallengeForUser(userDto2);
          res.json({ mfaRequired: true, mfaToken, user: userDto2 });
          return;
        }
        db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now2, envAdmin.id);
        const token2 = createSessionForUser(userDto2);
        logActivity(db, envAdmin.full_name, "super_admin", "LOGIN", "auth", envAdmin.id, "Login Super Admin berhasil.");
        res.json({ token: token2, user: userDto2 });
        return;
      }
    }
    let userRow = db.prepare("SELECT * FROM users WHERE LOWER(username) = LOWER(?)").get(identifier);
    if (!userRow && portalType === "member") {
      userRow = db.prepare(
        `SELECT u.* FROM users u
           JOIN members m ON m.id = u.member_id
           WHERE LOWER(m.member_code) = LOWER(?)`
      ).get(identifier);
    }
    if (!userRow || !userRow.is_active) {
      res.status(401).json({ error: "ID/Username atau kata sandi tidak sesuai." });
      return;
    }
    if (portalType === "admin" && userRow.role === "member") {
      res.status(403).json({ error: "Akun anggota silakan masuk melalui tab Portal Anggota." });
      return;
    }
    if (portalType === "member" && userRow.role !== "member") {
      res.status(403).json({ error: "Akun pengelola silakan masuk melalui tab Login Admin." });
      return;
    }
    if (!verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: "ID/Username atau kata sandi tidak sesuai." });
      return;
    }
    const userDto = {
      id: userRow.id,
      username: userRow.username,
      fullName: userRow.full_name,
      role: userRow.role,
      memberId: userRow.member_id
    };
    if (portalType === "admin" && mfaSummary.mfaEnabled) {
      const mfaToken = createMfaChallengeForUser(userDto);
      res.json({ mfaRequired: true, mfaToken, user: userDto });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now, userRow.id);
    const token = createSessionForUser(userDto);
    logActivity(
      db,
      userRow.full_name,
      userRow.role,
      "LOGIN",
      "auth",
      userRow.id,
      `Login berhasil ke ${portalType === "member" ? "Portal Anggota" : "Dashboard Admin"}.`
    );
    res.json({ token, user: userDto });
  });
  router.post("/auth/verify-mfa", (req, res) => {
    const db = getDb();
    cleanupExpiredMfaChallenges(db);
    const mfaToken = typeof req.body?.mfaToken === "string" ? req.body.mfaToken.trim() : "";
    const mfaPassword = typeof req.body?.mfaPassword === "string" ? req.body.mfaPassword.trim() : "";
    const mfaPin = typeof req.body?.mfaPin === "string" ? req.body.mfaPin.trim() : "";
    if (!mfaToken) {
      res.status(401).json({ error: "Sesi verifikasi MFA telah berakhir. Silakan login ulang." });
      return;
    }
    if (!mfaPassword || !mfaPin) {
      res.status(400).json({ error: "Password MFA dan Kode PIN Keamanan 6 digit wajib diisi." });
      return;
    }
    if (!validateSixDigitPin(mfaPin)) {
      res.status(400).json({ error: "Kode PIN Keamanan harus tepat 6 digit angka." });
      return;
    }
    const tokenHash = hashSessionToken(mfaToken);
    const revokedMfa = db.prepare("SELECT token_hash FROM revoked_tokens WHERE token_hash = ?").get(tokenHash);
    if (revokedMfa) {
      res.status(401).json({ error: "Sesi tantangan MFA sudah digunakan. Silakan login ulang." });
      return;
    }
    const challenge = db.prepare(
      `SELECT mc.token_hash, mc.expires_at, u.id, u.username, u.full_name, u.role, u.member_id, u.is_active
         FROM mfa_challenges mc
         JOIN users u ON u.id = mc.user_id
         WHERE mc.token_hash = ?`
    ).get(tokenHash);
    let resolvedUser = null;
    let challengeExpiresAt = "";
    if (challenge) {
      if (!challenge.is_active || new Date(challenge.expires_at).getTime() < Date.now()) {
        db.prepare("DELETE FROM mfa_challenges WHERE token_hash = ?").run(tokenHash);
        res.status(401).json({ error: "Sesi tantangan MFA tidak valid atau kedaluwarsa. Silakan ulangi login." });
        return;
      }
      resolvedUser = {
        id: challenge.id,
        username: challenge.username,
        fullName: challenge.full_name,
        role: challenge.role,
        memberId: challenge.member_id
      };
      challengeExpiresAt = challenge.expires_at;
    } else {
      const signedMfa = verifyAuthToken(mfaToken, "mfa");
      if (!signedMfa) {
        res.status(401).json({ error: "Sesi tantangan MFA tidak valid atau kedaluwarsa. Silakan ulangi login." });
        return;
      }
      const dbUser = db.prepare("SELECT id, username, full_name, role, member_id, is_active FROM users WHERE id = ?").get(signedMfa.uid);
      if (dbUser && !dbUser.is_active) {
        res.status(401).json({ error: "Akun pengelola tidak aktif." });
        return;
      }
      resolvedUser = dbUser ? {
        id: dbUser.id,
        username: dbUser.username,
        fullName: dbUser.full_name,
        role: dbUser.role,
        memberId: dbUser.member_id
      } : {
        id: signedMfa.uid,
        username: signedMfa.username,
        fullName: signedMfa.fullName,
        role: signedMfa.role,
        memberId: signedMfa.memberId
      };
      challengeExpiresAt = new Date(signedMfa.exp).toISOString();
    }
    if (resolvedUser.role === "member") {
      res.status(403).json({ error: "Portal Admin hanya tersedia untuk akun pengelola." });
      return;
    }
    if (!verifyAdminMfaCredentials(db, mfaPassword, mfaPin)) {
      logActivity(
        db,
        resolvedUser.fullName,
        resolvedUser.role,
        "MFA_FAILED",
        "auth",
        resolvedUser.id,
        "Percobaan verifikasi MFA Portal Admin gagal (Password/PIN tidak sesuai)."
      );
      res.status(401).json({ error: "Password MFA Portal Admin atau Kode PIN 6 digit tidak sesuai." });
      return;
    }
    db.prepare("DELETE FROM mfa_challenges WHERE token_hash = ?").run(tokenHash);
    db.prepare(
      "INSERT OR IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)"
    ).run(tokenHash, challengeExpiresAt || new Date(Date.now() + MFA_CHALLENGE_DURATION_MS).toISOString());
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now, resolvedUser.id);
    const token = createSessionForUser(resolvedUser);
    logActivity(
      db,
      resolvedUser.fullName,
      resolvedUser.role,
      "LOGIN_MFA",
      "auth",
      resolvedUser.id,
      "Verifikasi MFA & Login Portal Admin berhasil."
    );
    res.json({
      token,
      user: resolvedUser
    });
  });
  router.get("/verify/:token", (req, res) => {
    const db = getDb();
    const token = sanitizeText(req.params.token, 128);
    if (!token || !/^[a-f0-9]+$/i.test(token)) {
      res.status(404).json({ valid: false, error: "Token verifikasi tidak ditemukan atau format tidak valid." });
      return;
    }
    const row = db.prepare(
      `SELECT mc.*, m.member_code, m.full_name, m.photo_url, m.category,
                m.class_name, m.position, m.division, m.status AS member_status
         FROM member_cards mc
         JOIN members m ON m.id = mc.member_id
         WHERE mc.verification_token = ?`
    ).get(token);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const ua = sanitizeText(req.headers["user-agent"] || "", 180);
    if (!row) {
      db.prepare(
        "INSERT INTO verifications (id, card_id, token, result_status, user_agent, verified_at) VALUES (?, NULL, ?, ?, ?, ?)"
      ).run(generateId("vrf"), token, "NOT_FOUND", ua, now);
      res.status(404).json({ valid: false, error: "Kartu identitas tidak terdaftar dalam sistem TPQ Tahfidz Al Bayan." });
      return;
    }
    const settings = getSettings(db);
    const cardStatus = String(row.status);
    const memberStatus = String(row.member_status);
    const expiresAt = row.expires_at ? String(row.expires_at) : null;
    const statusCode = mapCardStatusToVerificationCode(cardStatus, memberStatus, expiresAt, now);
    db.prepare(
      "INSERT INTO verifications (id, card_id, token, result_status, user_agent, verified_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(generateId("vrf"), String(row.id), token, statusCode, ua, now);
    const snapshot = JSON.parse(String(row.snapshot_json));
    res.json({
      valid: statusCode === "ACTIVE",
      statusCode,
      cardStatus,
      memberStatus,
      memberCode: String(row.member_code),
      fullName: String(row.full_name),
      photoUrl: String(row.photo_url || snapshot.photoUrl || ""),
      category: String(row.category),
      classOrRole: row.category === "Santri" ? String(row.class_name || snapshot.classOrRole || "Santri") : String(row.position || snapshot.classOrRole || row.category),
      issuedAt: row.issued_at ? String(row.issued_at) : null,
      expiresAt,
      version: Number(row.version),
      institutionName: settings.name,
      institutionLogo: settings.logoUrl,
      institutionAddress: settings.address,
      institutionWhatsapp: settings.whatsapp,
      verifiedAt: now
    });
  });
  router.use(authMiddleware);
  router.get("/auth/me", (req, res) => {
    res.json({ user: req.user });
  });
  router.post("/auth/logout", (req, res) => {
    const db = getDb();
    if (req.sessionTokenHash) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(req.sessionTokenHash);
      db.prepare(
        "INSERT OR IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)"
      ).run(
        req.sessionTokenHash,
        req.sessionExpiresAt || new Date(Date.now() + SESSION_DURATION_MS).toISOString()
      );
    }
    res.json({ ok: true });
  });
  router.post("/auth/change-password", (req, res) => {
    const db = getDb();
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (newPassword.length < 8) {
      res.status(400).json({ error: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: "Kata sandi saat ini tidak sesuai." });
      return;
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), req.user.id);
    logActivity(db, req.user.fullName, req.user.role, "CHANGE_PASSWORD", "user", req.user.id, "Mengubah kata sandi akun.");
    res.json({ ok: true });
  });
  router.get("/dashboard", requireAction("view_dashboard"), (_req, res) => {
    const db = getDb();
    const members = getAllMembersWithLatestCard();
    const cards = getAllCardsWithMembers();
    const metrics = computeDashboardMetrics(members, cards);
    const recentMembers = members.slice(0, 6);
    const recentActivity = db.prepare("SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 12").all().map((r) => ({
      id: r.id,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      detail: r.detail,
      createdAt: r.created_at
    }));
    const pendingChangeRequests = db.prepare("SELECT COUNT(*) as cnt FROM change_requests WHERE status = 'Menunggu'").get().cnt;
    res.json({ metrics, recentMembers, recentActivity, pendingChangeRequests });
  });
  router.get("/members", requireAction("view_members"), (_req, res) => {
    res.json({ members: getAllMembersWithLatestCard() });
  });
  router.get("/members/:id", requireAction("view_members"), (req, res) => {
    const db = getDb();
    const row = db.prepare(
      `SELECT m.*, mc.id AS card_id, mc.status AS card_status, mc.verification_token AS card_token, mc.version AS card_version
         FROM members m
         LEFT JOIN member_cards mc ON mc.id = (
           SELECT id FROM member_cards WHERE member_id = m.id ORDER BY updated_at DESC LIMIT 1
         )
         WHERE m.id = ?`
    ).get(req.params.id);
    if (!row) {
      res.status(404).json({ error: "Data anggota tidak ditemukan." });
      return;
    }
    res.json({ member: mapMemberRow(row) });
  });
  router.post("/members", requireAction("create_member"), (req, res) => {
    try {
      const db = getDb();
      const settings = getSettings(db);
      const body = req.body || {};
      const payload = {
        fullName: sanitizeText(body.fullName, 140),
        photoUrl: validateImagePayload(body.photoUrl),
        category: sanitizeText(body.category || "Santri", 60),
        gender: body.gender === "Perempuan" ? "Perempuan" : "Laki-laki",
        birthPlace: sanitizeText(body.birthPlace, 80),
        birthDate: sanitizeText(body.birthDate, 20),
        address: sanitizeText(body.address, 300),
        whatsapp: normalizeWhatsapp(sanitizeText(body.whatsapp, 30)),
        email: sanitizeText(body.email, 120),
        className: sanitizeText(body.className, 100),
        entryYear: sanitizeText(body.entryYear || String((/* @__PURE__ */ new Date()).getFullYear()), 10),
        guardianName: sanitizeText(body.guardianName, 120),
        guardianWhatsapp: normalizeWhatsapp(sanitizeText(body.guardianWhatsapp, 30)),
        studentStatus: sanitizeText(body.studentStatus || "Aktif", 40),
        position: sanitizeText(body.position, 100),
        teachingField: sanitizeText(body.teachingField, 120),
        teacherStatus: sanitizeText(body.teacherStatus || "Tetap", 40),
        division: sanitizeText(body.division, 100),
        servicePeriod: sanitizeText(body.servicePeriod, 60),
        joinDate: sanitizeText(body.joinDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), 20),
        adminNotes: sanitizeText(body.adminNotes, 500),
        status: ["Aktif", "Nonaktif", "Lulus", "Mengundurkan diri"].includes(body.status) ? body.status : "Aktif"
      };
      const validation = validateMemberInput(payload);
      if (!validation.valid) {
        res.status(400).json({ error: Object.values(validation.errors)[0], errors: validation.errors });
        return;
      }
      const existingCodes = db.prepare("SELECT member_code FROM members").all().map(
        (r) => r.member_code
      );
      const yearNum = Number(payload.entryYear) || (/* @__PURE__ */ new Date()).getFullYear();
      const memberCode = generateMemberCode(settings.memberIdFormat, payload.category, yearNum, existingCodes);
      const id = generateId("mem");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `INSERT INTO members (
          id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
          address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
          student_status, position, teaching_field, teacher_status, division, service_period,
          join_date, admin_notes, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        memberCode,
        payload.fullName,
        payload.photoUrl,
        payload.category,
        payload.gender,
        payload.birthPlace,
        payload.birthDate,
        payload.address,
        payload.whatsapp,
        payload.email,
        payload.className,
        payload.entryYear,
        payload.guardianName,
        payload.guardianWhatsapp,
        payload.studentStatus,
        payload.position,
        payload.teachingField,
        payload.teacherStatus,
        payload.division,
        payload.servicePeriod,
        payload.joinDate,
        payload.adminNotes,
        payload.status,
        now,
        now
      );
      logActivity(
        db,
        req.user.fullName,
        req.user.role,
        "CREATE_MEMBER",
        "member",
        id,
        `Menambahkan anggota ${payload.fullName} (${memberCode} \xB7 ${payload.category}).`
      );
      scheduleAppsScriptAutoSync();
      const created = db.prepare("SELECT * FROM members WHERE id = ?").get(id);
      res.status(201).json({ member: mapMemberRow(created) });
    } catch (err) {
      res.status(400).json({ error: err?.message || "Gagal menyimpan data anggota." });
    }
  });
  router.put("/members/:id", requireAction("edit_member"), (req, res) => {
    try {
      const db = getDb();
      const existing = db.prepare("SELECT * FROM members WHERE id = ?").get(req.params.id);
      if (!existing) {
        res.status(404).json({ error: "Data anggota tidak ditemukan." });
        return;
      }
      const body = req.body || {};
      const payload = {
        fullName: sanitizeText(body.fullName ?? existing.full_name, 140),
        photoUrl: body.photoUrl !== void 0 ? validateImagePayload(body.photoUrl) : String(existing.photo_url || ""),
        category: sanitizeText(body.category ?? existing.category, 60),
        gender: (body.gender ?? existing.gender) === "Perempuan" ? "Perempuan" : "Laki-laki",
        birthPlace: sanitizeText(body.birthPlace ?? existing.birth_place, 80),
        birthDate: sanitizeText(body.birthDate ?? existing.birth_date, 20),
        address: sanitizeText(body.address ?? existing.address, 300),
        whatsapp: normalizeWhatsapp(sanitizeText(body.whatsapp ?? existing.whatsapp, 30)),
        email: sanitizeText(body.email ?? existing.email, 120),
        className: sanitizeText(body.className ?? existing.class_name, 100),
        entryYear: sanitizeText(body.entryYear ?? existing.entry_year, 10),
        guardianName: sanitizeText(body.guardianName ?? existing.guardian_name, 120),
        guardianWhatsapp: normalizeWhatsapp(sanitizeText(body.guardianWhatsapp ?? existing.guardian_whatsapp, 30)),
        studentStatus: sanitizeText(body.studentStatus ?? existing.student_status, 40),
        position: sanitizeText(body.position ?? existing.position, 100),
        teachingField: sanitizeText(body.teachingField ?? existing.teaching_field, 120),
        teacherStatus: sanitizeText(body.teacherStatus ?? existing.teacher_status, 40),
        division: sanitizeText(body.division ?? existing.division, 100),
        servicePeriod: sanitizeText(body.servicePeriod ?? existing.service_period, 60),
        joinDate: sanitizeText(body.joinDate ?? existing.join_date, 20),
        adminNotes: sanitizeText(body.adminNotes ?? existing.admin_notes, 500),
        status: ["Aktif", "Nonaktif", "Lulus", "Mengundurkan diri"].includes(body.status) ? body.status : existing.status
      };
      const validation = validateMemberInput(payload);
      if (!validation.valid) {
        res.status(400).json({ error: Object.values(validation.errors)[0], errors: validation.errors });
        return;
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `UPDATE members SET
          full_name = ?, photo_url = ?, category = ?, gender = ?, birth_place = ?, birth_date = ?,
          address = ?, whatsapp = ?, email = ?, class_name = ?, entry_year = ?, guardian_name = ?,
          guardian_whatsapp = ?, student_status = ?, position = ?, teaching_field = ?, teacher_status = ?,
          division = ?, service_period = ?, join_date = ?, admin_notes = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        payload.fullName,
        payload.photoUrl,
        payload.category,
        payload.gender,
        payload.birthPlace,
        payload.birthDate,
        payload.address,
        payload.whatsapp,
        payload.email,
        payload.className,
        payload.entryYear,
        payload.guardianName,
        payload.guardianWhatsapp,
        payload.studentStatus,
        payload.position,
        payload.teachingField,
        payload.teacherStatus,
        payload.division,
        payload.servicePeriod,
        payload.joinDate,
        payload.adminNotes,
        payload.status,
        now,
        req.params.id
      );
      logActivity(
        db,
        req.user.fullName,
        req.user.role,
        "UPDATE_MEMBER",
        "member",
        req.params.id,
        `Memperbarui data anggota ${payload.fullName} (${existing.member_code}).`
      );
      scheduleAppsScriptAutoSync();
      const updated = db.prepare("SELECT * FROM members WHERE id = ?").get(req.params.id);
      res.json({ member: mapMemberRow(updated) });
    } catch (err) {
      res.status(400).json({ error: err?.message || "Gagal memperbarui anggota." });
    }
  });
  router.delete("/members/:id", requireAction("delete_member"), (req, res) => {
    const db = getDb();
    const existing = db.prepare("SELECT full_name, member_code FROM members WHERE id = ?").get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "Data anggota tidak ditemukan." });
      return;
    }
    db.prepare("DELETE FROM members WHERE id = ?").run(req.params.id);
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "DELETE_MEMBER",
      "member",
      req.params.id,
      `Menghapus anggota ${existing.full_name} (${existing.member_code}).`
    );
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });
  router.post("/members/import", requireAction("create_member"), (req, res) => {
    const db = getDb();
    const settings = getSettings(db);
    const items = Array.isArray(req.body?.members) ? req.body.members : [];
    if (items.length === 0) {
      res.status(400).json({ error: "Tidak ada baris valid untuk diimpor." });
      return;
    }
    const existingCodes = db.prepare("SELECT member_code FROM members").all().map(
      (r) => r.member_code
    );
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const inserted = [];
    const insStmt = db.prepare(`
      INSERT INTO members (
        id, member_code, full_name, photo_url, category, gender, birth_place, birth_date,
        address, whatsapp, email, class_name, entry_year, guardian_name, guardian_whatsapp,
        student_status, position, teaching_field, teacher_status, division, service_period,
        join_date, admin_notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Hasil import Excel/CSV', 'Aktif', ?, ?)
    `);
    const tx = db.transaction(() => {
      for (const raw of items.slice(0, 500)) {
        const fullName = sanitizeText(raw.fullName, 140);
        const category = sanitizeText(raw.category || "Santri", 60);
        if (!fullName || fullName.length < 2) continue;
        const yearNum = Number(raw.entryYear) || (/* @__PURE__ */ new Date()).getFullYear();
        let code = sanitizeText(raw.memberCode, 50);
        if (!code || existingCodes.some((c) => c.toLowerCase() === code.toLowerCase())) {
          code = generateMemberCode(settings.memberIdFormat, category, yearNum, existingCodes);
        }
        existingCodes.push(code);
        const id = generateId("mem");
        insStmt.run(
          id,
          code,
          fullName,
          category,
          raw.gender === "Perempuan" ? "Perempuan" : "Laki-laki",
          sanitizeText(raw.birthPlace, 80),
          sanitizeText(raw.birthDate, 20),
          sanitizeText(raw.address, 300),
          normalizeWhatsapp(sanitizeText(raw.whatsapp, 30)),
          sanitizeText(raw.email, 120),
          sanitizeText(raw.className, 100),
          sanitizeText(raw.entryYear || String(yearNum), 10),
          sanitizeText(raw.guardianName, 120),
          normalizeWhatsapp(sanitizeText(raw.guardianWhatsapp, 30)),
          category === "Santri" ? "Aktif" : "",
          sanitizeText(raw.position, 100),
          sanitizeText(raw.teachingField, 120),
          category === "Pengajar" ? "Tetap" : "",
          sanitizeText(raw.division, 100),
          sanitizeText(raw.servicePeriod, 60),
          sanitizeText(raw.joinDate || now.slice(0, 10), 20),
          now,
          now
        );
        const created = db.prepare("SELECT * FROM members WHERE id = ?").get(id);
        inserted.push(mapMemberRow(created));
      }
    });
    tx();
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "IMPORT_MEMBERS",
      "member",
      "batch",
      `Mengimpor ${inserted.length} data anggota baru.`
    );
    scheduleAppsScriptAutoSync();
    res.status(201).json({ importedCount: inserted.length, members: inserted });
  });
  router.get("/templates", requireAction("manage_cards"), (_req, res) => {
    const db = getDb();
    res.json({ templates: listTemplatesFromDb(db) });
  });
  router.post("/templates", requireAction("design_cards"), (req, res) => {
    try {
      const db = getDb();
      const body = req.body || {};
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const id = generateId("tpl");
      if (body.frontBackground?.imageUrl) validateImagePayload(body.frontBackground.imageUrl);
      if (body.backBackground?.imageUrl) validateImagePayload(body.backBackground.imageUrl);
      const tpl = {
        id,
        name: sanitizeText(body.name || "Template Baru", 80),
        description: sanitizeText(body.description || "", 240),
        categoryTarget: sanitizeText(body.categoryTarget || "Semua", 50),
        orientation: ["landscape", "portrait", "custom"].includes(body.orientation) ? body.orientation : "landscape",
        widthMm: Number(body.widthMm) || 85.6,
        heightMm: Number(body.heightMm) || 53.98,
        frontBackground: body.frontBackground,
        backBackground: body.backBackground,
        elements: Array.isArray(body.elements) ? body.elements : [],
        isDefault: Boolean(body.isDefault),
        createdAt: now,
        updatedAt: now
      };
      saveTemplateToDb(db, tpl);
      logActivity(
        db,
        req.user.fullName,
        req.user.role,
        "CREATE_TEMPLATE",
        "template",
        id,
        `Membuat template desain kartu "${tpl.name}".`
      );
      scheduleAppsScriptAutoSync();
      res.status(201).json({ template: tpl });
    } catch (err) {
      res.status(400).json({ error: err?.message || "Gagal menyimpan template." });
    }
  });
  router.put("/templates/:id", requireAction("design_cards"), (req, res) => {
    try {
      const db = getDb();
      const existing = db.prepare("SELECT created_at FROM card_templates WHERE id = ?").get(req.params.id);
      if (!existing) {
        res.status(404).json({ error: "Template tidak ditemukan." });
        return;
      }
      const body = req.body || {};
      if (body.frontBackground?.imageUrl) validateImagePayload(body.frontBackground.imageUrl);
      if (body.backBackground?.imageUrl) validateImagePayload(body.backBackground.imageUrl);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const tpl = {
        id: req.params.id,
        name: sanitizeText(body.name || "Template", 80),
        description: sanitizeText(body.description || "", 240),
        categoryTarget: sanitizeText(body.categoryTarget || "Semua", 50),
        orientation: ["landscape", "portrait", "custom"].includes(body.orientation) ? body.orientation : "landscape",
        widthMm: Number(body.widthMm) || 85.6,
        heightMm: Number(body.heightMm) || 53.98,
        frontBackground: body.frontBackground,
        backBackground: body.backBackground,
        elements: Array.isArray(body.elements) ? body.elements : [],
        isDefault: Boolean(body.isDefault),
        createdAt: existing.created_at,
        updatedAt: now
      };
      saveTemplateToDb(db, tpl);
      logActivity(
        db,
        req.user.fullName,
        req.user.role,
        "UPDATE_TEMPLATE",
        "template",
        tpl.id,
        `Menyimpan pembaruan desain template "${tpl.name}".`
      );
      scheduleAppsScriptAutoSync();
      res.json({ template: tpl });
    } catch (err) {
      res.status(400).json({ error: err?.message || "Gagal memperbarui template." });
    }
  });
  router.post("/templates/:id/duplicate", requireAction("design_cards"), (req, res) => {
    const db = getDb();
    const all = listTemplatesFromDb(db);
    const source = all.find((t) => t.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: "Template sumber tidak ditemukan." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const copy = {
      ...source,
      id: generateId("tpl"),
      name: `${source.name} (Salinan)`,
      isDefault: false,
      createdAt: now,
      updatedAt: now
    };
    saveTemplateToDb(db, copy);
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "DUPLICATE_TEMPLATE",
      "template",
      copy.id,
      `Menggandakan template "${source.name}" menjadi "${copy.name}".`
    );
    scheduleAppsScriptAutoSync();
    res.status(201).json({ template: copy });
  });
  router.delete("/templates/:id", requireAction("manage_templates"), (req, res) => {
    const db = getDb();
    const inUse = db.prepare("SELECT COUNT(*) as cnt FROM member_cards WHERE template_id = ?").get(req.params.id).cnt;
    if (inUse > 0) {
      res.status(400).json({ error: `Template masih digunakan oleh ${inUse} kartu anggota dan tidak dapat dihapus.` });
      return;
    }
    const tplCount = db.prepare("SELECT COUNT(*) as cnt FROM card_templates").get().cnt;
    if (tplCount <= 1) {
      res.status(400).json({ error: "Minimal satu template desain harus tersedia." });
      return;
    }
    db.prepare("DELETE FROM card_templates WHERE id = ?").run(req.params.id);
    logActivity(db, req.user.fullName, req.user.role, "DELETE_TEMPLATE", "template", req.params.id, "Menghapus template kartu.");
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });
  router.get("/cards", requireAction("manage_cards"), (_req, res) => {
    res.json({ cards: getAllCardsWithMembers() });
  });
  router.post("/cards/generate", requireAction("manage_cards"), (req, res) => {
    const db = getDb();
    const memberId = sanitizeText(req.body?.memberId, 80);
    const templateId = sanitizeText(req.body?.templateId, 80);
    const requestedStatus = sanitizeText(req.body?.status || "Aktif", 40);
    const finalStatus = requestedStatus === "Aktif" && !canPerformAction(req.user.role, "issue_cards") ? "Menunggu Verifikasi" : ["Draft", "Menunggu Verifikasi", "Aktif"].includes(requestedStatus) ? requestedStatus : "Draft";
    const memberRow = db.prepare("SELECT * FROM members WHERE id = ?").get(memberId);
    if (!memberRow) {
      res.status(404).json({ error: "Anggota tidak ditemukan." });
      return;
    }
    const tplRow = db.prepare("SELECT id FROM card_templates WHERE id = ?").get(templateId);
    if (!tplRow) {
      res.status(404).json({ error: "Template desain tidak ditemukan." });
      return;
    }
    const settings = getSettings(db);
    const member = mapMemberRow(memberRow);
    const snapshot = buildCardSnapshot(member, settings);
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const expDate = new Date(now);
    expDate.setFullYear(expDate.getFullYear() + (settings.cardValidityYears || 3));
    const expiresAt = expDate.toISOString();
    const issuedAt = finalStatus === "Aktif" ? nowIso : null;
    const existingCard = db.prepare("SELECT * FROM member_cards WHERE member_id = ?").get(memberId);
    let cardId;
    let version;
    let token;
    const tx = db.transaction(() => {
      if (existingCard) {
        cardId = existingCard.id;
        version = existingCard.version + 1;
        token = existingCard.verification_token;
        db.prepare(
          `UPDATE member_cards
           SET template_id = ?, status = ?, version = ?, issued_at = COALESCE(?, issued_at),
               expires_at = ?, snapshot_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(templateId, finalStatus, version, issuedAt, expiresAt, JSON.stringify(snapshot), nowIso, cardId);
      } else {
        cardId = generateId("crd");
        version = 1;
        token = generateVerificationToken();
        db.prepare(
          `INSERT INTO member_cards (
            id, member_id, template_id, verification_token, status, version,
            issued_at, expires_at, snapshot_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          cardId,
          memberId,
          templateId,
          token,
          finalStatus,
          version,
          issuedAt,
          expiresAt,
          JSON.stringify(snapshot),
          nowIso,
          nowIso
        );
      }
      db.prepare(
        `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId("ver"),
        cardId,
        version,
        templateId,
        finalStatus,
        JSON.stringify(snapshot),
        existingCard ? "Penerbitan ulang / pembaruan template kartu" : "Penerbitan kartu identitas perdana",
        req.user.fullName,
        nowIso
      );
    });
    tx();
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "GENERATE_CARD",
      "card",
      cardId,
      `Menerbitkan kartu versi ${version} untuk ${member.fullName} (${finalStatus}).`
    );
    scheduleAppsScriptAutoSync();
    const card = getAllCardsWithMembers().find((c) => c.id === cardId);
    res.status(201).json({ card });
  });
  router.post("/cards/bulk-generate", requireAction("issue_cards"), (req, res) => {
    const db = getDb();
    const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const templateId = sanitizeText(req.body?.templateId, 80);
    const status = req.body?.status === "Aktif" ? "Aktif" : "Menunggu Verifikasi";
    if (memberIds.length === 0 || !templateId) {
      res.status(400).json({ error: "Pilih minimal satu anggota dan template desain." });
      return;
    }
    const settings = getSettings(db);
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const expDate = new Date(now);
    expDate.setFullYear(expDate.getFullYear() + (settings.cardValidityYears || 3));
    const expiresAt = expDate.toISOString();
    let count = 0;
    const tx = db.transaction(() => {
      for (const mid of memberIds) {
        const mRow = db.prepare("SELECT * FROM members WHERE id = ?").get(mid);
        if (!mRow) continue;
        const member = mapMemberRow(mRow);
        const snapshot = buildCardSnapshot(member, settings);
        const existing = db.prepare("SELECT id, version FROM member_cards WHERE member_id = ?").get(mid);
        if (existing) {
          const nextVer = existing.version + 1;
          db.prepare(
            `UPDATE member_cards SET template_id = ?, status = ?, version = ?, issued_at = COALESCE(issued_at, ?),
             expires_at = ?, snapshot_json = ?, updated_at = ? WHERE id = ?`
          ).run(templateId, status, nextVer, status === "Aktif" ? nowIso : null, expiresAt, JSON.stringify(snapshot), nowIso, existing.id);
          db.prepare(
            `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(generateId("ver"), existing.id, nextVer, templateId, status, JSON.stringify(snapshot), "Generate kartu massal", req.user.fullName, nowIso);
        } else {
          const cardId = generateId("crd");
          const token = generateVerificationToken();
          db.prepare(
            `INSERT INTO member_cards (id, member_id, template_id, verification_token, status, version, issued_at, expires_at, snapshot_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
          ).run(cardId, mid, templateId, token, status, status === "Aktif" ? nowIso : null, expiresAt, JSON.stringify(snapshot), nowIso, nowIso);
          db.prepare(
            `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
             VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`
          ).run(generateId("ver"), cardId, templateId, status, JSON.stringify(snapshot), "Generate kartu massal", req.user.fullName, nowIso);
        }
        count += 1;
      }
    });
    tx();
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "BULK_GENERATE_CARDS",
      "card",
      "batch",
      `Menerbitkan ${count} kartu identitas secara massal.`
    );
    scheduleAppsScriptAutoSync();
    res.status(201).json({ generatedCount: count });
  });
  router.post("/cards/:id/sync", requireAction("issue_cards"), (req, res) => {
    const db = getDb();
    const cardRow = db.prepare("SELECT * FROM member_cards WHERE id = ?").get(req.params.id);
    if (!cardRow) {
      res.status(404).json({ error: "Kartu tidak ditemukan." });
      return;
    }
    const memberRow = db.prepare("SELECT * FROM members WHERE id = ?").get(cardRow.member_id);
    if (!memberRow) {
      res.status(404).json({ error: "Data anggota terkait tidak ditemukan." });
      return;
    }
    const settings = getSettings(db);
    const member = mapMemberRow(memberRow);
    const snapshot = buildCardSnapshot(member, settings);
    const nextVersion = cardRow.version + 1;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const tx = db.transaction(() => {
      db.prepare("UPDATE member_cards SET version = ?, snapshot_json = ?, updated_at = ? WHERE id = ?").run(
        nextVersion,
        JSON.stringify(snapshot),
        now,
        cardRow.id
      );
      db.prepare(
        `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId("ver"),
        cardRow.id,
        nextVersion,
        cardRow.template_id,
        cardRow.status,
        JSON.stringify(snapshot),
        "Sinkronisasi data terbaru anggota & lembaga",
        req.user.fullName,
        now
      );
    });
    tx();
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "SYNC_CARD",
      "card",
      cardRow.id,
      `Sinkronisasi kartu ${member.fullName} ke versi ${nextVersion}.`
    );
    scheduleAppsScriptAutoSync();
    const card = getAllCardsWithMembers().find((c) => c.id === cardRow.id);
    res.json({ card });
  });
  router.patch("/cards/:id/status", requireAction("revoke_cards"), (req, res) => {
    const db = getDb();
    const status = sanitizeText(req.body?.status, 40);
    const allowed = ["Draft", "Menunggu Verifikasi", "Aktif", "Nonaktif", "Kadaluarsa", "Dicabut"];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: "Status kartu tidak valid." });
      return;
    }
    const cardRow = db.prepare("SELECT * FROM member_cards WHERE id = ?").get(req.params.id);
    if (!cardRow) {
      res.status(404).json({ error: "Kartu tidak ditemukan." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const issuedAt = status === "Aktif" && !cardRow.issued_at ? now : cardRow.issued_at;
    const note = sanitizeText(req.body?.note || `Perubahan status kartu menjadi ${status}`, 200);
    const tx = db.transaction(() => {
      db.prepare("UPDATE member_cards SET status = ?, issued_at = ?, updated_at = ? WHERE id = ?").run(
        status,
        issuedAt,
        now,
        cardRow.id
      );
      db.prepare(
        `INSERT INTO card_versions (id, card_id, version, template_id, status, snapshot_json, change_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId("ver"),
        cardRow.id,
        cardRow.version,
        cardRow.template_id,
        status,
        cardRow.snapshot_json,
        note,
        req.user.fullName,
        now
      );
    });
    tx();
    logActivity(db, req.user.fullName, req.user.role, "UPDATE_CARD_STATUS", "card", cardRow.id, note);
    scheduleAppsScriptAutoSync();
    const card = getAllCardsWithMembers().find((c) => c.id === cardRow.id);
    res.json({ card });
  });
  router.get("/cards/:id/versions", requireAction("manage_cards"), (req, res) => {
    const db = getDb();
    const rows = db.prepare("SELECT * FROM card_versions WHERE card_id = ? ORDER BY created_at DESC").all(req.params.id);
    res.json({
      versions: rows.map((r) => ({
        id: r.id,
        cardId: r.card_id,
        version: r.version,
        templateId: r.template_id,
        status: r.status,
        snapshot: JSON.parse(String(r.snapshot_json)),
        changeNote: r.change_note,
        createdBy: r.created_by,
        createdAt: r.created_at
      }))
    });
  });
  router.get("/verifications", requireAction("manage_cards"), (_req, res) => {
    const db = getDb();
    const rows = db.prepare(
      `SELECT v.*, mc.member_id, m.full_name, m.member_code, m.category
         FROM verifications v
         LEFT JOIN member_cards mc ON mc.id = v.card_id
         LEFT JOIN members m ON m.id = mc.member_id
         ORDER BY v.verified_at DESC
         LIMIT 100`
    ).all();
    res.json({ logs: rows });
  });
  router.get("/announcements", requireAction("view_dashboard"), (_req, res) => {
    const db = getDb();
    const rows = db.prepare("SELECT * FROM announcements ORDER BY is_pinned DESC, created_at DESC").all();
    res.json({
      announcements: rows.map((r) => ({
        id: r.id,
        title: r.title,
        content: r.content,
        targetCategory: r.target_category,
        isPinned: Boolean(r.is_pinned),
        createdBy: r.created_by,
        createdAt: r.created_at
      }))
    });
  });
  router.post("/announcements", requireAction("manage_announcements"), (req, res) => {
    const db = getDb();
    const title = sanitizeText(req.body?.title, 140);
    const content = sanitizeText(req.body?.content, 1500);
    const targetCategory = sanitizeText(req.body?.targetCategory || "Semua", 50);
    const isPinned = Boolean(req.body?.isPinned);
    if (!title || !content) {
      res.status(400).json({ error: "Judul dan isi pengumuman wajib diisi." });
      return;
    }
    const id = generateId("ann");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      "INSERT INTO announcements (id, title, content, target_category, is_pinned, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(id, title, content, targetCategory, isPinned ? 1 : 0, req.user.fullName, now);
    logActivity(db, req.user.fullName, req.user.role, "CREATE_ANNOUNCEMENT", "announcement", id, `Menerbitkan pengumuman "${title}".`);
    scheduleAppsScriptAutoSync();
    res.status(201).json({
      announcement: { id, title, content, targetCategory, isPinned, createdBy: req.user.fullName, createdAt: now }
    });
  });
  router.delete("/announcements/:id", requireAction("manage_announcements"), (req, res) => {
    const db = getDb();
    db.prepare("DELETE FROM announcements WHERE id = ?").run(req.params.id);
    logActivity(db, req.user.fullName, req.user.role, "DELETE_ANNOUNCEMENT", "announcement", req.params.id, "Menghapus pengumuman.");
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });
  router.get("/settings", requireAction("view_dashboard"), (_req, res) => {
    const db = getDb();
    res.json({ settings: getSettings(db) });
  });
  router.put("/settings", requireAction("manage_settings"), (req, res) => {
    try {
      const db = getDb();
      const current = getSettings(db);
      const body = req.body || {};
      const nextSettings = {
        name: sanitizeText(body.name ?? current.name, 120) || current.name,
        tagline: sanitizeText(body.tagline ?? current.tagline, 180),
        logoUrl: body.logoUrl !== void 0 ? validateImagePayload(body.logoUrl) : current.logoUrl,
        address: sanitizeText(body.address ?? current.address, 300),
        whatsapp: sanitizeText(body.whatsapp ?? current.whatsapp, 40),
        email: sanitizeText(body.email ?? current.email, 120),
        website: sanitizeText(body.website ?? current.website, 120),
        leaderName: sanitizeText(body.leaderName ?? current.leaderName, 120),
        leaderTitle: sanitizeText(body.leaderTitle ?? current.leaderTitle, 120),
        signatureUrl: body.signatureUrl !== void 0 ? validateImagePayload(body.signatureUrl) : current.signatureUrl,
        stampUrl: body.stampUrl !== void 0 ? validateImagePayload(body.stampUrl) : current.stampUrl,
        cardValidityYears: Math.max(1, Math.min(10, Number(body.cardValidityYears) || current.cardValidityYears)),
        memberIdFormat: sanitizeText(body.memberIdFormat ?? current.memberIdFormat, 60) || "ALB-{CAT}-{YEAR}-{SEQ}",
        categories: Array.isArray(body.categories) && body.categories.length > 0 ? body.categories.map((c) => sanitizeText(c, 40)).filter(Boolean) : current.categories,
        usageInfo: sanitizeText(body.usageInfo ?? current.usageInfo, 800),
        returnInfo: sanitizeText(body.returnInfo ?? current.returnInfo, 400)
      };
      saveSettings(db, nextSettings);
      logActivity(db, req.user.fullName, req.user.role, "UPDATE_SETTINGS", "settings", "institution", "Memperbarui pengaturan identitas lembaga.");
      scheduleAppsScriptAutoSync();
      res.json({ settings: nextSettings });
    } catch (err) {
      res.status(400).json({ error: err?.message || "Gagal memperbarui pengaturan lembaga." });
    }
  });
  router.get("/settings/mfa", requireAction("manage_settings"), (_req, res) => {
    const db = getDb();
    res.json({ mfa: getMfaSecuritySummary(db) });
  });
  router.put("/settings/mfa", requireAction("manage_settings"), (req, res) => {
    const db = getDb();
    const mfaEnabled = req.body?.mfaEnabled !== false;
    const newMfaPassword = typeof req.body?.newMfaPassword === "string" ? req.body.newMfaPassword.trim() : "";
    const newMfaPin = typeof req.body?.newMfaPin === "string" ? req.body.newMfaPin.trim() : "";
    if (newMfaPassword && newMfaPassword.length < 6) {
      res.status(400).json({ error: "Password MFA Portal Admin minimal 6 karakter." });
      return;
    }
    if (newMfaPin && !validateSixDigitPin(newMfaPin)) {
      res.status(400).json({ error: "Kode PIN Keamanan harus tepat 6 digit angka." });
      return;
    }
    const summary = saveMfaSecurityConfig(db, {
      mfaEnabled,
      newMfaPassword: newMfaPassword || void 0,
      newMfaPin: newMfaPin || void 0
    });
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "UPDATE_MFA_SETTINGS",
      "security",
      "mfa",
      `Memperbarui keamanan MFA Portal Admin (Aktif: ${mfaEnabled}).`
    );
    res.json({ mfa: summary });
  });
  router.get("/integrations/apps-script", requireAction("manage_settings"), (_req, res) => {
    const db = getDb();
    res.json({ config: getAppsScriptPublicConfig(db) });
  });
  router.put("/integrations/apps-script", requireAction("manage_settings"), (req, res) => {
    const db = getDb();
    const webAppUrlRaw = typeof req.body?.webAppUrl === "string" ? req.body.webAppUrl.trim() : "";
    const check = validateAppsScriptUrl(webAppUrlRaw);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }
    const autoSync = Boolean(req.body?.autoSync);
    const config2 = saveAppsScriptServerConfig(db, {
      webAppUrl: check.normalizedUrl || "",
      secret: "",
      autoSync
    });
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "UPDATE_APPS_SCRIPT",
      "integration",
      "apps_script",
      `Memperbarui konfigurasi Google Apps Script (Auto-Sync: ${autoSync ? "Aktif" : "Nonaktif"}).`
    );
    res.json({ config: config2 });
  });
  router.post("/integrations/apps-script/test", requireAction("manage_settings"), async (req, res) => {
    try {
      const db = getDb();
      const current = getAppsScriptServerConfig(db);
      const overrideUrl = typeof req.body?.webAppUrl === "string" ? req.body.webAppUrl.trim() : current.webAppUrl;
      const check = validateAppsScriptUrl(overrideUrl);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.error || "Masukkan URL Web App Apps Script terlebih dahulu." });
        return;
      }
      const result = await invokeAppsScript(check.normalizedUrl, "", "ping");
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Terhubung \xB7 ${sanitizeText(result.spreadsheetName || "Google Sheets", 80)}`
      });
      res.json({ ok: true, result, config: config2 });
    } catch (err) {
      const db = getDb();
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal uji koneksi: ${sanitizeText(err?.message || "Tidak terjangkau", 120)}`
      });
      res.status(400).json({ error: err?.message || "Gagal menghubungi Google Apps Script.", config: config2 });
    }
  });
  router.post("/integrations/apps-script/sync", requireAction("manage_settings"), async (req, res) => {
    try {
      const db = getDb();
      const cfg = getAppsScriptServerConfig(db);
      const check = validateAppsScriptUrl(cfg.webAppUrl);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.error || "Simpan URL Web App Apps Script terlebih dahulu." });
        return;
      }
      const payload = buildAppsScriptSyncPayload(db);
      const result = await invokeAppsScript(check.normalizedUrl, cfg.secret, "sync_all", payload);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncAt: now,
        lastSyncStatus: `Sinkronisasi Push berhasil (${payload.members.length} anggota, ${payload.cards.length} kartu)`
      });
      logActivity(
        db,
        req.user.fullName,
        req.user.role,
        "APPS_SCRIPT_PUSH",
        "integration",
        "apps_script",
        `Mengirim ${payload.members.length} anggota & ${payload.cards.length} kartu ke Google Sheets.`
      );
      res.json({ ok: true, result, config: config2 });
    } catch (err) {
      const db = getDb();
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal Push: ${sanitizeText(err?.message || "Error", 120)}`
      });
      res.status(400).json({ error: err?.message || "Gagal mengirim data ke Google Sheets.", config: config2 });
    }
  });
  router.post("/integrations/apps-script/pull", requireAction("manage_settings"), async (req, res) => {
    try {
      const db = getDb();
      const cfg = getAppsScriptServerConfig(db);
      const check = validateAppsScriptUrl(cfg.webAppUrl);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.error || "Simpan URL Web App Apps Script terlebih dahulu." });
        return;
      }
      const result = await invokeAppsScript(check.normalizedUrl, cfg.secret, "pull_all");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const importedCount = pullAppsScriptDataIntoDb(db, result);
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncAt: now,
        lastSyncStatus: `Sinkronisasi Pull berhasil (${importedCount} baris anggota diperbarui)`
      });
      logActivity(
        db,
        req.user.fullName,
        req.user.role,
        "APPS_SCRIPT_PULL",
        "integration",
        "apps_script",
        `Mengambil ${importedCount} data anggota dari Google Sheets.`
      );
      res.json({ ok: true, importedCount, config: config2 });
    } catch (err) {
      const db = getDb();
      const config2 = saveAppsScriptServerConfig(db, {
        lastSyncStatus: `Gagal Pull: ${sanitizeText(err?.message || "Error", 120)}`
      });
      res.status(400).json({ error: err?.message || "Gagal mengambil data dari Google Sheets.", config: config2 });
    }
  });
  router.post("/settings/migrate", requireAction("manage_settings"), (req, res) => {
    const db = getDb();
    const report = runSafeMigration(db);
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "SAFE_MIGRATION",
      "database",
      "albayan.db",
      `Safe Migration selesai memeriksa ${report.checkedTables.length} tabel tanpa menghapus data.`
    );
    res.json({ report });
  });
  router.get("/users", requireAction("manage_accounts"), (_req, res) => {
    const db = getDb();
    const rows = db.prepare(
      `SELECT u.id, u.username, u.full_name, u.role, u.member_id, u.is_active, u.last_login_at, u.created_at,
                m.member_code
         FROM users u
         LEFT JOIN members m ON m.id = u.member_id
         ORDER BY u.created_at DESC`
    ).all();
    res.json({
      users: rows.map((r) => ({
        id: r.id,
        username: r.username,
        fullName: r.full_name,
        role: r.role,
        memberId: r.member_id,
        memberCode: r.member_code || null,
        isActive: Boolean(r.is_active),
        lastLoginAt: r.last_login_at,
        createdAt: r.created_at
      }))
    });
  });
  router.post("/users", requireAction("manage_accounts"), (req, res) => {
    const db = getDb();
    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 120);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const role = sanitizeText(req.body?.role, 30);
    const memberId = req.body?.memberId ? sanitizeText(req.body.memberId, 80) : null;
    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      res.status(400).json({ error: "Username tidak valid (minimal 3 karakter alfanumerik/titik/garis bawah)." });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "Kata sandi minimal 8 karakter." });
      return;
    }
    if (!["super_admin", "admin", "operator", "member"].includes(role)) {
      res.status(400).json({ error: "Role tidak valid." });
      return;
    }
    if (role === "member" && !memberId) {
      res.status(400).json({ error: "Akun dengan role Member wajib dihubungkan ke data anggota." });
      return;
    }
    const exists = db.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)").get(username);
    if (exists) {
      res.status(409).json({ error: "Username sudah digunakan." });
      return;
    }
    const id = generateId("usr");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name, role, member_id, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, username, hashPassword(password), fullName || username, role, memberId, now);
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "CREATE_USER",
      "user",
      id,
      `Membuat akun ${username} (${role}).`
    );
    res.status(201).json({
      user: { id, username, fullName: fullName || username, role, memberId, isActive: true, lastLoginAt: null, createdAt: now }
    });
  });
  router.patch("/users/:id", requireAction("manage_accounts"), (req, res) => {
    const db = getDb();
    const target = db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id);
    if (!target) {
      res.status(404).json({ error: "Akun tidak ditemukan." });
      return;
    }
    if (target.id === req.user.id && req.body?.isActive === false) {
      res.status(400).json({ error: "Tidak dapat menonaktifkan akun Anda sendiri." });
      return;
    }
    const isActive = req.body?.isActive !== void 0 ? req.body.isActive ? 1 : 0 : target.is_active;
    const role = ["super_admin", "admin", "operator", "member"].includes(req.body?.role) ? req.body.role : target.role;
    db.prepare("UPDATE users SET is_active = ?, role = ? WHERE id = ?").run(isActive, role, target.id);
    if (!isActive) {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(target.id);
    }
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "UPDATE_USER",
      "user",
      target.id,
      `Memperbarui akun ${target.username} (role: ${role}, aktif: ${Boolean(isActive)}).`
    );
    res.json({ ok: true });
  });
  router.post("/users/:id/reset-password", requireAction("manage_accounts"), (req, res) => {
    const db = getDb();
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (newPassword.length < 8) {
      res.status(400).json({ error: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    const target = db.prepare("SELECT username FROM users WHERE id = ?").get(req.params.id);
    if (!target) {
      res.status(404).json({ error: "Akun tidak ditemukan." });
      return;
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), req.params.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(req.params.id);
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "RESET_PASSWORD",
      "user",
      req.params.id,
      `Mereset kata sandi akun ${target.username}.`
    );
    res.json({ ok: true });
  });
  router.delete("/users/:id", requireAction("manage_accounts"), (req, res) => {
    const db = getDb();
    if (req.params.id === req.user.id) {
      res.status(400).json({ error: "Tidak dapat menghapus akun yang sedang aktif digunakan." });
      return;
    }
    db.prepare("DELETE FROM users WHERE id = ?").run(req.params.id);
    logActivity(db, req.user.fullName, req.user.role, "DELETE_USER", "user", req.params.id, "Menghapus akun pengguna.");
    res.json({ ok: true });
  });
  router.get("/change-requests", requireAction("edit_member"), (_req, res) => {
    const db = getDb();
    const rows = db.prepare(
      `SELECT cr.*, m.full_name AS member_name, m.member_code
         FROM change_requests cr
         JOIN members m ON m.id = cr.member_id
         ORDER BY cr.created_at DESC`
    ).all();
    res.json({
      requests: rows.map((r) => ({
        id: r.id,
        memberId: r.member_id,
        memberName: r.member_name,
        memberCode: r.member_code,
        requestedFields: JSON.parse(r.requested_fields_json),
        reason: r.reason,
        status: r.status,
        adminNote: r.admin_note,
        createdAt: r.created_at,
        reviewedAt: r.reviewed_at
      }))
    });
  });
  router.patch("/change-requests/:id", requireAction("edit_member"), (req, res) => {
    const db = getDb();
    const status = req.body?.status === "Disetujui" ? "Disetujui" : "Ditolak";
    const adminNote = sanitizeText(req.body?.adminNote, 240);
    const cr = db.prepare("SELECT * FROM change_requests WHERE id = ?").get(req.params.id);
    if (!cr) {
      res.status(404).json({ error: "Permintaan perubahan tidak ditemukan." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const tx = db.transaction(() => {
      db.prepare("UPDATE change_requests SET status = ?, admin_note = ?, reviewed_at = ? WHERE id = ?").run(
        status,
        adminNote,
        now,
        cr.id
      );
      if (status === "Disetujui") {
        const fields = JSON.parse(cr.requested_fields_json);
        if (fields.whatsapp) {
          db.prepare("UPDATE members SET whatsapp = ?, updated_at = ? WHERE id = ?").run(
            normalizeWhatsapp(sanitizeText(fields.whatsapp, 30)),
            now,
            cr.member_id
          );
        }
        if (fields.address) {
          db.prepare("UPDATE members SET address = ?, updated_at = ? WHERE id = ?").run(
            sanitizeText(fields.address, 300),
            now,
            cr.member_id
          );
        }
        if (fields.email) {
          db.prepare("UPDATE members SET email = ?, updated_at = ? WHERE id = ?").run(
            sanitizeText(fields.email, 120),
            now,
            cr.member_id
          );
        }
      }
    });
    tx();
    logActivity(
      db,
      req.user.fullName,
      req.user.role,
      "REVIEW_CHANGE_REQUEST",
      "change_request",
      cr.id,
      `${status} pengajuan perubahan data anggota.`
    );
    scheduleAppsScriptAutoSync();
    res.json({ ok: true });
  });
  router.get("/member-portal/overview", requireAction("member_portal"), (req, res) => {
    const db = getDb();
    const memberId = req.user.memberId;
    if (!memberId) {
      res.status(404).json({ error: "Akun ini belum terhubung ke profil anggota." });
      return;
    }
    const memberRow = db.prepare("SELECT * FROM members WHERE id = ?").get(memberId);
    if (!memberRow) {
      res.status(404).json({ error: "Profil anggota tidak ditemukan." });
      return;
    }
    const member = mapMemberRow(memberRow);
    const settings = getSettings(db);
    const cardRow = db.prepare("SELECT * FROM member_cards WHERE member_id = ? ORDER BY updated_at DESC LIMIT 1").get(memberId);
    let card = null;
    let template = null;
    if (cardRow) {
      card = {
        id: String(cardRow.id),
        memberId: String(cardRow.member_id),
        templateId: String(cardRow.template_id),
        verificationToken: String(cardRow.verification_token),
        status: String(cardRow.status),
        version: Number(cardRow.version),
        issuedAt: cardRow.issued_at ? String(cardRow.issued_at) : null,
        expiresAt: cardRow.expires_at ? String(cardRow.expires_at) : null,
        snapshot: JSON.parse(String(cardRow.snapshot_json)),
        createdAt: String(cardRow.created_at),
        updatedAt: String(cardRow.updated_at)
      };
      const allTpls = listTemplatesFromDb(db);
      template = allTpls.find((t) => t.id === card.templateId) || allTpls[0] || null;
    }
    const announcements = db.prepare(
      `SELECT * FROM announcements
         WHERE target_category = 'Semua' OR target_category = ?
         ORDER BY is_pinned DESC, created_at DESC LIMIT 10`
    ).all(member.category).map((r) => ({
      id: r.id,
      title: r.title,
      content: r.content,
      targetCategory: r.target_category,
      isPinned: Boolean(r.is_pinned),
      createdBy: r.created_by,
      createdAt: r.created_at
    }));
    const changeRequests = db.prepare("SELECT * FROM change_requests WHERE member_id = ? ORDER BY created_at DESC LIMIT 10").all(memberId).map((r) => ({
      id: r.id,
      memberId: r.member_id,
      requestedFields: JSON.parse(r.requested_fields_json),
      reason: r.reason,
      status: r.status,
      adminNote: r.admin_note,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at
    }));
    res.json({ member, card, template, settings, announcements, changeRequests });
  });
  router.post("/member-portal/change-requests", requireAction("member_portal"), (req, res) => {
    const db = getDb();
    const memberId = req.user.memberId;
    if (!memberId) {
      res.status(403).json({ error: "Akun anggota tidak valid." });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 300);
    const rawFields = req.body?.requestedFields || {};
    const requestedFields = {};
    if (rawFields.whatsapp) requestedFields.whatsapp = normalizeWhatsapp(sanitizeText(rawFields.whatsapp, 30));
    if (rawFields.address) requestedFields.address = sanitizeText(rawFields.address, 300);
    if (rawFields.email) requestedFields.email = sanitizeText(rawFields.email, 120);
    if (Object.keys(requestedFields).length === 0 || !reason) {
      res.status(400).json({ error: "Isi minimal satu data yang diajukan beserta alasannya." });
      return;
    }
    const id = generateId("req");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `INSERT INTO change_requests (id, member_id, requested_fields_json, reason, status, admin_note, created_at)
       VALUES (?, ?, ?, ?, 'Menunggu', '', ?)`
    ).run(id, memberId, JSON.stringify(requestedFields), reason, now);
    logActivity(
      db,
      req.user.fullName,
      "member",
      "SUBMIT_CHANGE_REQUEST",
      "change_request",
      id,
      "Mengajukan permohonan pembaruan data pribadi."
    );
    res.status(201).json({ id, status: "Menunggu" });
  });
  router.get("/activity-logs", requireAction("view_reports"), (_req, res) => {
    const db = getDb();
    const rows = db.prepare("SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 100").all();
    res.json({
      logs: rows.map((r) => ({
        id: r.id,
        actorName: r.actor_name,
        actorRole: r.actor_role,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        detail: r.detail,
        createdAt: r.created_at
      }))
    });
  });
  return router;
}
function createApiApp() {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  app.use("/api", async (_req, _res, next) => {
    try {
      await ensureDbReady();
      next();
    } catch (err) {
      next(err);
    }
  });
  app.use("/api", createApiRouter());
  app.use((err, _req, res, _next) => {
    console.error("[AL BAYAN API Error]", err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err?.message || "Terjadi kesalahan internal pada server API."
      });
    }
  });
  return app;
}

// server/vercelHandler.ts
var config = {
  api: {
    bodyParser: false
  }
};
var cachedApp = null;
async function handler(req, res) {
  try {
    if (req.url && !req.url.startsWith("/api")) {
      req.url = `/api${req.url.startsWith("/") ? "" : "/"}${req.url}`;
    }
    if (req.body !== void 0 && req._body === void 0) {
      if (typeof req.body === "string") {
        try {
          req.body = req.body.trim() ? JSON.parse(req.body) : {};
        } catch {
          req.body = {};
        }
      }
      req._body = true;
    }
    await ensureDbReady();
    if (!cachedApp) {
      cachedApp = createApiApp();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error("[AL BAYAN Vercel API Error]", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          error: err?.message || "Terjadi kesalahan internal pada server API."
        })
      );
    }
  }
}
export {
  config,
  handler as default
};
