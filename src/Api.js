/**
 * ฟังก์ชันที่หน้าเว็บเรียกผ่าน google.script.run
 * ทุกฟังก์ชันรับ token และคืน { ok, data } หรือ { ok:false, error }
 */

const VIEWS_ = ['new', 'mine', 'approve', 'today'];

function api_(token, fn) {
  try {
    const userId = verifyToken_(token);
    if (!userId) fail_('ลิงก์หมดอายุหรือไม่ถูกต้อง กรุณาพิมพ์ "เมนู" ใน LINE เพื่อรับลิงก์ใหม่');
    const user = findUser_(userId);
    if (!user) fail_('ไม่พบข้อมูลผู้ใช้ กรุณาลงทะเบียนใน LINE ก่อน');
    return { ok: true, data: fn(user) };
  } catch (e) {
    if (!e || !e.userFacing) console.error(e && e.stack ? e.stack : e);
    return { ok: false, error: e && e.userFacing ? e.message : 'เกิดข้อผิดพลาดของระบบ กรุณาลองใหม่อีกครั้ง' };
  }
}

/** แปลงคำขอเป็นข้อมูลที่ส่งให้หน้าเว็บ (ไม่มี Date และไม่มี LINE userId) */
function pub_(r) {
  return {
    id: r.id,
    name: r.name,
    position: r.position,
    date: r.date,
    dateText: thaiDate_(r.date),
    timeOut: r.timeOut,
    timeBack: r.timeBack,
    place: r.place,
    reason: r.reason,
    status: r.status,
    approver: r.approver,
    returnedAt: r.returnedAt ? String(r.returnedAt).slice(11, 16) : '',
    canCancel: r.status === STATUS.PENDING,
    canReturn: canReturn_(r),
  };
}

function state_(user) {
  const approver = isApprover_(user);
  return {
    user: { name: user.name, position: user.position, role: user.role, approver: approver },
    today: today_(),
    tomorrow: addDays_(today_(), 1),
    now: nowTime_(),
    reasons: CONFIG.REASONS,
    mine: svcMyRequests_(user, 20).map(pub_),
    pending: approver ? svcPending_(user).map(pub_) : [],
    todayList: approver ? svcToday_(user).map(pub_) : [],
  };
}

function apiState(token) {
  return api_(token, state_);
}

function apiSubmit(token, input) {
  return api_(token, function (user) {
    const r = svcCreateRequest_(user, input || {});
    return { request: pub_(r), state: state_(user) };
  });
}

function apiCancel(token, id) {
  return api_(token, function (user) {
    svcCancel_(user, String(id));
    return { state: state_(user) };
  });
}

function apiReturn(token, id) {
  return api_(token, function (user) {
    svcReturn_(user, String(id));
    return { state: state_(user) };
  });
}

function apiDecide(token, id, approve) {
  return api_(token, function (user) {
    const r = svcDecide_(user, String(id), approve === true);
    return { request: pub_(r), state: state_(user) };
  });
}
