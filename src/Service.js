/**
 * ตรรกะหลักของระบบ (หน้าเว็บและบอตเรียกใช้ร่วมกัน)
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

function validateField_(d, field, value) {
  if (!value) return 'กรุณาระบุข้อมูล';
  switch (field) {
    case 'place':
    case 'reason':
      if (value.length > 200) return 'ข้อความยาวเกินไป (ไม่เกิน 200 ตัวอักษร)';
      break;
    case 'date':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'วันที่ไม่ถูกต้อง';
      if (value < today_()) return 'ไม่สามารถขอย้อนหลังได้';
      break;
    case 'timeOut':
      if (d.date === today_() && value < addMinutes_(nowTime_(), -60)) return 'เวลาออกผ่านมานานแล้ว กรุณาตรวจสอบ';
      break;
    case 'timeBack':
      if (value <= d.timeOut) return 'ต้องหลังเวลาออก (' + d.timeOut + ' น.)';
      break;
  }
  return null;
}

function svcCreateRequest_(staff, input) {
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
  const r = withLock_(function () { return createRequest_(staff, d); });
  // แจ้งเข้ากลุ่ม LINE ที่แอดมินเลือกไว้ (ถ้าล้มเหลว คำขอยังบันทึกแล้ว ผู้ขอแจ้งเองด้วยปุ่มแชร์ได้)
  try {
    r.notified = notifyGroups_(r);
  } catch (e) {
    console.error(e && e.stack ? e.stack : e);
    r.notified = { sent: [], failed: [{ name: 'LINE', error: 'ส่งแจ้งเตือนไม่สำเร็จ' }] };
  }
  return r;
}

function ownRequest_(name, id) {
  const r = findRequest_(id);
  if (!r || r.name !== String(name || '').trim()) fail_('ไม่พบคำขอ ' + id);
  return r;
}

function svcCancel_(name, id) {
  return withLock_(function () {
    const r = ownRequest_(name, id);
    if (r.status !== STATUS.PENDING) fail_('คำขอ ' + id + ' อยู่ในสถานะ "' + r.status + '" ยกเลิกไม่ได้');
    return updateRequest_(r, { status: STATUS.CANCELLED, note: 'ผู้ขอยกเลิกเมื่อ ' + nowText_() });
  });
}

function svcReturn_(name, id) {
  return withLock_(function () {
    const r = ownRequest_(name, id);
    if (!canReturn_(r)) fail_('คำขอ ' + id + ' ไม่อยู่ในสถานะที่แจ้งกลับได้');
    return updateRequest_(r, { returnedAt: nowText_() });
  });
}

/** approver = แถวใน Users ที่ผูก LINE userId และมีสิทธิ์อนุมัติ */
function svcDecide_(approver, id, approve) {
  if (!isApprover_(approver)) fail_('คุณไม่มีสิทธิ์อนุมัติ');
  return withLock_(function () {
    const r = findRequest_(id);
    if (!r) fail_('ไม่พบคำขอ ' + id);
    if (r.status !== STATUS.PENDING) {
      fail_('คำขอ ' + id + ' ถูกดำเนินการแล้ว: ' + r.status + (r.approver ? ' โดย ' + r.approver : ''));
    }
    if (r.name === approver.name && approver.role !== ROLE.ADMIN) fail_('ไม่สามารถพิจารณาคำขอของตนเองได้');
    return updateRequest_(r, {
      status: approve ? STATUS.APPROVED : STATUS.REJECTED,
      approver: approver.name,
      approvedAt: new Date(),
    });
  });
}

function svcMyRequests_(name, limit) {
  const n = String(name || '').trim();
  return allRequests_()
    .filter(function (r) { return r.name === n; })
    .reverse()
    .slice(0, limit || 20);
}

function svcToday_() {
  const today = today_();
  return allRequests_()
    .filter(function (r) { return r.date === today && (r.status === STATUS.APPROVED || r.status === STATUS.PENDING); })
    .sort(function (a, b) { return a.timeOut.localeCompare(b.timeOut); });
}

function canReturn_(r) {
  return r.status === STATUS.APPROVED && !r.returnedAt && r.date <= today_();
}

function addMinutes_(hhmm, n) {
  const p = hhmm.split(':').map(Number);
  const t = Math.min(Math.max(p[0] * 60 + p[1] + n, 0), 23 * 60 + 59);
  return pad2_(Math.floor(t / 60)) + ':' + pad2_(t % 60);
}

/** ข้อความที่ผู้ขอส่งเข้ากลุ่ม LINE — บอตจะจับรหัสคำขอแล้วตอบเป็น Flex */
function shareText_(r) {
  return 'ขออนุญาตออกนอกสถานที่\n' +
    r.name + ' · ' + thaiDate_(r.date) + ' ' + r.timeOut + '–' + r.timeBack + ' น.\n' +
    'ไป ' + r.place + '\n' +
    'รหัส ' + r.id;
}

function shareUrl_(r) {
  return 'https://line.me/R/share?text=' + encodeURIComponent(shareText_(r));
}
