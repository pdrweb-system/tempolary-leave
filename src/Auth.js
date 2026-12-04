/**
 * เข้าสู่ระบบด้วยรหัสเข้าใช้งาน (คอลัมน์ "รหัสเข้าใช้งาน" ในชีต Users)
 *
 * เมื่อรหัสถูกต้อง ระบบออก session token ที่เซ็นด้วย HMAC-SHA256 ให้หน้าเว็บเก็บไว้ในเครื่อง
 * ลายเซ็นผูกกับรหัสปัจจุบันของครู ถ้าผู้ดูแลเปลี่ยนรหัสในชีต token เดิมทุกเครื่องจะใช้ไม่ได้ทันที
 */

function authSecret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('AUTH_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('AUTH_SECRET', s);
  }
  return s;
}

function b64url_(v) {
  return Utilities.base64EncodeWebSafe(v, Utilities.Charset.UTF_8).replace(/=+$/, '');
}

function sessionSig_(payload, code) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(payload + '|' + code, authSecret_(), Utilities.Charset.UTF_8)
  ).replace(/=+$/, '');
}

function authFail_(msg) {
  const e = new Error(msg);
  e.userFacing = true;
  e.auth = true;
  throw e;
}

function makeSession_(staff) {
  const exp = Date.now() + CONFIG.SESSION_DAYS * 86400000;
  const payload = b64url_(staff.name + '|' + exp);
  return payload + '.' + sessionSig_(payload, staff.code);
}

/** คืนข้อมูลบุคลากรจาก token หรือ throw (auth) ถ้าไม่ถูกต้อง/หมดอายุ */
function sessionStaff_(token) {
  const expired = 'กรุณาเข้าสู่ระบบอีกครั้ง';
  const t = String(token || '');
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t)) authFail_(expired);
  const parts = t.split('.');
  const padded = parts[0] + '==='.slice((parts[0].length + 3) % 4);
  let raw;
  try {
    raw = Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8');
  } catch (e) {
    authFail_(expired);
  }
  const i = raw.lastIndexOf('|');
  if (i < 0 || Number(raw.slice(i + 1)) < Date.now()) authFail_(expired);
  const staff = findStaff_(raw.slice(0, i));
  if (!staff || !staff.code || sessionSig_(parts[0], staff.code) !== parts[1]) authFail_(expired);
  return staff;
}

/** ตรวจรหัสเข้าใช้งาน */
function loginByCode_(code) {
  const c = String(code || '').trim();
  if (c.length < CONFIG.MIN_CODE_LENGTH) fail_('กรุณากรอกรหัสเข้าใช้งาน');
  const found = allStaff_().filter(function (u) { return u.code && u.code === c; });
  if (found.length > 1) fail_('รหัสนี้ซ้ำกันในระบบ กรุณาติดต่อผู้ดูแลระบบ');
  if (!found.length) {
    Utilities.sleep(1500); // หน่วงเวลาเมื่อรหัสผิด เพื่อลดการเดารหัส
    fail_('รหัสเข้าใช้งานไม่ถูกต้อง');
  }
  return found[0];
}
