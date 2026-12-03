/**
 * ขั้นตอนกรอกคำขอแบบถาม-ตอบทีละข้อ (ทุกขั้นเป็น reply)
 * สถานะการกรอกเก็บใน CacheService ตามเวลา CONFIG.SESSION_TTL_SEC
 */

const STEPS = ['place', 'reason', 'date', 'timeOut', 'timeBack', 'confirm'];

function getSession_(userId) {
  const raw = CacheService.getScriptCache().get('sess_' + userId);
  return raw ? JSON.parse(raw) : null;
}

function saveSession_(userId, sess) {
  CacheService.getScriptCache().put('sess_' + userId, JSON.stringify(sess), CONFIG.SESSION_TTL_SEC);
}

function clearSession_(userId) {
  CacheService.getScriptCache().remove('sess_' + userId);
}

function startWizard_(token, userId) {
  const sess = { step: 'place' };
  saveSession_(userId, sess);
  askStep_(token, userId, sess, 'เริ่มกรอกคำขอออกนอกสถานที่ (พิมพ์ "ยกเลิก" เพื่อออกได้ทุกเมื่อ)');
}

function cancelAction_() {
  return pbAction_('ยกเลิก', 'a=cancelWiz', 'ยกเลิก');
}

/** ถามคำถามของขั้นตอนปัจจุบัน (prefix = ข้อความนำ เช่น แจ้งข้อผิดพลาด) */
function askStep_(token, userId, sess, prefix) {
  const msgs = [];
  if (prefix) msgs.push(prefix);
  const today = today_();

  switch (sess.step) {
    case 'place':
      msgs.push(withQuickReply_('ขั้นที่ 1/5 · ไปที่ไหน? (พิมพ์ชื่อสถานที่)\nเช่น สพป.เขต 1, ธนาคารกรุงไทย สาขา...', [cancelAction_()]));
      break;
    case 'reason':
      msgs.push(withQuickReply_('ขั้นที่ 2/5 · ภารกิจ/เหตุผล? (เลือกหรือพิมพ์เอง)',
        CONFIG.REASONS.map(function (r) { return msgAction_(r, r); }).concat([cancelAction_()])));
      break;
    case 'date':
      msgs.push(withQuickReply_('ขั้นที่ 3/5 · ออกวันไหน?', [
        pbAction_('วันนี้', buildData_({ a: 'wiz', f: 'date', v: today }), 'วันนี้'),
        pbAction_('พรุ่งนี้', buildData_({ a: 'wiz', f: 'date', v: addDays_(today, 1) }), 'พรุ่งนี้'),
        dtAction_('เลือกวันที่', buildData_({ a: 'wiz', f: 'date' }), 'date', { initial: today, min: today }),
        cancelAction_(),
      ]));
      break;
    case 'timeOut':
      msgs.push(withQuickReply_('ขั้นที่ 4/5 · ออกจากโรงเรียนเวลาเท่าไร?\nกดเลือก หรือพิมพ์ เช่น 13:00', [
        dtAction_('เลือกเวลาออก', buildData_({ a: 'wiz', f: 'timeOut' }), 'time', { initial: roundTime_(nowTime_()) }),
        cancelAction_(),
      ]));
      break;
    case 'timeBack':
      msgs.push(withQuickReply_('ขั้นที่ 5/5 · กำหนดกลับถึงโรงเรียนเวลาเท่าไร?\nกดเลือก หรือพิมพ์ เช่น 15:30', [
        dtAction_('เลือกเวลากลับ', buildData_({ a: 'wiz', f: 'timeBack' }), 'time', { initial: sess.timeOut, min: sess.timeOut }),
        msgAction_('16:30 น.', '16:30'),
        cancelAction_(),
      ]));
      break;
    case 'confirm': {
      const user = findUser_(userId);
      const draft = Object.assign({ name: user.name, position: user.position }, sess);
      msgs.push(flex_('ตรวจสอบคำขอก่อนส่ง', requestBubble_(draft, {
        title: 'ตรวจสอบก่อนส่งคำขอ',
        buttons: [
          { style: 'secondary', action: pbAction_('ยกเลิก', 'a=cancelWiz', 'ยกเลิก') },
          { style: 'primary', color: '#16A34A', action: pbAction_('ยืนยันส่งคำขอ', 'a=confirm', 'ยืนยันส่งคำขอ') },
        ],
      })));
      break;
    }
  }
  reply_(token, msgs);
}

/** ผู้ใช้พิมพ์ข้อความระหว่างกรอก */
function wizardText_(token, user, sess, text) {
  const v = text.trim();
  switch (sess.step) {
    case 'place':
    case 'reason':
      return setField_(token, user, sess, sess.step, v);
    case 'date':
      if (v === 'วันนี้') return setField_(token, user, sess, 'date', today_());
      if (v === 'พรุ่งนี้') return setField_(token, user, sess, 'date', addDays_(today_(), 1));
      return askStep_(token, user.userId, sess, 'กรุณากดปุ่มเลือกวันที่ด้านล่าง');
    case 'timeOut':
    case 'timeBack': {
      const t = parseTime_(v);
      if (!t) return askStep_(token, user.userId, sess, 'รูปแบบเวลาไม่ถูกต้อง กรุณาพิมพ์ เช่น 13:00');
      return setField_(token, user, sess, sess.step, t);
    }
    case 'confirm':
      return askStep_(token, user.userId, sess, 'กรุณากด "ยืนยันส่งคำขอ" หรือ "ยกเลิก"');
  }
}

/** ผู้ใช้กดปุ่ม/เลือกวันเวลา */
function wizardPostback_(token, user, data, params) {
  const sess = getSession_(user.userId);
  if (!sess) return reply_(token, 'หมดเวลากรอกคำขอแล้ว กรุณาพิมพ์ "ขอออก" เพื่อเริ่มใหม่');
  const value = data.v || params.date || params.time || '';
  if (data.f !== sess.step) return askStep_(token, user.userId, sess, 'ปุ่มนี้ใช้ไม่ได้แล้ว กรุณาตอบคำถามล่าสุด');
  setField_(token, user, sess, data.f, value);
}

function setField_(token, user, sess, field, value) {
  const err = validateField_(sess, field, value);
  if (err) return askStep_(token, user.userId, sess, 'กรุณาแก้ไข: ' + err);
  sess[field] = value;
  sess.step = STEPS[STEPS.indexOf(field) + 1];
  saveSession_(user.userId, sess);
  askStep_(token, user.userId, sess);
}

function validateField_(sess, field, value) {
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
      if (sess.date === today_() && value < addMinutes_(nowTime_(), -60)) return 'เวลาออกผ่านมานานแล้ว กรุณาตรวจสอบ';
      break;
    case 'timeBack':
      if (value <= sess.timeOut) return 'เวลากลับต้องหลังเวลาออก (' + sess.timeOut + ' น.)';
      break;
  }
  return null;
}

function confirmWizard_(token, user) {
  const sess = getSession_(user.userId);
  if (!sess || sess.step !== 'confirm') return reply_(token, 'ไม่พบคำขอที่รอยืนยัน กรุณาพิมพ์ "ขอออก" เพื่อเริ่มใหม่');
  const req = svcCreateRequest_(user, sess);
  clearSession_(user.userId);
  reply_(token, [
    flex_('ส่งคำขอ ' + req.id + ' แล้ว', requestBubble_(req, { title: 'ส่งคำขอเรียบร้อย' })),
    withQuickReply_('ระบบบันทึกคำขอแล้ว รอผู้บริหารพิจารณา\nพิมพ์ "สถานะ" เพื่อตรวจสอบผลการอนุมัติ',
      [msgAction_('สถานะ', 'สถานะ')]),
  ]);
}

function addMinutes_(hhmm, n) {
  const p = hhmm.split(':').map(Number);
  const t = Math.min(Math.max(p[0] * 60 + p[1] + n, 0), 23 * 60 + 59);
  return pad2_(Math.floor(t / 60)) + ':' + pad2_(t % 60);
}

/** ปัดเวลาขึ้นเป็นช่วง 15 นาที เพื่อเป็นค่าเริ่มต้นของตัวเลือกเวลา */
function roundTime_(hhmm) {
  const p = hhmm.split(':').map(Number);
  const t = Math.min(Math.ceil((p[0] * 60 + p[1]) / 15) * 15, 23 * 60 + 45);
  return pad2_(Math.floor(t / 60)) + ':' + pad2_(t % 60);
}
