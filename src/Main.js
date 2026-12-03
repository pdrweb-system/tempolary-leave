/**
 * Webhook ของ LINE OA — Deploy เป็น Web app แล้วนำ URL (/exec) ไปใส่ใน LINE Developers > Messaging API > Webhook URL
 * ทุกการแจ้งเตือนใช้ Reply API (ตอบกลับเมื่อผู้ใช้ส่งข้อความ/กดปุ่ม) จึงไม่เสียโควตาข้อความ
 */

function doGet() {
  return ContentService.createTextOutput('ระบบบันทึกการขอออกนอกสถานที่ ' + CONFIG.SCHOOL_NAME + ' ทำงานปกติ');
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return ok_();
  }

  // Apps Script อ่าน header X-Line-Signature ไม่ได้ จึงตรวจ destination แทน (ถ้าตั้งค่าไว้)
  const botId = getProp_('LINE_BOT_USER_ID');
  if (botId && body.destination !== botId) return ok_();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    (body.events || []).forEach(function (ev) {
      try {
        handleEvent_(ev);
      } catch (err) {
        console.error(err && err.stack ? err.stack : err);
        reply_(ev.replyToken, '⚠️ เกิดข้อผิดพลาด: ' + (err && err.message ? err.message : err));
      }
    });
  } finally {
    lock.releaseLock();
  }
  return ok_();
}

function ok_() {
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}

function handleEvent_(ev) {
  if (!ev.replyToken || (ev.deliveryContext && ev.deliveryContext.isRedelivery)) return;
  const userId = ev.source && ev.source.userId;

  if (ev.type === 'follow') {
    reply_(ev.replyToken, [welcomeText_(), helpMessage_(null)]);
    return;
  }
  if (!userId) return;

  if (ev.type === 'message' && ev.message.type === 'text') {
    handleText_(ev, userId, ev.message.text.trim());
  } else if (ev.type === 'postback') {
    handlePostback_(ev, userId, parseData_(ev.postback.data), ev.postback.params || {});
  }
}

// ======================= ข้อความ (text) =======================

function handleText_(ev, userId, text) {
  const token = ev.replyToken;
  const cmd = text.replace(/\s+/g, ' ');

  // ลงทะเบียน ชื่อ-สกุล | ตำแหน่ง
  const reg = /^ลงทะเบียน\s*(.*)$/.exec(cmd);
  if (reg) return register_(token, userId, reg[1]);

  if (/^(เมนู|help|วิธีใช้|ช่วยเหลือ)$/i.test(cmd)) return reply_(token, helpMessage_(findUser_(userId)));
  if (/^(ไอดี|myid)$/i.test(cmd)) return reply_(token, 'LINE userId ของคุณ:\n' + userId);

  const user = findUser_(userId);
  if (!user) {
    return reply_(token, 'คุณยังไม่ได้ลงทะเบียน\nพิมพ์: ลงทะเบียน ชื่อ นามสกุล | ตำแหน่ง\nเช่น ลงทะเบียน สมชาย ใจดี | ครู');
  }

  if (/^ยกเลิก$/.test(cmd)) {
    if (getSession_(userId)) {
      clearSession_(userId);
      return reply_(token, '❌ ยกเลิกการกรอกคำขอแล้ว');
    }
    return reply_(token, 'ไม่มีรายการที่กำลังกรอกอยู่\n(ถ้าต้องการยกเลิกคำขอที่ส่งแล้ว พิมพ์ "สถานะ" แล้วกดปุ่มยกเลิก)');
  }
  if (/^(ขอออก|ขออนุญาต|ขอออกนอกสถานที่|ออกนอกสถานที่)$/.test(cmd)) return startWizard_(token, userId);
  if (/^(สถานะ|ประวัติ|คำขอของฉัน)$/.test(cmd)) return replyMyRequests_(token, user);
  if (/^(กลับแล้ว|กลับถึงโรงเรียน|ถึงโรงเรียนแล้ว)$/.test(cmd)) return markReturned_(token, user, null);
  if (/^(รออนุมัติ|อนุมัติ)$/.test(cmd)) return replyPending_(token, user);
  if (/^(วันนี้|ใครออกบ้าง|สรุปวันนี้)$/.test(cmd)) return replyToday_(token, user);

  // กำลังกรอกคำขอ -> ถือว่าเป็นคำตอบของขั้นตอนปัจจุบัน
  const sess = getSession_(userId);
  if (sess) return wizardText_(token, user, sess, text);

  // ในกลุ่ม ไม่ตอบข้อความทั่วไปเพื่อไม่ให้รบกวน
  if (ev.source.type !== 'user') return;
  reply_(token, helpMessage_(user));
}

function register_(token, userId, arg) {
  const parts = arg.split('|').map(function (s) { return s.trim(); });
  const name = parts[0];
  const position = parts[1] || 'ครู';
  if (!name || name.length < 3) {
    return reply_(token, 'กรุณาระบุชื่อ-สกุล\nพิมพ์: ลงทะเบียน ชื่อ นามสกุล | ตำแหน่ง\nเช่น ลงทะเบียน สมชาย ใจดี | ครู');
  }
  const existed = !!findUser_(userId);
  const user = saveUser_(userId, name, position);
  reply_(token, [
    (existed ? '✏️ แก้ไขข้อมูลเรียบร้อย' : '✅ ลงทะเบียนเรียบร้อย') + '\nชื่อ: ' + user.name + '\nตำแหน่ง: ' + user.position + '\nสิทธิ์: ' + user.role,
    helpMessage_(user),
  ]);
}

// ======================= Postback =======================

function handlePostback_(ev, userId, data, params) {
  const token = ev.replyToken;
  const user = findUser_(userId);
  if (!user) return reply_(token, 'คุณยังไม่ได้ลงทะเบียน พิมพ์: ลงทะเบียน ชื่อ นามสกุล | ตำแหน่ง');

  switch (data.a) {
    case 'wiz':
      return wizardPostback_(token, user, data, params);
    case 'confirm':
      return confirmWizard_(token, user);
    case 'cancelWiz':
      clearSession_(userId);
      return reply_(token, '❌ ยกเลิกการกรอกคำขอแล้ว');
    case 'approve':
    case 'reject':
      return decide_(token, user, data.id, data.a === 'approve');
    case 'cancelReq':
      return cancelRequest_(token, user, data.id);
    case 'return':
      return markReturned_(token, user, data.id);
    default:
      return reply_(token, 'ไม่รู้จักคำสั่งนี้');
  }
}

// ======================= คำขอของฉัน =======================

function replyMyRequests_(token, user) {
  const mine = allRequests_()
    .filter(function (r) { return r.userId === user.userId; })
    .reverse()
    .slice(0, 5);
  if (!mine.length) {
    return reply_(token, withQuickReply_('ยังไม่มีคำขอ', [msgAction_('📝 ขอออกนอกสถานที่', 'ขอออก')]));
  }
  const bubbles = mine.map(function (r) {
    const buttons = [];
    if (r.status === STATUS.PENDING) {
      buttons.push({
        style: 'secondary',
        action: pbAction_('ยกเลิกคำขอ', buildData_({ a: 'cancelReq', id: r.id }), 'ยกเลิกคำขอ ' + r.id),
      });
    }
    if (r.status === STATUS.APPROVED && !r.returnedAt && r.date <= today_()) {
      buttons.push({
        style: 'primary',
        color: '#2563EB',
        action: pbAction_('แจ้งกลับถึงโรงเรียน', buildData_({ a: 'return', id: r.id }), 'กลับถึงโรงเรียนแล้ว'),
      });
    }
    return requestBubble_(r, { buttons: buttons });
  });
  reply_(token, flex_('คำขอล่าสุดของคุณ', carousel_(bubbles)));
}

function cancelRequest_(token, user, id) {
  const r = findRequest_(id);
  if (!r || r.userId !== user.userId) return reply_(token, 'ไม่พบคำขอ ' + id);
  if (r.status !== STATUS.PENDING) return reply_(token, 'คำขอ ' + id + ' อยู่ในสถานะ "' + r.status + '" ยกเลิกไม่ได้');
  updateRequest_(r, { status: STATUS.CANCELLED, note: 'ผู้ขอยกเลิกเมื่อ ' + nowText_() });
  reply_(token, '❌ ยกเลิกคำขอ ' + id + ' แล้ว');
}

/** บันทึกเวลากลับถึงโรงเรียน (id = null คือคำขอที่อนุมัติล่าสุดที่ยังไม่กลับ) */
function markReturned_(token, user, id) {
  const today = today_();
  const candidates = allRequests_().filter(function (r) {
    return r.userId === user.userId && r.status === STATUS.APPROVED && !r.returnedAt &&
      (id ? r.id === id : r.date <= today);
  });
  const r = candidates[candidates.length - 1];
  if (!r) return reply_(token, id ? 'คำขอ ' + id + ' ไม่อยู่ในสถานะที่แจ้งกลับได้' : 'ไม่พบคำขอที่อนุมัติแล้วและยังไม่ได้แจ้งกลับ');
  updateRequest_(r, { returnedAt: nowText_() });
  reply_(token, '🏫 บันทึกการกลับถึงโรงเรียนแล้ว\n' + r.id + ' เวลา ' + nowTime_() + ' น.');
}

// ======================= ผู้อนุมัติ =======================

function replyPending_(token, user) {
  if (!isApprover_(user)) return reply_(token, 'คำสั่งนี้สำหรับผู้มีสิทธิ์อนุมัติเท่านั้น');
  const pending = allRequests_()
    .filter(function (r) { return r.status === STATUS.PENDING; })
    .sort(function (a, b) { return (a.date + a.timeOut).localeCompare(b.date + b.timeOut); });
  if (!pending.length) return reply_(token, '✅ ไม่มีคำขอที่รออนุมัติ');

  const shown = pending.slice(0, CONFIG.MAX_LIST);
  const bubbles = shown.map(function (r) {
    return requestBubble_(r, {
      buttons: [
        { style: 'primary', color: '#16A34A', action: pbAction_('อนุมัติ', buildData_({ a: 'approve', id: r.id }), 'อนุมัติ ' + r.id) },
        { style: 'primary', color: '#DC2626', action: pbAction_('ไม่อนุมัติ', buildData_({ a: 'reject', id: r.id }), 'ไม่อนุมัติ ' + r.id) },
      ],
    });
  });
  const msgs = [flex_('มีคำขอรออนุมัติ ' + pending.length + ' รายการ', carousel_(bubbles))];
  if (pending.length > shown.length) {
    msgs.push('แสดง ' + shown.length + ' จาก ' + pending.length + ' รายการ พิมพ์ "รออนุมัติ" อีกครั้งหลังพิจารณาเพื่อดูรายการถัดไป');
  }
  reply_(token, msgs);
}

function decide_(token, user, id, approve) {
  if (!isApprover_(user)) return reply_(token, 'คุณไม่มีสิทธิ์อนุมัติ');
  const r = findRequest_(id);
  if (!r) return reply_(token, 'ไม่พบคำขอ ' + id);
  if (r.status !== STATUS.PENDING) {
    return reply_(token, 'คำขอ ' + id + ' ถูกดำเนินการแล้ว: ' + r.status + (r.approver ? ' โดย ' + r.approver : ''));
  }
  if (r.userId === user.userId && user.role !== ROLE.ADMIN) {
    return reply_(token, 'ไม่สามารถพิจารณาคำขอของตนเองได้');
  }
  updateRequest_(r, {
    status: approve ? STATUS.APPROVED : STATUS.REJECTED,
    approver: user.name,
    approvedAt: new Date(),
  });
  reply_(token, withQuickReply_(
    flex_((approve ? 'อนุมัติ ' : 'ไม่อนุมัติ ') + r.id, requestBubble_(r, { title: approve ? '✅ อนุมัติแล้ว' : '⛔ ไม่อนุมัติ' })),
    [msgAction_('📋 รออนุมัติ', 'รออนุมัติ'), msgAction_('📊 สรุปวันนี้', 'วันนี้')]
  ));
}

function replyToday_(token, user) {
  if (!isApprover_(user)) return reply_(token, 'คำสั่งนี้สำหรับผู้มีสิทธิ์อนุมัติเท่านั้น');
  const today = today_();
  const list = allRequests_()
    .filter(function (r) { return r.date === today && (r.status === STATUS.APPROVED || r.status === STATUS.PENDING); })
    .sort(function (a, b) { return a.timeOut.localeCompare(b.timeOut); });
  if (!list.length) return reply_(token, '📊 วันที่ ' + thaiDate_(today) + '\nไม่มีบุคลากรขอออกนอกสถานที่');

  const out = list.filter(function (r) { return r.status === STATUS.APPROVED && !r.returnedAt; }).length;
  const lines = list.map(function (r, i) {
    let st;
    if (r.status === STATUS.PENDING) st = '⏳ รออนุมัติ';
    else if (r.returnedAt) st = '🏫 กลับแล้ว ' + r.returnedAt.slice(11);
    else st = '🚗 อยู่นอกโรงเรียน';
    return (i + 1) + '. ' + r.name + '\n   ' + r.timeOut + '-' + r.timeBack + ' น. • ' + r.place + '\n   ' + st;
  });
  reply_(token, '📊 สรุปการออกนอกสถานที่ ' + thaiDate_(today) +
    '\nทั้งหมด ' + list.length + ' รายการ • ยังไม่กลับ ' + out + ' คน\n\n' + lines.join('\n'));
}

// ======================= ข้อความช่วยเหลือ =======================

function welcomeText_() {
  return 'สวัสดีครับ 🙏 ระบบบันทึกการขอออกนอกสถานที่ ' + CONFIG.SCHOOL_NAME +
    '\n\nเริ่มต้นใช้งานโดยพิมพ์:\nลงทะเบียน ชื่อ นามสกุล | ตำแหน่ง\nเช่น ลงทะเบียน สมชาย ใจดี | ครู';
}

function helpMessage_(user) {
  let text = '📖 คำสั่งที่ใช้ได้\n' +
    '• ขอออก — ยื่นคำขอออกนอกสถานที่\n' +
    '• สถานะ — ดูคำขอล่าสุด / ยกเลิกคำขอ\n' +
    '• กลับแล้ว — แจ้งกลับถึงโรงเรียน\n' +
    '• ลงทะเบียน ชื่อ | ตำแหน่ง — ลงทะเบียน/แก้ไขข้อมูล';
  const actions = [msgAction_('📝 ขอออก', 'ขอออก'), msgAction_('📄 สถานะ', 'สถานะ'), msgAction_('🏫 กลับแล้ว', 'กลับแล้ว')];
  if (isApprover_(user)) {
    text += '\n\n👔 สำหรับผู้อนุมัติ\n• รออนุมัติ — ดูและพิจารณาคำขอ\n• วันนี้ — สรุปใครออกนอกโรงเรียนวันนี้';
    actions.push(msgAction_('📋 รออนุมัติ', 'รออนุมัติ'), msgAction_('📊 วันนี้', 'วันนี้'));
  }
  return user ? withQuickReply_(text, actions) : text;
}
