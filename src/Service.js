/**
 * ตรรกะหลักของระบบ ใช้ร่วมกันระหว่างแชต LINE และเว็บแอป
 * ข้อผิดพลาดที่แสดงให้ผู้ใช้เห็นได้ ใช้ fail_() (มี userFacing = true)
 */

var LOCK_DEPTH_ = 0;

function fail_(msg) {
  const e = new Error(msg);
  e.userFacing = true;
  throw e;
}

/** ทำงานภายใต้ script lock (ซ้อนกันได้) เพื่อกันการเขียนชีตพร้อมกัน */
function withLock_(fn) {
  if (LOCK_DEPTH_ > 0) return fn();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  LOCK_DEPTH_++;
  try {
    return fn();
  } finally {
    LOCK_DEPTH_--;
    lock.releaseLock();
  }
}

function svcCreateRequest_(user, input) {
  const d = {
    place: String(input.place || '').trim(),
    reason: String(input.reason || '').trim(),
    date: String(input.date || '').trim(),
    timeOut: parseTime_(String(input.timeOut || '')) || '',
    timeBack: parseTime_(String(input.timeBack || '')) || '',
  };
  const labels = { place: 'สถานที่', reason: 'ภารกิจ', date: 'วันที่', timeOut: 'เวลาออก', timeBack: 'เวลากลับ' };
  Object.keys(labels).forEach(function (f) {
    const err = validateField_(d, f, d[f]);
    if (err) fail_(labels[f] + ': ' + err);
  });
  return withLock_(function () { return createRequest_(user, d); });
}

function svcCancel_(user, id) {
  return withLock_(function () {
    const r = findRequest_(id);
    if (!r || r.userId !== user.userId) fail_('ไม่พบคำขอ ' + id);
    if (r.status !== STATUS.PENDING) fail_('คำขอ ' + id + ' อยู่ในสถานะ "' + r.status + '" ยกเลิกไม่ได้');
    return updateRequest_(r, { status: STATUS.CANCELLED, note: 'ผู้ขอยกเลิกเมื่อ ' + nowText_() });
  });
}

/** บันทึกเวลากลับ (id ว่าง = คำขอที่อนุมัติล่าสุดที่ยังไม่แจ้งกลับ) */
function svcReturn_(user, id) {
  return withLock_(function () {
    const today = today_();
    const list = allRequests_().filter(function (r) {
      return r.userId === user.userId && r.status === STATUS.APPROVED && !r.returnedAt &&
        (id ? r.id === id : r.date <= today);
    });
    const r = list[list.length - 1];
    if (!r) fail_(id ? 'คำขอ ' + id + ' ไม่อยู่ในสถานะที่แจ้งกลับได้' : 'ไม่พบคำขอที่อนุมัติแล้วและยังไม่ได้แจ้งกลับ');
    return updateRequest_(r, { returnedAt: nowText_() });
  });
}

function svcDecide_(user, id, approve) {
  if (!isApprover_(user)) fail_('คุณไม่มีสิทธิ์อนุมัติ');
  return withLock_(function () {
    const r = findRequest_(id);
    if (!r) fail_('ไม่พบคำขอ ' + id);
    if (r.status !== STATUS.PENDING) {
      fail_('คำขอ ' + id + ' ถูกดำเนินการแล้ว: ' + r.status + (r.approver ? ' โดย ' + r.approver : ''));
    }
    if (r.userId === user.userId && user.role !== ROLE.ADMIN) fail_('ไม่สามารถพิจารณาคำขอของตนเองได้');
    return updateRequest_(r, {
      status: approve ? STATUS.APPROVED : STATUS.REJECTED,
      approver: user.name,
      approvedAt: new Date(),
    });
  });
}

function svcMyRequests_(user, limit) {
  return allRequests_()
    .filter(function (r) { return r.userId === user.userId; })
    .reverse()
    .slice(0, limit || 20);
}

function svcPending_(user) {
  if (!isApprover_(user)) fail_('คำสั่งนี้สำหรับผู้มีสิทธิ์อนุมัติเท่านั้น');
  return allRequests_()
    .filter(function (r) { return r.status === STATUS.PENDING; })
    .sort(function (a, b) { return (a.date + a.timeOut).localeCompare(b.date + b.timeOut); });
}

function svcToday_(user) {
  if (!isApprover_(user)) fail_('คำสั่งนี้สำหรับผู้มีสิทธิ์อนุมัติเท่านั้น');
  const today = today_();
  return allRequests_()
    .filter(function (r) { return r.date === today && (r.status === STATUS.APPROVED || r.status === STATUS.PENDING); })
    .sort(function (a, b) { return a.timeOut.localeCompare(b.timeOut); });
}

/** แจ้งกลับได้หรือไม่ */
function canReturn_(r) {
  return r.status === STATUS.APPROVED && !r.returnedAt && r.date <= today_();
}
