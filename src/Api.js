/**
 * API ที่หน้าเว็บ (GitHub Pages) เรียกผ่าน doPost: { api: 'apiInit', args: [...] }
 * ทุกฟังก์ชันคืน { ok, data } หรือ { ok:false, error }
 */

function handleApi_(name, args) {
  const routes = {
    apiLogin: apiLogin,
    apiInit: apiInit,
    apiSubmit: apiSubmit,
    apiMine: apiMine,
    apiCancel: apiCancel,
    apiReturn: apiReturn,
    apiToday: apiToday,
    apiAdminRequests: apiAdminRequests,
    apiAdminDecide: apiAdminDecide,
    apiAdminCancel: apiAdminCancel,
    apiAdminStaff: apiAdminStaff,
    apiAdminSaveStaff: apiAdminSaveStaff,
    apiAdminResetCode: apiAdminResetCode,
    apiAdminUnlinkLine: apiAdminUnlinkLine,
    apiAdminDeleteStaff: apiAdminDeleteStaff,
    apiAdminGroups: apiAdminGroups,
    apiAdminSetGroup: apiAdminSetGroup,
    apiAdminRefreshGroups: apiAdminRefreshGroups,
    apiAdminTestGroup: apiAdminTestGroup,
    apiAdminRemoveGroup: apiAdminRemoveGroup,
  };
  const fn = routes[name];
  if (!fn) return { ok: false, error: 'ไม่รู้จักคำสั่ง ' + name };
  return fn.apply(null, Array.isArray(args) ? args : []);
}

function api_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    if (!e || !e.userFacing) console.error(e && e.stack ? e.stack : e);
    const res = { ok: false, error: e && e.userFacing ? e.message : 'เกิดข้อผิดพลาดของระบบ กรุณาลองใหม่อีกครั้ง' };
    if (e && e.auth) res.auth = true;
    return res;
  }
}

/** ทำงานในนามครูที่เข้าสู่ระบบ (จาก token) */
function authed_(token, fn) {
  return api_(function () { return fn(sessionStaff_(token)); });
}

/** แปลงคำขอเป็นข้อมูลที่ส่งให้หน้าเว็บ (ไม่มี Date) */
function pub_(r) {
  return {
    id: r.id,
    name: r.name,
    position: r.position,
    date: r.date,
    timeOut: r.timeOut,
    timeBack: r.timeBack,
    place: r.place,
    reason: r.reason,
    status: r.status,
    approver: r.approver,
    returnedAt: r.returnedAt ? String(r.returnedAt).slice(11, 16) : '',
    canCancel: r.status === STATUS.PENDING,
    canReturn: canReturn_(r),
    shareUrl: r.status === STATUS.PENDING ? shareUrl_(r) : '',
    notified: r.notified || null,
  };
}

/** ข้อมูลตั้งต้นของหน้าเว็บ — มีเฉพาะข้อมูลของครูที่เข้าสู่ระบบ */
function state_(staff) {
  return {
    school: CONFIG.SCHOOL_NAME,
    me: { name: staff.name, position: staff.position, approver: isApprover_(staff), admin: staff.role === ROLE.ADMIN },
    reasons: CONFIG.REASONS,
    groupName: CONFIG.LINE_GROUP_NAME,
    today: today_(),
    tomorrow: addDays_(today_(), 1),
    now: nowTime_(),
  };
}

function apiLogin(code) {
  return api_(function () {
    const staff = loginByCode_(code);
    return { token: makeSession_(staff), state: state_(staff) };
  });
}

function apiInit(token) {
  return authed_(token, state_);
}

function apiSubmit(token, input) {
  return authed_(token, function (me) { return pub_(svcCreateRequest_(me, input || {})); });
}

function apiMine(token) {
  return authed_(token, function (me) { return svcMyRequests_(me.name, 20).map(pub_); });
}

function apiCancel(token, id) {
  return authed_(token, function (me) { return pub_(svcCancel_(me.name, String(id))); });
}

function apiReturn(token, id) {
  return authed_(token, function (me) { return pub_(svcReturn_(me.name, String(id))); });
}

/** สรุปวันนี้ของทุกคน — เฉพาะผู้อนุมัติ */
function apiToday(token) {
  return authed_(token, function (me) {
    if (!isApprover_(me)) fail_('หน้านี้สำหรับผู้บริหารเท่านั้น');
    return svcToday_().map(pub_);
  });
}
