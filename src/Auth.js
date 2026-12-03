/**
 * ลิงก์เข้าเว็บแอปแบบมีลายเซ็น (HMAC-SHA256)
 * บอตสร้างลิงก์เฉพาะตัวให้ผู้ใช้ที่ลงทะเบียนแล้ว ผู้ที่มีลิงก์จึงทำรายการในนามผู้ใช้นั้นได้จนลิงก์หมดอายุ
 */

function linkSecret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('LINK_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('LINK_SECRET', s);
  }
  return s;
}

function b64url_(bytesOrString) {
  return Utilities.base64EncodeWebSafe(bytesOrString).replace(/=+$/, '');
}

function sign_(payload) {
  return b64url_(Utilities.computeHmacSha256Signature(payload, linkSecret_()));
}

function makeToken_(userId) {
  const exp = Date.now() + CONFIG.LINK_TTL_DAYS * 86400000;
  const payload = b64url_(userId + '|' + exp);
  return payload + '.' + sign_(payload);
}

/** คืน userId ถ้า token ถูกต้องและยังไม่หมดอายุ ไม่เช่นนั้นคืน null */
function verifyToken_(token) {
  if (!/^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{20,}$/.test(token || '')) return null;
  const parts = token.split('.');
  if (sign_(parts[0]) !== parts[1]) return null;
  const padded = parts[0] + '==='.slice((parts[0].length + 3) % 4);
  const raw = Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString();
  const i = raw.lastIndexOf('|');
  if (i < 0 || Number(raw.slice(i + 1)) < Date.now()) return null;
  return raw.slice(0, i);
}

function webAppUrl_() {
  return getProp_('WEBAPP_URL') || ScriptApp.getService().getUrl();
}

/** view: new | mine | approve | today */
function appLink_(userId, view) {
  return webAppUrl_() + '?t=' + makeToken_(userId) + (view ? '&v=' + view : '');
}
