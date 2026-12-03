/**
 * จุดเข้าของระบบ
 * - doGet  : เว็บแอปสำหรับมือถือ (เปิดจากปุ่มใน LINE ซึ่งแนบลิงก์ที่มีลายเซ็น)
 * - doPost : Webhook ของ LINE — ตอบกลับด้วย Reply API เท่านั้น จึงไม่เสียโควตาข้อความ
 */

function doGet(e) {
  const p = (e && e.parameter) || {};
  const token = verifyToken_(p.t) ? p.t : '';
  const tpl = HtmlService.createTemplateFromFile('App');
  tpl.boot = JSON.stringify({
    token: token,
    view: VIEWS_.indexOf(p.v) >= 0 ? p.v : 'new',
    school: CONFIG.SCHOOL_NAME,
  }).replace(/</g, '\\u003c');
  return tpl.evaluate()
    .setTitle('ขอออกนอกสถานที่ | ' + CONFIG.SCHOOL_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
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

  withLock_(function () {
    (body.events || []).forEach(function (ev) {
      try {
        handleEvent_(ev);
      } catch (err) {
        if (!err || !err.userFacing) console.error(err && err.stack ? err.stack : err);
        reply_(ev.replyToken, (err && err.userFacing ? 'ทำรายการไม่สำเร็จ: ' : '') + (err && err.userFacing ? err.message : 'เกิดข้อผิดพลาดของระบบ กรุณาลองใหม่'));
      }
    });
  });
  return ok_();
}

function ok_() {
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}

function handleEvent_(ev) {
  if (!ev.replyToken || (ev.deliveryContext && ev.deliveryContext.isRedelivery)) return;
  const userId = ev.source && ev.source.userId;

  if (ev.type === 'follow') {
    reply_(ev.replyToken, welcomeText_());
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
  if (/^(ไอดี|myid)$/i.test(cmd)) return reply_(token, 'LINE userId ของคุณ:\n' + userId);

  const user = findUser_(userId);
  if (!user) {
    if (ev.source.type !== 'user' && !/^(เมนู|ขอออก)/.test(cmd)) return;
    return reply_(token, notRegisteredText_());
  }

  if (/^(เมนู|menu|help|วิธีใช้|ช่วยเหลือ)$/i.test(cmd)) return reply_(token, menuMessage_(user));

  if (/^ยกเลิก$/.test(cmd)) {
    if (getSession_(userId)) {
      clearSession_(userId);
      return reply_(token, 'ยกเลิกการกรอกคำขอแล้ว');
    }
    return reply_(token, 'ไม่มีรายการที่กำลังกรอกอยู่\n(ถ้าต้องการยกเลิกคำขอที่ส่งแล้ว พิมพ์ "สถานะ")');
  }
  if (/^(ขอออก|ขออนุญาต|ขอออกนอกสถานที่|ออกนอกสถานที่)$/.test(cmd)) return reply_(token, menuMessage_(user));
  if (/^(ขอออกในแชต|กรอกในแชต)$/.test(cmd)) return startWizard_(token, userId);
  if (/^(สถานะ|ประวัติ|คำขอของฉัน)$/.test(cmd)) return replyMyRequests_(token, user);
  if (/^(กลับแล้ว|กลับถึงโรงเรียน|ถึงโรงเรียนแล้ว)$/.test(cmd)) return replyReturned_(token, svcReturn_(user, null));
  if (/^(รออนุมัติ|อนุมัติ)$/.test(cmd)) return replyPending_(token, user);
  if (/^(วันนี้|ใครออกบ้าง|สรุปวันนี้)$/.test(cmd)) return replyToday_(token, user);

  // กำลังกรอกคำขอในแชต -> ถือว่าเป็นคำตอบของขั้นตอนปัจจุบัน
  const sess = getSession_(userId);
  if (sess) return wizardText_(token, user, sess, text);

  // ในกลุ่ม ไม่ตอบข้อความทั่วไปเพื่อไม่ให้รบกวน
  if (ev.source.type !== 'user') return;
  reply_(token, menuMessage_(user));
}

function register_(token, userId, arg) {
  const parts = arg.split('|').map(function (s) { return s.trim(); });
  const name = parts[0];
  const position = parts[1] || 'ครู';
  if (!name || name.length < 3) return reply_(token, notRegisteredText_());
  const existed = !!findUser_(userId);
  const user = withLock_(function () { return saveUser_(userId, name, position); });
  reply_(token, [
    (existed ? 'แก้ไขข้อมูลเรียบร้อย' : 'ลงทะเบียนเรียบร้อย') + '\nชื่อ: ' + user.name + '\nตำแหน่ง: ' + user.position,
    menuMessage_(user),
  ]);
}

// ======================= Postback =======================

function handlePostback_(ev, userId, data, params) {
  const token = ev.replyToken;
  const user = findUser_(userId);
  if (!user) return reply_(token, notRegisteredText_());

  switch (data.a) {
    case 'startWiz':
      return startWizard_(token, userId);
    case 'wiz':
      return wizardPostback_(token, user, data, params);
    case 'confirm':
      return confirmWizard_(token, user);
    case 'cancelWiz':
      clearSession_(userId);
      return reply_(token, 'ยกเลิกการกรอกคำขอแล้ว');
    case 'approve':
    case 'reject': {
      const approve = data.a === 'approve';
      const r = svcDecide_(user, data.id, approve);
      return reply_(token, withQuickReply_(
        flex_((approve ? 'อนุมัติ ' : 'ไม่อนุมัติ ') + r.id, requestBubble_(r)),
        [msgAction_('รออนุมัติ', 'รออนุมัติ'), msgAction_('สรุปวันนี้', 'วันนี้')]
      ));
    }
    case 'cancelReq':
      svcCancel_(user, data.id);
      return reply_(token, 'ยกเลิกคำขอ ' + data.id + ' แล้ว');
    case 'return':
      return replyReturned_(token, svcReturn_(user, data.id));
    default:
      return reply_(token, 'ไม่รู้จักคำสั่งนี้');
  }
}

// ======================= การตอบกลับ =======================

function menuMessage_(user) {
  const pending = isApprover_(user) ? svcPending_(user).length : 0;
  const actions = [msgAction_('สถานะ', 'สถานะ'), msgAction_('กลับแล้ว', 'กลับแล้ว')];
  if (isApprover_(user)) actions.push(msgAction_('รออนุมัติ', 'รออนุมัติ'), msgAction_('สรุปวันนี้', 'วันนี้'));
  return withQuickReply_(flex_('เมนูระบบขอออกนอกสถานที่', menuBubble_(user, pending)), actions);
}

function replyReturned_(token, r) {
  reply_(token, 'บันทึกการกลับถึงโรงเรียนแล้ว\n' + r.id + ' เวลา ' + nowTime_() + ' น.');
}

function replyMyRequests_(token, user) {
  const mine = svcMyRequests_(user, 5);
  if (!mine.length) return reply_(token, ['ยังไม่มีคำขอ', menuMessage_(user)]);
  const bubbles = mine.map(function (r) {
    const buttons = [];
    if (r.status === STATUS.PENDING) {
      buttons.push({
        style: 'secondary',
        action: pbAction_('ยกเลิกคำขอ', buildData_({ a: 'cancelReq', id: r.id }), 'ยกเลิกคำขอ ' + r.id),
      });
    }
    if (canReturn_(r)) {
      buttons.push({
        style: 'primary',
        color: UI.BLUE,
        action: pbAction_('แจ้งกลับถึงโรงเรียน', buildData_({ a: 'return', id: r.id }), 'กลับถึงโรงเรียนแล้ว'),
      });
    }
    return requestBubble_(r, { buttons: buttons });
  });
  reply_(token, flex_('คำขอล่าสุดของคุณ', carousel_(bubbles)));
}

function replyPending_(token, user) {
  const pending = svcPending_(user);
  if (!pending.length) return reply_(token, 'ไม่มีคำขอที่รออนุมัติ');
  const shown = pending.slice(0, CONFIG.MAX_LIST);
  const bubbles = shown.map(function (r) {
    return requestBubble_(r, {
      buttons: [
        { style: 'secondary', action: pbAction_('ไม่อนุมัติ', buildData_({ a: 'reject', id: r.id }), 'ไม่อนุมัติ ' + r.id) },
        { style: 'primary', color: UI.GREEN, action: pbAction_('อนุมัติ', buildData_({ a: 'approve', id: r.id }), 'อนุมัติ ' + r.id) },
      ],
    });
  });
  const msgs = [flex_('มีคำขอรออนุมัติ ' + pending.length + ' รายการ', carousel_(bubbles))];
  if (pending.length > shown.length) {
    msgs.push('แสดง ' + shown.length + ' จาก ' + pending.length + ' รายการ ดูทั้งหมดได้ที่หน้าพิจารณาคำขอ:\n' + appLink_(user.userId, 'approve'));
  }
  reply_(token, msgs);
}

function replyToday_(token, user) {
  const list = svcToday_(user);
  const today = today_();
  if (!list.length) return reply_(token, 'สรุปวันที่ ' + thaiDate_(today) + '\nไม่มีบุคลากรขอออกนอกสถานที่');
  const out = list.filter(function (r) { return r.status === STATUS.APPROVED && !r.returnedAt; }).length;
  const lines = list.map(function (r, i) {
    let st;
    if (r.status === STATUS.PENDING) st = 'รออนุมัติ';
    else if (r.returnedAt) st = 'กลับแล้ว ' + r.returnedAt.slice(11) + ' น.';
    else st = 'อยู่นอกโรงเรียน';
    return (i + 1) + '. ' + r.name + ' — ' + st + '\n   ' + r.timeOut + '–' + r.timeBack + ' น. · ' + r.place;
  });
  reply_(token, 'สรุปการออกนอกสถานที่ ' + thaiDate_(today) +
    '\nทั้งหมด ' + list.length + ' รายการ · ยังไม่กลับ ' + out + ' คน\n\n' + lines.join('\n'));
}

function welcomeText_() {
  return 'สวัสดีครับ ระบบบันทึกการขอออกนอกสถานที่ ' + CONFIG.SCHOOL_NAME + '\n\n' + notRegisteredText_();
}

function notRegisteredText_() {
  return 'เริ่มใช้งานโดยลงทะเบียน พิมพ์:\nลงทะเบียน ชื่อ นามสกุล | ตำแหน่ง\n\nตัวอย่าง\nลงทะเบียน สมชาย ใจดี | ครู';
}
