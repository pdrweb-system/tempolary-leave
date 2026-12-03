/** การอ่าน/เขียนข้อมูลใน Google Sheet */

function ss_() {
  const id = getProp_('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต "' + name + '" กรุณารันฟังก์ชัน setup() ก่อน');
  return sh;
}

/** อ่านทุกแถวเป็น object พร้อมเลขแถว (_row) */
function readRows_(name, cols) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const width = Object.keys(cols).length;
  return sh.getRange(2, 1, last - 1, width).getValues().map(function (r, i) {
    const o = { _row: i + 2 };
    Object.keys(cols).forEach(function (k) {
      o[k] = normalizeCell_(r[cols[k]], k);
    });
    return o;
  });
}

/** แปลงค่าในเซลล์เป็นข้อความเสมอ (กันกรณีชีตแปลงวันที่/เวลาเป็น Date เอง) */
function normalizeCell_(v, key) {
  if (v instanceof Date) {
    const tz = ss_().getSpreadsheetTimeZone();
    if (key === 'date') return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    if (key === 'timeOut' || key === 'timeBack') return Utilities.formatDate(v, tz, 'HH:mm');
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm');
  }
  return v === null || v === undefined ? '' : String(v).trim();
}

/** ค่าที่ต้องเก็บเป็นข้อความล้วน ใส่ ' นำหน้าเพื่อไม่ให้ชีตแปลงรูปแบบ */
function toCell_(v, key) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return v;
  if (['date', 'timeOut', 'timeBack', 'userId'].indexOf(key) >= 0 && v !== '') return "'" + v;
  return v;
}

function appendRow_(name, cols, obj) {
  const row = [];
  Object.keys(cols).forEach(function (k) {
    row[cols[k]] = toCell_(obj[k], k);
  });
  sheet_(name).appendRow(row);
}

function updateRow_(name, cols, rowNum, fields) {
  const sh = sheet_(name);
  Object.keys(fields).forEach(function (k) {
    if (!(k in cols)) return;
    sh.getRange(rowNum, cols[k] + 1).setValue(toCell_(fields[k], k));
  });
}

// ---------- Users ----------

function findUser_(userId) {
  if (!userId) return null;
  return readRows_(CONFIG.SHEETS.USERS, USER_COLS).filter(function (u) {
    return u.userId === userId;
  })[0] || null;
}

function saveUser_(userId, name, position) {
  const existing = findUser_(userId);
  if (existing) {
    updateRow_(CONFIG.SHEETS.USERS, USER_COLS, existing._row, { name: name, position: position });
    return Object.assign(existing, { name: name, position: position });
  }
  const user = { userId: userId, name: name, position: position, role: ROLE.TEACHER, createdAt: new Date() };
  appendRow_(CONFIG.SHEETS.USERS, USER_COLS, user);
  return user;
}

function isApprover_(user) {
  return !!user && (user.role === ROLE.APPROVER || user.role === ROLE.ADMIN);
}

// ---------- Requests ----------

function allRequests_() {
  return readRows_(CONFIG.SHEETS.REQUESTS, REQ_COLS);
}

function findRequest_(id) {
  return allRequests_().filter(function (r) { return r.id === id; })[0] || null;
}

/** สร้างรหัสคำขอรูปแบบ LV-ปปดดวว-ลำดับ เช่น LV-691203-001 (ปี พ.ศ. 2 หลัก) */
function newRequestId_() {
  const now = new Date();
  const y = (Number(Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy')) + 543) % 100;
  const prefix = 'LV-' + pad2_(y) + Utilities.formatDate(now, CONFIG.TIMEZONE, 'MMdd') + '-';
  const count = allRequests_().filter(function (r) { return r.id.indexOf(prefix) === 0; }).length;
  return prefix + ('00' + (count + 1)).slice(-3);
}

function createRequest_(user, data) {
  const req = {
    id: newRequestId_(),
    createdAt: new Date(),
    userId: user.userId,
    name: user.name,
    position: user.position,
    date: data.date,
    timeOut: data.timeOut,
    timeBack: data.timeBack,
    place: data.place,
    reason: data.reason,
    status: STATUS.PENDING,
    approver: '',
    approvedAt: '',
    returnedAt: '',
    note: '',
  };
  appendRow_(CONFIG.SHEETS.REQUESTS, REQ_COLS, req);
  return req;
}

function updateRequest_(req, fields) {
  updateRow_(CONFIG.SHEETS.REQUESTS, REQ_COLS, req._row, fields);
  return Object.assign(req, fields);
}

function pad2_(n) {
  return ('0' + n).slice(-2);
}
