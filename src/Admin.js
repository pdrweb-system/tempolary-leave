/**
 * API สำหรับหน้า "จัดการ" (เฉพาะสิทธิ์ admin)
 * - ดูคำขอทั้งหมดตามช่วงวันที่ อนุมัติ/ไม่อนุมัติ/ยกเลิกแทนได้
 * - จัดการรายชื่อบุคลากร: เพิ่ม แก้ตำแหน่ง/สิทธิ์ ออกรหัสใหม่ ยกเลิกการผูก LINE ลบ
 */

function admin_(token, fn) {
  return authed_(token, function (me) {
    if (me.role !== ROLE.ADMIN) fail_('หน้านี้สำหรับผู้ดูแลระบบ (admin) เท่านั้น');
    return fn(me);
  });
}

function adminReq_(r) {
  const t = function (v) { return v instanceof Date ? Utilities.formatDate(v, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm') : String(v || ''); };
  const o = pub_(r);
  o.createdAt = t(r.createdAt);
  o.approvedAt = t(r.approvedAt);
  o.returnedAtFull = t(r.returnedAt);
  o.note = r.note;
  return o;
}

/** คำขอในช่วงวันที่ (ค่าเริ่มต้น: ต้นเดือนนี้ – วันนี้) เรียงใหม่สุดก่อน */
function apiAdminRequests(token, q) {
  return admin_(token, function () {
    q = q || {};
    const ymd = /^\d{4}-\d{2}-\d{2}$/;
    const to = ymd.test(q.to) ? q.to : addDays_(today_(), 30);
    const from = ymd.test(q.from) ? q.from : today_().slice(0, 8) + '01';
    const list = allRequests_()
      .filter(function (r) { return r.date >= from && r.date <= to; })
      .sort(function (a, b) { return (b.date + b.timeOut).localeCompare(a.date + a.timeOut); });
    return { from: from, to: to, items: list.map(adminReq_) };
  });
}

function apiAdminDecide(token, id, approve) {
  return admin_(token, function (me) { return adminReq_(svcDecide_(me, String(id), !!approve)); });
}

function apiAdminCancel(token, id) {
  return admin_(token, function (me) {
    return withLock_(function () {
      const r = findRequest_(String(id));
      if (!r) fail_('ไม่พบคำขอ ' + id);
      if (r.status === STATUS.CANCELLED) fail_('คำขอนี้ถูกยกเลิกแล้ว');
      return adminReq_(updateRequest_(r, { status: STATUS.CANCELLED, note: 'ยกเลิกโดย ' + me.name + ' เมื่อ ' + nowText_() }));
    });
  });
}

function staffPub_(u, me) {
  return {
    name: u.name,
    position: u.position,
    role: u.role || ROLE.TEACHER,
    code: u.code,
    linked: !!u.userId,
    me: u.name === me.name,
  };
}

function apiAdminStaff(token) {
  return admin_(token, function (me) {
    return allStaff_().map(function (u) { return staffPub_(u, me); });
  });
}

function cleanRole_(role) {
  return [ROLE.TEACHER, ROLE.APPROVER, ROLE.ADMIN].indexOf(role) >= 0 ? role : ROLE.TEACHER;
}

/** เพิ่มบุคลากรใหม่ (ออกรหัสให้ทันที) หรือแก้ตำแหน่ง/สิทธิ์ของคนเดิม (input.original = ชื่อเดิม) */
function apiAdminSaveStaff(token, input) {
  return admin_(token, function (me) {
    input = input || {};
    const name = String(input.name || '').trim().replace(/\s+/g, ' ');
    const position = String(input.position || '').trim().slice(0, 100);
    const role = cleanRole_(input.role);
    return withLock_(function () {
      if (input.original) {
        const u = findStaff_(input.original);
        if (!u) fail_('ไม่พบ "' + input.original + '" ในรายชื่อ');
        if (u.name === me.name && role !== ROLE.ADMIN) fail_('ไม่สามารถลดสิทธิ์ของตัวเองได้ (ป้องกันไม่ให้ไม่มีผู้ดูแลระบบ)');
        updateRow_(CONFIG.SHEETS.USERS, USER_COLS, u._row, { position: position, role: role });
        return staffPub_(Object.assign(u, { position: position, role: role }), me);
      }
      if (!name || name.length > 100) fail_('กรุณาระบุชื่อ-สกุล');
      if (findStaff_(name)) fail_('มีชื่อ "' + name + '" ในรายชื่อแล้ว');
      const u = { name: name, position: position, role: role, userId: '', code: newCode_() };
      appendRow_(CONFIG.SHEETS.USERS, USER_COLS, u);
      return staffPub_(u, me);
    });
  });
}

/** ออกรหัสเข้าใช้งานใหม่ (รหัสเดิมใช้ไม่ได้ และทุกเครื่องของคนนั้นจะออกจากระบบ) */
function apiAdminResetCode(token, name) {
  return admin_(token, function (me) {
    return withLock_(function () {
      const u = findStaff_(name);
      if (!u) fail_('ไม่พบ "' + name + '" ในรายชื่อ');
      const code = newCode_();
      updateRow_(CONFIG.SHEETS.USERS, USER_COLS, u._row, { code: code });
      return staffPub_(Object.assign(u, { code: code }), me);
    });
  });
}

function apiAdminUnlinkLine(token, name) {
  return admin_(token, function (me) {
    return withLock_(function () {
      const u = findStaff_(name);
      if (!u) fail_('ไม่พบ "' + name + '" ในรายชื่อ');
      updateRow_(CONFIG.SHEETS.USERS, USER_COLS, u._row, { userId: '' });
      return staffPub_(Object.assign(u, { userId: '' }), me);
    });
  });
}

/** ลบบุคลากรออกจากรายชื่อ (คำขอเดิมยังอยู่ในชีต Requests) */
function apiAdminDeleteStaff(token, name) {
  return admin_(token, function (me) {
    return withLock_(function () {
      const u = findStaff_(name);
      if (!u) fail_('ไม่พบ "' + name + '" ในรายชื่อ');
      if (u.name === me.name) fail_('ไม่สามารถลบตัวเองได้');
      sheet_(CONFIG.SHEETS.USERS).deleteRow(u._row);
      return true;
    });
  });
}

/** รหัส 6 หลักแบบสุ่มที่ไม่ซ้ำกับใคร */
function newCode_() {
  const used = {};
  allStaff_().forEach(function (u) { if (u.code) used[u.code] = true; });
  let code;
  do {
    code = String(100000 + Math.floor(Math.random() * 900000));
  } while (used[code]);
  return code;
}
