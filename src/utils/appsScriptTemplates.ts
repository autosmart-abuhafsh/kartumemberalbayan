export interface AppsScriptTemplateOptions {
  institutionName?: string;
  secretHint?: string;
}

export function generateSetupGs(options: AppsScriptTemplateOptions = {}): string {
  const instName = (options.institutionName || 'TPQ Tahfidz Al Bayan').replace(/'/g, "\\'");
  const secretValue = (options.secretHint || 'ALBAYAN_SYNC_SECRET_2026').replace(/'/g, "\\'");

  return `/**
 * ============================================================================
 * AL BAYAN — DIGITAL IDENTITY MANAGEMENT SYSTEM
 * File: Setup.gs (Jalankan 1x untuk inisialisasi Google Sheet Database & Secret)
 * Lembaga: ${instName}
 * ============================================================================
 * CARA PAKAI:
 * 1. Buka Google Spreadsheet baru -> Extensions -> Apps Script.
 * 2. Buat file script bernama "Setup.gs", tempel seluruh kode ini.
 * 3. Buat file script utama bernama "Code.gs", tempel kode dari tab Code.gs.
 * 4. Pilih fungsi "setupAlBayanSheets" di toolbar atas, klik "Run" (Jalankan).
 * 5. Setelah selesai, Deploy -> New deployment -> Web app (Execute as: Me, Access: Anyone).
 * 6. Salin Web App URL dan Secret Key ke dashboard Pengaturan -> Integrasi Apps Script.
 */

var ALBAYAN_SCHEMA = {
  Members: [
    'id', 'memberCode', 'fullName', 'category', 'gender',
    'birthPlace', 'birthDate', 'address', 'whatsapp', 'email',
    'className', 'entryYear', 'guardianName', 'guardianWhatsapp',
    'position', 'teachingField', 'teacherStatus', 'division',
    'servicePeriod', 'joinDate', 'status', 'adminNotes', 'updatedAt'
  ],
  MemberCards: [
    'id', 'memberId', 'memberCode', 'fullName', 'category',
    'templateId', 'templateName', 'verificationToken', 'status',
    'version', 'issuedAt', 'expiresAt', 'updatedAt'
  ],
  CardTemplates: [
    'id', 'name', 'categoryTarget', 'orientation', 'widthMm', 'heightMm',
    'isDefault', 'description', 'updatedAt'
  ],
  Announcements: [
    'id', 'title', 'content', 'targetCategory', 'isPinned', 'createdBy', 'createdAt'
  ],
  Verifications: [
    'id', 'cardId', 'token', 'resultStatus', 'verifiedAt'
  ],
  Settings: [
    'key', 'institutionName', 'tagline', 'address', 'whatsapp',
    'email', 'website', 'leaderName', 'leaderTitle',
    'cardValidityYears', 'memberIdFormat', 'updatedAt'
  ],
  ActivityLogs: [
    'id', 'actorName', 'actorRole', 'action', 'entityType', 'entityId', 'detail', 'createdAt'
  ]
};

function setupAlBayanSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Jalankan script ini dari Google Spreadsheet (Extensions -> Apps Script).');
  }

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ALBAYAN_SECRET')) {
    props.setProperty('ALBAYAN_SECRET', '${secretValue}');
  }

  var sheetNames = Object.keys(ALBAYAN_SCHEMA);
  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var headers = ALBAYAN_SCHEMA[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }

    // Set headers if empty or mismatched
    var existingCols = sheet.getLastColumn();
    var needHeader = sheet.getLastRow() === 0 || existingCols < headers.length;
    if (needHeader) {
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange.setBackground('#12452F');
      headerRange.setFontColor('#FFFFFF');
      headerRange.setFontWeight('bold');
      headerRange.setFontFamily('Plus Jakarta Sans');
      headerRange.setVerticalAlignment('middle');
      sheet.setRowHeight(1, 34);
      sheet.setFrozenRows(1);
    }

    for (var c = 1; c <= headers.length; c++) {
      sheet.autoResizeColumn(c);
      if (sheet.getColumnWidth(c) < 120) {
        sheet.setColumnWidth(c, 140);
      }
    }
  }

  // Simpan metadata sinkronisasi awal
  var infoSheet = ss.getSheetByName('Settings');
  if (infoSheet && infoSheet.getLastRow() <= 1) {
    infoSheet.appendRow([
      'setup_meta',
      '${instName}',
      'Digital Member Card & Identity System',
      '', '', '', '', '', '', 3, 'ALB-{CAT}-{YEAR}-{SEQ}',
      new Date().toISOString()
    ]);
  }

  Logger.log('Setup database Google Sheet AL BAYAN selesai! Secret: ' + props.getProperty('ALBAYAN_SECRET'));
}

function rotateAlBayanSecret(newSecret) {
  if (!newSecret || String(newSecret).length < 8) {
    throw new Error('Secret minimal 8 karakter.');
  }
  PropertiesService.getScriptProperties().setProperty('ALBAYAN_SECRET', String(newSecret));
  Logger.log('ALBAYAN_SECRET berhasil diperbarui.');
}
`;
}

export function generateCodeGs(options: AppsScriptTemplateOptions = {}): string {
  const instName = (options.institutionName || 'TPQ Tahfidz Al Bayan').replace(/'/g, "\\'");

  return `/**
 * ============================================================================
 * AL BAYAN — DIGITAL IDENTITY MANAGEMENT SYSTEM
 * File: Code.gs (Web App API Server Database Google Sheets)
 * Lembaga: ${instName}
 * ============================================================================
 * Endpoint ini menerima permintaan HTTPS JSON terautentikasi dari server Al Bayan
 * untuk sinkronisasi otomatis (Push) maupun pengambilan cadangan (Pull).
 */

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function verifySecret(providedSecret) {
  var expected = PropertiesService.getScriptProperties().getProperty('ALBAYAN_SECRET') || '';
  if (!expected) {
    return false;
  }
  return String(providedSecret || '') === String(expected);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'health';
  if (action === 'health') {
    return jsonResponse({
      ok: true,
      service: 'AL BAYAN Google Sheets Sync API',
      institution: '${instName}',
      timestamp: new Date().toISOString()
    });
  }

  var secret = (e && e.parameter && e.parameter.secret) ? String(e.parameter.secret) : '';
  if (!verifySecret(secret)) {
    return jsonResponse({ ok: false, error: 'Unauthorized: Secret tidak sesuai.' });
  }

  if (action === 'pull_all') {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonResponse({
      ok: true,
      pulledAt: new Date().toISOString(),
      members: readSheetAsObjects(ss, 'Members'),
      cards: readSheetAsObjects(ss, 'MemberCards'),
      templates: readSheetAsObjects(ss, 'CardTemplates'),
      announcements: readSheetAsObjects(ss, 'Announcements')
    });
  }

  return jsonResponse({ ok: true, action: action });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);

    if (!verifySecret(body.secret)) {
      return jsonResponse({ ok: false, error: 'Unauthorized: Secret key tidak cocok dengan Script Properties.' });
    }

    var action = String(body.action || 'ping');
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        sheets: ss.getSheets().map(function(s) { return s.getName(); }),
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'sync_all') {
      var counts = {
        members: writeObjectsToSheet(ss, 'Members', body.members || []),
        cards: writeObjectsToSheet(ss, 'MemberCards', body.cards || []),
        templates: writeObjectsToSheet(ss, 'CardTemplates', body.templates || []),
        announcements: writeObjectsToSheet(ss, 'Announcements', body.announcements || []),
        verifications: writeObjectsToSheet(ss, 'Verifications', body.verifications || []),
        settings: writeObjectsToSheet(ss, 'Settings', body.settings ? [body.settings] : []),
        logs: writeObjectsToSheet(ss, 'ActivityLogs', body.logs || [])
      };
      return jsonResponse({
        ok: true,
        syncedAt: new Date().toISOString(),
        counts: counts
      });
    }

    if (action === 'pull_all') {
      return jsonResponse({
        ok: true,
        pulledAt: new Date().toISOString(),
        members: readSheetAsObjects(ss, 'Members'),
        cards: readSheetAsObjects(ss, 'MemberCards'),
        announcements: readSheetAsObjects(ss, 'Announcements')
      });
    }

    return jsonResponse({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function writeObjectsToSheet(ss, sheetName, rows) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0 && rows.length === 0) return 0;

  var headers = [];
  if (lastCol > 0) {
    headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  } else if (rows.length > 0) {
    headers = Object.keys(rows[0]);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }

  // Clear existing data rows while preserving styled header
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, Math.max(1, headers.length)).clearContent();
  }

  if (!rows || rows.length === 0) return 0;

  var matrix = [];
  for (var i = 0; i < rows.length; i++) {
    var obj = rows[i];
    var line = [];
    for (var j = 0; j < headers.length; j++) {
      var val = obj[headers[j]];
      line.push(val === undefined || val === null ? '' : String(val));
    }
    matrix.push(line);
  }

  sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
  return matrix.length;
}

function readSheetAsObjects(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(String);
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var obj = {};
    var hasValue = false;
    for (var j = 0; j < headers.length; j++) {
      var v = row[j];
      if (v !== '' && v !== null && v !== undefined) hasValue = true;
      obj[headers[j]] = v === undefined || v === null ? '' : String(v);
    }
    if (hasValue) out.push(obj);
  }
  return out;
}
`;
}
