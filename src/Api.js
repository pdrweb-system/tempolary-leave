/**
 * ฟังก์ชันที่หน้าเว็บเรียกผ่าน google.script.run
 * ทุกฟังก์ชันคืน { ok, data } หรือ { ok:false, error }
 */

function api_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    if (!e || !e.userFacing) console.error(e && e.stack ? e.stack : e);
    return { ok: false, error: e && e.userFacing ? e.message : 'เกิดข้อผิดพลาดของระบบ กรุณาลองใหม่อีกครั้ง' };
  }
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
  };
}

function apiInit() {
  return api_(function () {
    return {
      staff: allStaff_().map(function (u) { return { name: u.name, position: u.position }; }),
      reasons: CONFIG.REASONS,
      groupName: CONFIG.LINE_GROUP_NAME,
      today: today_(),
      tomorrow: addDays_(today_(), 1),
      now: nowTime_(),
    };
  });
}

function apiSubmit(input) {
  return api_(function () { return pub_(svcCreateRequest_(input || {})); });
}

function apiMine(name) {
  return api_(function () { return svcMyRequests_(name, 20).map(pub_); });
}

function apiCancel(name, id) {
  return api_(function () { return pub_(svcCancel_(name, String(id))); });
}

function apiReturn(name, id) {
  return api_(function () { return pub_(svcReturn_(name, String(id))); });
}

function apiToday() {
  return api_(function () { return svcToday_().map(pub_); });
}
