/**
 * กลุ่ม LINE ที่บอตอยู่ และการแจ้งเตือนคำขอใหม่เข้ากลุ่มที่แอดมินเลือก (Push API)
 * - บอตรู้จักกลุ่มเมื่อถูกเชิญเข้ากลุ่ม หรือมีข้อความใดๆ ในกลุ่ม (บันทึกลงชีต Groups อัตโนมัติ)
 */

function allGroups_() {
  return readRows_(CONFIG.SHEETS.GROUPS, GROUP_COLS).filter(function (g) { return g.groupId; });
}

function findGroup_(id) {
  return allGroups_().filter(function (g) { return g.groupId === id; })[0] || null;
}

function isOn_(v) {
  return v === true || /^(true|1|yes|ใช่|✓)$/i.test(String(v || '').trim());
}

/** บันทึกกลุ่มจาก webhook event (เรียกทุก event, ใช้ cache ไม่ให้อ่านชีตบ่อย) */
function rememberGroup_(ev) {
  const src = ev && ev.source;
  if (!src || src.type !== 'group' || !src.groupId) return;
  const id = src.groupId;
  const left = ev.type === 'leave';
  const cache = CacheService.getScriptCache();
  const key = 'grp:' + id;
  if (!left && ev.type !== 'join' && cache.get(key)) return;
  withLock_(function () {
    ensureGroupsSheet_();
    const g = findGroup_(id);
    if (!g) {
      if (left) return;
      const info = lineGet_('/group/' + encodeURIComponent(id) + '/summary');
      appendRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, {
        groupId: id, name: (info && info.groupName) || '(ไม่ทราบชื่อกลุ่ม)', notify: false,
        status: GROUP_STATUS.IN, updatedAt: nowText_(),
      });
    } else if (left && g.status !== GROUP_STATUS.LEFT) {
      updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { status: GROUP_STATUS.LEFT, notify: false, updatedAt: nowText_() });
    } else if (!left && g.status !== GROUP_STATUS.IN) {
      updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { status: GROUP_STATUS.IN, updatedAt: nowText_() });
    }
  });
  if (left) cache.remove(key); else cache.put(key, '1', 21600);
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
  if (!groups.length) return out;
  const msg = requestFlex_(r);
  groups.forEach(function (g) {
    const res = push_(g.groupId, msg);
    if (res.ok) out.sent.push(g.name);
    else out.failed.push({ name: g.name, error: res.error });
  });
  return out;
}

/** โควตาข้อความเดือนนี้ { limit: number|null (null = ไม่จำกัด), used } */
function quota_() {
  const q = lineGet_('/message/quota');
  const c = lineGet_('/message/quota/consumption');
  if (!q || !c) return null;
  return { limit: q.type === 'limited' ? q.value : null, used: c.totalUsage };
}

function groupPub_(g) {
  return { id: g.groupId, name: g.name, notify: isOn_(g.notify), left: g.status === GROUP_STATUS.LEFT, updatedAt: g.updatedAt };
}

// ---------- API (เฉพาะ admin) ----------

function apiAdminGroups(token) {
  return admin_(token, function () {
    ensureGroupsSheet_();
    return { groups: allGroups_().map(groupPub_), quota: quota_() };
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
        const info = lineGet_('/group/' + encodeURIComponent(g.groupId) + '/summary');
        if (info && info.groupName) {
          updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { name: info.groupName, status: GROUP_STATUS.IN, updatedAt: nowText_() });
        } else if (!info && g.status !== GROUP_STATUS.LEFT) {
          updateRow_(CONFIG.SHEETS.GROUPS, GROUP_COLS, g._row, { status: GROUP_STATUS.LEFT, notify: false, updatedAt: nowText_() });
        }
      });
    });
    return { groups: allGroups_().map(groupPub_), quota: quota_() };
  });
}

function apiAdminTestGroup(token, id) {
  return admin_(token, function (me) {
    const g = findGroup_(String(id));
    if (!g) fail_('ไม่พบกลุ่มนี้');
    const res = push_(g.groupId, 'ทดสอบการแจ้งเตือนจากระบบขอออกนอกสถานที่\nกลุ่มนี้จะได้รับการ์ดเมื่อมีคำขอใหม่ (ส่งทดสอบโดย ' + me.name + ')');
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
      CacheService.getScriptCache().remove('grp:' + g.groupId);
      return true;
    });
  });
}

/** สร้างชีต Groups ให้อัตโนมัติ (ระบบที่ติดตั้งก่อนมีฟีเจอร์นี้) */
function ensureGroupsSheet_() {
  const ss = ss_();
  if (ss.getSheetByName(CONFIG.SHEETS.GROUPS)) return;
  const sh = ensureSheet_(ss, CONFIG.SHEETS.GROUPS, GROUP_HEADERS);
  sh.getRange(2, GROUP_COLS.groupId + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@');
}
