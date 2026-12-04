/** ติดตั้งชีตและเมนู — รัน setup() ครั้งแรกจาก Apps Script editor */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('ระบบออกนอกสถานที่')
    .addItem('ติดตั้ง/ซ่อมแซมชีต', 'setup')
    .addItem('สร้างรหัสเข้าใช้งานให้คนที่ยังไม่มี', 'generateCodes')
    .addItem('ตรวจสอบการเชื่อมต่อ LINE', 'diagnose')
    .addToUi();
}

function setup() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(CONFIG.TIMEZONE);

  const users = ensureSheet_(ss, CONFIG.SHEETS.USERS, USER_HEADERS);
  users.getRange(2, USER_COLS.role + 1, users.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList([ROLE.TEACHER, ROLE.APPROVER, ROLE.ADMIN], true)
      .setAllowInvalid(false)
      .build()
  );
  users.setColumnWidth(USER_COLS.name + 1, 220);
  users.setColumnWidth(USER_COLS.position + 1, 160);
  users.setColumnWidth(USER_COLS.userId + 1, 300);
  users.getRange(2, USER_COLS.userId + 1, users.getMaxRows() - 1, 1).setNumberFormat('@');
  users.getRange(2, USER_COLS.code + 1, users.getMaxRows() - 1, 1).setNumberFormat('@');
  users.setColumnWidth(USER_COLS.code + 1, 140);

  const reqs = ensureSheet_(ss, CONFIG.SHEETS.REQUESTS, REQ_HEADERS);
  const rows = reqs.getMaxRows() - 1;
  // เก็บวันที่/เวลาเป็นข้อความ เพื่อไม่ให้ถูกแปลงรูปแบบ
  reqs.getRange(2, REQ_COLS.date + 1, rows, 3).setNumberFormat('@');
  reqs.getRange(2, REQ_COLS.createdAt + 1, rows, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  reqs.getRange(2, REQ_COLS.approvedAt + 1, rows, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  reqs.getRange(2, REQ_COLS.status + 1, rows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList([STATUS.PENDING, STATUS.APPROVED, STATUS.REJECTED, STATUS.CANCELLED], true)
      .build()
  );

  // สีตามสถานะ
  const statusRange = reqs.getRange(2, REQ_COLS.status + 1, rows, 1);
  const colors = {};
  colors[STATUS.PENDING] = '#FEF3C7';
  colors[STATUS.APPROVED] = '#DCFCE7';
  colors[STATUS.REJECTED] = '#FEE2E2';
  colors[STATUS.CANCELLED] = '#E5E7EB';
  reqs.setConditionalFormatRules(Object.keys(colors).map(function (s) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(s)
      .setBackground(colors[s])
      .setRanges([statusRange])
      .build();
  }));

  const groups = ensureSheet_(ss, CONFIG.SHEETS.GROUPS, GROUP_HEADERS);
  groups.getRange(2, GROUP_COLS.groupId + 1, groups.getMaxRows() - 1, 1).setNumberFormat('@');
  groups.setColumnWidth(GROUP_COLS.groupId + 1, 300);
  groups.setColumnWidth(GROUP_COLS.name + 1, 220);

  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);

  console.log('ติดตั้งเรียบร้อย: ' + ss.getUrl());
}

function ensureSheet_(ss, name, headers) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setFontWeight('bold')
    .setBackground('#1E3A8A')
    .setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  return sh;
}

/** ทดสอบว่า token ใช้งานได้ (ดูผลใน Execution log) */
function testLineToken() {
  const res = UrlFetchApp.fetch(LINE_API + '/info', {
    headers: { Authorization: 'Bearer ' + getProp_('LINE_CHANNEL_ACCESS_TOKEN') },
    muteHttpExceptions: true,
  });
  console.log(res.getResponseCode() + ' ' + res.getContentText());
}

/**
 * สร้างรหัสเข้าใช้งานแบบสุ่ม 6 หลัก (ไม่ซ้ำกัน) ให้บุคลากรที่ยังไม่มีรหัส
 * รันจากเมนู "ระบบออกนอกสถานที่" ในชีต แล้วแจ้งรหัสให้ครูแต่ละคนเป็นการส่วนตัว
 */
function generateCodes() {
  const created = withLock_(function () {
    const staff = allStaff_();
    const used = {};
    staff.forEach(function (u) { if (u.code) used[u.code] = true; });
    let n = 0;
    staff.forEach(function (u) {
      if (u.code) return;
      let code;
      do {
        code = String(100000 + Math.floor(Math.random() * 900000));
      } while (used[code]);
      used[code] = true;
      updateRow_(CONFIG.SHEETS.USERS, USER_COLS, u._row, { code: code });
      n++;
    });
    return n;
  });
  const msg = 'สร้างรหัสใหม่ ' + created + ' คน (ดูในคอลัมน์ "รหัสเข้าใช้งาน" ของชีต Users)';
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* รันจาก editor */ }
}
