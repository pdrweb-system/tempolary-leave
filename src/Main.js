/**
 * จุดเข้าของระบบ
 * - หน้าเว็บอยู่ที่ GitHub Pages (index.html ในรากของ repo) และเรียก API ผ่าน doPost
 * - doPost : { api, args } จากหน้าเว็บ หรือ Webhook ของ LINE — บอตตอบด้วย Reply API เท่านั้น (ไม่เสียโควตาข้อความ)
 *            event ที่ไม่ใช่ของระบบนี้ ส่งต่อให้ระบบเดิมที่ใช้บอตตัวเดียวกัน (ดู Relay.js)
 *
 * ขั้นตอน: ยื่นคำขอบนหน้าเว็บ → หน้าเว็บเปิด LINE ให้ส่งรหัสคำขอเข้ากลุ่ม
 *        → บอตในกลุ่มเห็นรหัส แล้วตอบเป็น Flex พร้อมปุ่มอนุมัติ/ไม่อนุมัติ
 *        → ผู้อนุมัติกดปุ่ม บอตตอบ Flex ผลการพิจารณาในกลุ่ม
 */

function doGet() {
  let text;
  try {
    const missing = missingParts_();
    text = missing.length
      ? '⚠️ โค้ดใน Apps Script ยังไม่ครบ ขาด: ' + missing.join(', ') +
        '\nคัดลอกไฟล์ใน src/ ของ repo ให้ครบทุกไฟล์ แล้ว Deploy > Manage deployments > New version'
      : '✅ API ระบบขอออกนอกสถานที่ ' + CONFIG.SCHOOL_NAME + ' ทำงานปกติ\nหน้าเว็บ: ' + webAppUrl_();
  } catch (e) {
    text = '⚠️ โค้ดผิดพลาด: ' + ((e && e.message) || e) + '\nตรวจว่าคัดลอกไฟล์ใน src/ ครบและถูกต้อง แล้ว Deploy เวอร์ชันใหม่';
  }
  return ContentService.createTextOutput(text);
}

function doPost(e) {
  const raw = (e && e.postData && e.postData.contents) || '';
  let body;
  try {
    body = JSON.parse(raw);
  } catch (err) {
    return ok_();
  }

  // คำขอจากหน้าเว็บ (GitHub Pages) มี field "api"
  if (body && body.api) {
    try {
      return json_(handleApi_(body.api, body.args));
    } catch (err) {
      return json_({ ok: false, error: 'เกิดข้อผิดพลาดของระบบ: ' + ((err && err.message) || err) });
    }
  }

  // webhook ของบอตเสริม (…/exec?bot=2): จดจำกลุ่มที่บอตนั้นอยู่ (สำหรับ push แจ้งเตือน) ไม่ตอบอะไร
  // และส่งต่อทุก event ให้ระบบเดิมของบอตนั้น (FORWARD_WEBHOOK_URL_2) ถ้าตั้งไว้
  const extraBot = e.parameter && e.parameter.bot;
  if (extraBot) {
    const bt = { at: nowText_(), events: (body.events || []).map(function (ev) { return ev.type + (ev.source ? ' [' + ev.source.type + ']' : ''); }) };
    if (!/^[2-9]$/.test(extraBot) || !getProp_(botTokenProp_(extraBot))) {
      bt.result = 'บอต ' + extraBot + ': ยังไม่ได้ตั้ง ' + botTokenProp_(extraBot);
    } else {
      // Apps Script ตอบ LINE เป็น 302 ถ้าเปิด redelivery ไว้ LINE จะส่งซ้ำ → ทิ้ง event ที่ส่งซ้ำ ไม่ให้ระบบเดิมทำงานซ้ำ
      const evs = (body.events || []).filter(function (ev) { return !(ev.deliveryContext && ev.deliveryContext.isRedelivery); });
      if (body.events && body.events.length && !evs.length) {
        bt.result = 'บอต ' + extraBot + ': ข้าม event ที่ LINE ส่งซ้ำ';
      } else {
        // ส่งต่อก่อน ให้ระบบเดิมได้รับเร็วที่สุด
        bt.forward = forwardEvents_(body.destination, evs, extraBot);
      }
      evs.forEach(function (ev) {
        try { rememberGroup_(ev, extraBot); } catch (err) { bt.error = (err && err.message) || String(err); }
      });
      if (!bt.result) bt.result = 'บอต ' + extraBot + ': บันทึกกลุ่มแล้ว · ' + bt.forward;
    }
    try { PropertiesService.getScriptProperties().setProperty('DIAG_LAST_WEBHOOK_BOT', JSON.stringify(bt)); } catch (err) { /* ignore */ }
    return ok_();
  }

  // บันทึกว่าได้รับ webhook อะไรและทำอะไรไป (ดูผลได้ด้วยฟังก์ชัน diagnose)
  const trace = {
    at: nowText_(),
    events: (body.events || []).map(function (ev) {
      return ev.type + (ev.message && ev.message.type === 'text' ? ':' + ev.message.text.slice(0, 40) : '') +
        (ev.source ? ' [' + ev.source.type + ']' : '');
    }),
  };

  // ถ้าตั้ง RELAY_KEY: รับ webhook เฉพาะที่มาผ่าน Cloudflare Worker (ซึ่งตรวจ X-Line-Signature ให้แล้ว)
  const relayKey = getProp_('RELAY_KEY');
  if (relayKey && (!e.parameter || e.parameter.relay !== relayKey)) {
    return done_(trace, 'ไม่ทำงาน: ตั้ง RELAY_KEY ไว้ แต่ webhook ไม่ได้มาผ่าน Cloudflare Worker');
  }

  // Apps Script อ่าน header X-Line-Signature ไม่ได้ จึงตรวจ destination แทน (ถ้าตั้งค่าไว้)
  const botId = getProp_('LINE_BOT_USER_ID');
  if (botId && body.destination !== botId) {
    return done_(trace, 'ไม่ทำงาน: LINE_BOT_USER_ID (' + botId + ') ไม่ตรงกับ destination (' + body.destination + ')');
  }

  // Apps Script ตอบ LINE เป็น 302 เสมอ ถ้าเปิด Webhook redelivery ไว้ LINE จะส่ง event ซ้ำ
  // จึงทิ้ง event ที่เป็นการส่งซ้ำ ไม่ให้ทั้งระบบนี้และระบบเดิมทำงานซ้ำ
  const events = (body.events || []).filter(function (ev) {
    return !(ev.deliveryContext && ev.deliveryContext.isRedelivery);
  });
  if (body.events && body.events.length && !events.length) return done_(trace, 'ข้าม: เป็น event ที่ LINE ส่งซ้ำ (redelivery)');

  // จำกลุ่ม LINE ที่บอตอยู่ (ใช้เลือกกลุ่มแจ้งเตือนในหน้าจัดการ)
  events.forEach(function (ev) {
    try {
      if (ev.source && ev.source.type === 'group') {
        rememberGroup_(ev);
      }
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
    }
  });

  // แยก event: ของระบบขอออกนอกสถานที่ทำเอง ที่เหลือส่งต่อให้ระบบเดิม (ถ้าตั้ง FORWARD_WEBHOOK_URL)
  const mine = [];
  const others = [];
  events.forEach(function (ev) {
    let ours = false;
    try {
      ours = isLeaveEvent_(ev);
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      trace.error = 'isLeaveEvent_: ' + (err && err.message);
    }
    (ours ? mine : others).push(ev);
  });

  // ส่งต่อก่อน เพื่อให้ระบบเดิมได้รับ event เร็วที่สุด
  if (others.length || !events.length) forwardEvents_(body.destination, others);

  if (mine.length) {
    withLock_(function () {
      mine.forEach(function (ev) {
        try {
          handleEvent_(ev);
        } catch (err) {
          if (!err || !err.userFacing) console.error(err && err.stack ? err.stack : err);
          trace.error = (err && err.message) || String(err);
          try {
            reply_(ev.replyToken, err && err.userFacing ? err.message : 'เกิดข้อผิดพลาดของระบบ กรุณาลองใหม่');
          } catch (e2) {
            trace.error += ' / ' + (e2 && e2.message);
          }
        }
      });
    });
  }
  return done_(trace, events.length
    ? 'ระบบนี้ทำ ' + mine.length + ' event, ส่งต่อระบบเดิม ' + others.length + ' event' +
      (others.length && !getProp_('FORWARD_WEBHOOK_URL') ? ' (ไม่ได้ตั้ง FORWARD_WEBHOOK_URL จึงไม่ได้ส่งต่อ)' : '')
    : 'ได้รับ webhook ทดสอบ (ไม่มี event)');
}

/** บันทึกผลการรับ webhook ล่าสุดไว้ใน Script properties แล้วตอบ LINE */
function done_(trace, result) {
  trace.result = result;
  try {
    PropertiesService.getScriptProperties().setProperty('DIAG_LAST_WEBHOOK', JSON.stringify(trace).slice(0, 8000));
  } catch (e) { /* ไม่ให้การบันทึกทำให้ webhook ล้ม */ }
  console.log('webhook: ' + JSON.stringify(trace));
  return ok_();
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ok_() {
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}

// คำสั่งของระบบนี้ (ตั้งให้เฉพาะเจาะจง เพื่อไม่ชนกับคำสั่งของระบบอื่นที่ใช้บอตตัวเดียวกัน)
const LINK_CMD_RE = /^(ลิงก์ขอออก|ลิงค์ขอออก|ขอออกนอกสถานที่)$/;
const BIND_CMD_RE = /^ผูกบัญชี\s+(.+)$/;
// พิมพ์ "ขออนุญาตออกนอกสถานที่" (ไม่มีรหัสคำขอ) → สรุปการออกนอกสถานที่วันนี้ + ปุ่มยื่นคำขอ
// รองรับคำลงท้าย (ครับ/ค่ะ/คะ ฯลฯ), เว้นวรรค, สะกด "ขออนุญาติ" และอักขระที่มองไม่เห็นจากการคัดลอก
const SUMMARY_CMD_RE = /^ขออนุญาต[ิ]?ออกนอกสถานที่/;
function isSummaryCmd_(text) {
  return SUMMARY_CMD_RE.test(String(text || '').replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, ''));
}

/** event นี้เป็นของระบบขอออกนอกสถานที่หรือไม่ (ถ้าไม่ใช่ จะถูกส่งต่อให้ระบบเดิม) */
function isLeaveEvent_(ev) {
  if (ev.type === 'postback') {
    return !!parseData_(ev.postback && ev.postback.data).leave;
  }
  if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return false;
  const text = ev.message.text.trim();
  if (LINK_CMD_RE.test(text) || BIND_CMD_RE.test(text) || isSummaryCmd_(text)) return true;
  const m = REQ_ID_RE.exec(text);
  return !!(m && findRequest_(m[0]));
}

function handleEvent_(ev) {
  if (!ev.replyToken || (ev.deliveryContext && ev.deliveryContext.isRedelivery)) return;
  if (ev.type === 'postback') return handlePostback_(ev);

  const text = ev.message.text.trim();
  const token = ev.replyToken;

  // 1) ผูกบัญชี LINE ของผู้อนุมัติ (ทำครั้งเดียว)
  const bind = BIND_CMD_RE.exec(text);
  if (bind) return linkApprover_(token, ev.source.userId, bind[1].trim());

  // 2) ขอลิงก์หน้าเว็บ
  if (LINK_CMD_RE.test(text)) return reply_(token, flex_('ระบบขอออกนอกสถานที่', linkBubble_()));

  // 3) ข้อความที่มีรหัสคำขอ → แสดง Flex ของคำขอนั้น (ข้อความที่หน้าเว็บส่งเข้ากลุ่มก็เข้าข้อนี้)
  const m = REQ_ID_RE.exec(text);
  const r = m && findRequest_(m[0]);
  if (r) return reply_(token, requestFlex_(r));

  // 4) "ขออนุญาตออกนอกสถานที่" → สรุปผู้ออกนอกสถานที่วันนี้
  if (isSummaryCmd_(text)) {
    return reply_(token, flex_('ออกนอกสถานที่วันนี้ ' + thaiDate_(today_()), todayBubble_(svcToday_())));
  }
}

function handlePostback_(ev) {
  const token = ev.replyToken;
  const data = parseData_(ev.postback.data);
  if (data.leave !== 'approve' && data.leave !== 'reject') return;

  const approver = findApproverByLine_(ev.source.userId);
  if (!isApprover_(approver)) {
    return reply_(token, 'เฉพาะผู้มีสิทธิ์อนุมัติเท่านั้น\nหากเป็นผู้อนุมัติ พิมพ์: ผูกบัญชี ชื่อ-สกุล (ตามรายชื่อในระบบ)');
  }
  const r = svcDecide_(approver, data.id, data.leave === 'approve');
  reply_(token, requestFlex_(r));
}

function linkApprover_(token, userId, name) {
  if (!userId) return reply_(token, 'ไม่สามารถอ่าน LINE userId ได้ กรุณาพิมพ์ในแชตส่วนตัวกับบอต');
  withLock_(function () {
    const staff = findStaff_(name);
    if (!staff) fail_('ไม่พบชื่อ "' + name + '" ในรายชื่อบุคลากร');
    if (!isApprover_(staff)) fail_('ชื่อนี้ยังไม่ได้รับสิทธิ์ผู้อนุมัติ กรุณาให้ผู้ดูแลตั้งสิทธิ์ในชีต Users ก่อน');
    if (staff.userId && staff.userId !== userId) fail_('ชื่อนี้ผูกกับบัญชี LINE อื่นแล้ว กรุณาติดต่อผู้ดูแลระบบ');
    const old = findApproverByLine_(userId);
    if (old && old.name !== staff.name) fail_('บัญชี LINE นี้ผูกกับ "' + old.name + '" แล้ว');
    updateRow_(CONFIG.SHEETS.USERS, USER_COLS, staff._row, { userId: userId });
  });
  reply_(token, 'ผูกบัญชีเรียบร้อย\n' + name + ' สามารถกดอนุมัติคำขอในกลุ่มได้แล้ว');
}

/** Flex ของคำขอ: ถ้ารออนุมัติมีปุ่มอนุมัติ/ไม่อนุมัติ */
function requestFlex_(r) {
  const buttons = r.status === STATUS.PENDING
    ? [
      { style: 'secondary', action: pbAction_('ไม่อนุมัติ', buildData_({ leave: 'reject', id: r.id }), 'ไม่อนุมัติ ' + r.id) },
      { style: 'primary', color: UI.GREEN, action: pbAction_('อนุมัติ', buildData_({ leave: 'approve', id: r.id }), 'อนุมัติ ' + r.id) },
    ]
    : [];
  const titles = {};
  titles[STATUS.PENDING] = 'ขออนุญาตออกนอกสถานที่';
  titles[STATUS.APPROVED] = 'อนุมัติแล้ว';
  titles[STATUS.REJECTED] = 'ไม่อนุมัติ';
  titles[STATUS.CANCELLED] = 'ผู้ขอยกเลิกคำขอ';
  return flex_(titles[r.status] + ': ' + r.name + ' ' + r.id, requestBubble_(r, { title: titles[r.status], buttons: buttons }));
}
