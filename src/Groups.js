/**
 * กลุ่ม LINE ที่บอตอยู่ และการแจ้งเตือนคำขอใหม่เข้ากลุ่มที่แอดมินเลือก (Push API)
 * - บอตรู้จักกลุ่มเมื่อถูกเชิญเข้ากลุ่ม หรือมีข้อความใดๆ ในกลุ่ม (บันทึกลงชีต Groups อัตโนมัติ)
 * - รองรับบอตเสริม (bot = '2'..'9') สำหรับ push แจ้งเตือนเข้ากลุ่มที่บอตหลักไม่ได้อยู่
 *   ตั้ง Script property LINE_CHANNEL_ACCESS_TOKEN_2 และ Webhook URL ของบอตนั้นเป็น …/exec?bot=2
 *   (บอตเสริมส่งการ์ดแบบแจ้งให้ทราบ ไม่มีปุ่มอนุมัติ — อนุมัติผ่านบอตหลักหรือหน้าแอดมิน)
 */

function allGroups_() {
  return readRows_(CONFIG.SHEETS.GROUPS, GROUP_COLS)
    .filter(function (g) { return g.groupId; })
    .map(function (g) { g.bot = String(g.bot || '').trim(); return g; });
}

function groupKey_(g) {
  return (g.bot || '1') + '|' + g.groupId;
}

/** หา group ด้วย key "bot|groupId" (bot 1 = บอตหลัก) หรือ groupId + bot */
function findGroup_(idOrKey, bot) {
  let id = String(idOrKey || '');
  let b = bot === undefined ? null : String(bot || '');
  const m = /^([1-9])\|(.+)$/.exec(id);
  if (m) { b = m[1] === '1' ? '' : m[1]; id = m[2]; }
  return allGroups_().filter(function (g) { return g.groupId === id && (b === null || g.bot === b); })[0] || null;
}

function isOn_(v) {
  return v === true || /^(true|1|yes|ใช่|✓)$/i.test(String(v || '').trim());
}

/** บันทึกกลุ่มจาก webhook event (เรียกทุก event, ใช้ cache ไม่ให้อ่านชีตบ่อย) */
function rememberGroup_(ev, bot) {
  bot = bot || '';
  const src = ev && ev.source;
  if (!src || src.type !== 'group' || !src.groupId) return;
  const id = src.groupId;
  const left = ev.type === 'leave';
  const cache = CacheService.getScriptCache();
  const key = 'grp:' + (bot || '1') + ':' + id;
  if (!left && ev.type !== 'join' && cache.get(key)) return;
  withLock_(function () {
    ensureGroupsSheet_();
    const g = findGroup_(id, bot);
    if (!g) {
      if (left) return;
      const info = lineGet_('/group/' + encodeURIComponent(id) + '/summary', bot);
      appendRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, {
        groupId: id, name: (info && info.groupName) || '(ไม่ทราบชื่อกลุ่ม)', notify: false,
        status: GROUP_STATUS.IN, updatedAt: nowText_(), bot: bot,
      });
    } else if (left && g.status !== GROUP_STATUS.LEFT) {
      updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { status: GROUP_STATUS.LEFT, notify: false, updatedAt: nowText_() });
    } else if (!left && g.status !== GROUP_STATUS.IN) {
      updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { status: GROUP_STATUS.IN, updatedAt: nowText_() });
    }
  });
  if (left) cache.remove(key); else cache.put(key, '1', 21600);
}

/** การ์ดแจ้งเตือนสำหรับบอตเสริม: ข้อมูลคำขอ ไม่มีปุ่มอนุมัติ */
function infoFlex_(r) {
  return flex_('ขออนุญาตออกนอกสถานที่: ' + r.name + ' ' + r.id, requestBubble_(r, { title: 'ขออนุญาตออกนอกสถานที่' }));
}

/** แจ้งคำขอใหม่เข้าทุกกลุ่มที่เปิดแจ้งเตือน — คืน { sent: [ชื่อกลุ่ม], failed: [{name, error}] } */
function notifyGroups_(r) {
  const out = { sent: [], failed: [] };
  let groups = [];
  try {
    groups = allGroups_().filter(function (g) { return isOn_(g.notify) && g.status !== GROUP_STATUS.LEFT; });
  } catch (e) {
    return out; // ยังไม่มีชีต Groups
  }
  groups.forEach(function (g) {
    const res = push_(g.groupId, g.bot ? infoFlex_(r) : requestFlex_(r), g.bot);
    if (res.ok) out.sent.push(g.name);
    else out.failed.push({ name: g.name, error: res.error });
  });
  return out;
}

/** โควตาข้อความเดือนนี้ของบอต { limit: number|null (null = ไม่จำกัด), used } */
function quota_(bot) {
  const q = lineGet_('/message/quota', bot);
  const c = lineGet_('/message/quota/consumption', bot);
  if (!q || !c) return null;
  return { limit: q.type === 'limited' ? q.value : null, used: c.totalUsage };
}

function groupPub_(g) {
  return {
    id: groupKey_(g), name: g.name, notify: isOn_(g.notify), left: g.status === GROUP_STATUS.LEFT,
    updatedAt: g.updatedAt, bot: g.bot, botName: botName_(g.bot),
  };
}

function groupsState_() {
  const bots = configuredBots_().map(function (b) {
    const q = quota_(b);
    return { bot: b, name: botName_(b), limit: q ? q.limit : null, used: q ? q.used : null };
  });
  return { groups: allGroups_().map(groupPub_), bots: bots };
}

// ---------- API (เฉพาะ admin) ----------

function apiAdminGroups(token) {
  return admin_(token, function () {
    ensureGroupsSheet_();
    return groupsState_();
  });
}

function apiAdminSetGroup(token, id, notify) {
  return admin_(token, function () {
    return withLock_(function () {
      const g = findGroup_(String(id));
      if (!g) fail_('ไม่พบกลุ่มนี้');
      if (notify && g.status === GROUP_STATUS.LEFT) fail_('บอตไม่ได้อยู่ในกลุ่มนี้แล้ว');
      updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { notify: !!notify, updatedAt: nowText_() });
      return groupPub_(Object.assign(g, { notify: !!notify }));
    });
  });
}

/** อัปเดตชื่อกลุ่มจาก LINE (กรณีเปลี่ยนชื่อกลุ่ม) และตรวจว่าบอตยังอยู่ในกลุ่มไหม */
function apiAdminRefreshGroups(token) {
  return admin_(token, function () {
    withLock_(function () {
      allGroups_().forEach(function (g) {
        const info = lineGet_('/group/' + encodeURIComponent(g.groupId) + '/summary', g.bot);
        if (info && info.groupName) {
          updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { name: info.groupName, status: GROUP_STATUS.IN, updatedAt: nowText_() });
        } else if (!info && g.status !== GROUP_STATUS.LEFT) {
          updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { status: GROUP_STATUS.LEFT, notify: false, updatedAt: nowText_() });
        }
      });
    });
    CacheService.getScriptCache().removeAll(configuredBots_().map(function (b) { return 'botname:' + (b || '1'); }));
    return groupsState_();
  });
}

function apiAdminTestGroup(token, id) {
  return admin_(token, function (me) {
    const g = findGroup_(String(id));
    if (!g) fail_('ไม่พบกลุ่มนี้');
    const res = push_(g.groupId, 'ทดสอบการแจ้งเตือนจากระบบขอออกนอกสถานที่\nกลุ่มนี้จะได้รับการ์ดเมื่อมีคำขอใหม่ (ส่งทดสอบโดย ' + me.name + ')', g.bot);
    if (!res.ok) fail_('ส่งไม่สำเร็จ: ' + res.error);
    return true;
  });
}

function apiAdminRemoveGroup(token, id) {
  return admin_(token, function () {
    return withLock_(function () {
      const g = findGroup_(String(id));
      if (!g) fail_('ไม่พบกลุ่มนี้');
      sheet_(CONFIG.SHEETS.GROUPS).deleteRow(g._row);
      CacheService.getScriptCache().remove('grp:' + (g.bot || '1') + ':' + g.groupId);
      return true;
    });
  });
}

/** สร้างชีต Groups ให้อัตโนมัติ และเติมหัวคอลัมน์ใหม่ให้ชีตที่สร้างก่อนหน้า */
function ensureGroupsSheet_() {
  const ss = ss_();
  const sh = ss.getSheetByName(CONFIG.SHEETS.GROUPS);
  if (!sh) {
    const n = ensureSheet_(ss, CONFIG.SHEETS.GROUPS, GROUP_HEADERS);
    n.getRange(2, GROUP_COLS.groupId + 1, n.getMaxRows() - 1, 1).setNumberFormat('@');
    return;
  }
  const head = sh.getRange(1, GROUP_COLS.bot + 1);
  if (!head.getValue()) head.setValue(GROUP_HEADERS[GROUP_COLS.bot]);
}
