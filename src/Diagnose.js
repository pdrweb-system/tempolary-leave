/**
 * ตรวจสอบการเชื่อมต่อ LINE ↔ Apps Script — รัน diagnose() จาก Apps Script editor
 * หรือเมนู "ระบบออกนอกสถานที่ > ตรวจสอบการเชื่อมต่อ LINE" ในชีต แล้วอ่านผลใน Execution log
 *
 * สิ่งที่ตรวจ: token, Bot user ID, การตั้ง webhook ใน LINE, RELAY_KEY, ชีต,
 * ให้ LINE ยิง webhook ทดสอบมาที่สคริปต์ (เหมือนปุ่ม Verify) แล้วดูว่าสคริปต์ได้รับจริงหรือไม่,
 * ตรวจรูปแบบ Flex message และผลการ reply ครั้งล่าสุด
 */
function diagnose() {
  const out = [];
  const ok = function (m) { out.push('✅ ' + m); };
  const bad = function (m) { out.push('❌ ' + m); };
  const info = function (m) { out.push('ℹ️ ' + m); };
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');

  function line(method, path, payload) {
    const opt = { method: method, headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true };
    if (payload) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(payload); }
    const res = UrlFetchApp.fetch(LINE_API + path, opt);
    let body = {};
    try { body = JSON.parse(res.getContentText() || '{}'); } catch (e) { body = { raw: res.getContentText().slice(0, 300) }; }
    return { code: res.getResponseCode(), body: body };
  }

  // 1) token และข้อมูลบอต
  let bot = null;
  if (!token) {
    bad('ยังไม่ได้ตั้ง Script property LINE_CHANNEL_ACCESS_TOKEN');
  } else {
    const r = line('get', '/info');
    if (r.code === 200) {
      bot = r.body;
      ok('Channel access token ใช้ได้ — บอต "' + bot.displayName + '" (' + bot.basicId + ', userId ' + bot.userId + ')');
    } else {
      bad('Channel access token ใช้ไม่ได้ (' + r.code + ' ' + JSON.stringify(r.body) + ') — ออก token ใหม่ที่ LINE Developers > Messaging API');
    }
  }

  // 2) LINE_BOT_USER_ID
  const botIdProp = props.getProperty('LINE_BOT_USER_ID');
  if (botIdProp && bot && botIdProp !== bot.userId) {
    bad('LINE_BOT_USER_ID ตั้งเป็น "' + botIdProp + '" แต่ต้องเป็น "' + bot.userId + '" (บอตจะเงียบทุกข้อความ) — แก้ค่าหรือลบ property นี้');
  } else if (botIdProp) {
    ok('LINE_BOT_USER_ID ถูกต้อง');
  }

  // 3) webhook ที่ตั้งไว้ใน LINE
  let endpoint = '';
  if (bot) {
    const r = line('get', '/channel/webhook/endpoint');
    if (r.code === 200) {
      endpoint = r.body.endpoint || '';
      if (!endpoint) bad('ยังไม่ได้ใส่ Webhook URL ใน LINE Developers');
      else info('Webhook URL ใน LINE: ' + endpoint);
      if (r.body.active) ok('Use webhook: เปิดอยู่');
      else bad('Use webhook: ปิดอยู่ — เปิดที่ LINE Developers > Messaging API > Use webhook');
      if (/\/dev(\?|$)/.test(endpoint)) bad('Webhook URL ลงท้าย /dev ใช้ไม่ได้กับ LINE — ต้องใช้ URL ที่ลงท้าย /exec');
    } else {
      bad('อ่านการตั้งค่า webhook ไม่ได้ (' + r.code + ')');
    }
  }

  // 4) RELAY_KEY กับปลายทางของ webhook
  const relayKey = props.getProperty('RELAY_KEY');
  const viaWorker = !!endpoint && !/script\.google(usercontent)?\.com/.test(endpoint);
  if (relayKey && endpoint && !viaWorker) {
    bad('ตั้ง RELAY_KEY ไว้ แต่ Webhook URL ชี้ตรงมาที่ Apps Script — สคริปต์จะไม่ตอบอะไรเลย ให้ลบ Script property RELAY_KEY (หรือเปลี่ยน Webhook URL เป็น Cloudflare Worker)');
  } else if (relayKey) {
    ok('RELAY_KEY ตั้งไว้ และ webhook ผ่าน Worker');
  }

  // 5) ชีต
  try {
    sheet_(CONFIG.SHEETS.USERS);
    sheet_(CONFIG.SHEETS.REQUESTS);
    ok('พบชีต Users และ Requests');
  } catch (e) {
    bad(e.message);
  }

  // 6) ให้ LINE ยิง webhook ทดสอบ แล้วดูว่าสคริปต์ได้รับไหม
  if (bot && endpoint) {
    const before = props.getProperty('DIAG_LAST_WEBHOOK');
    const r = line('post', '/channel/webhook/test', { endpoint: endpoint });
    Utilities.sleep(1500);
    const after = PropertiesService.getScriptProperties().getProperty('DIAG_LAST_WEBHOOK');
    const sc = r.body && r.body.statusCode;
    if (after && after !== before) {
      ok('LINE ส่ง webhook ทดสอบถึงสคริปต์แล้ว (LINE เห็นสถานะ ' + sc + ' — ถ้าเป็น 302 ถือว่าปกติของ Apps Script)');
    } else if (viaWorker && sc === 200) {
      info('Worker ตอบ 200 แล้ว แต่สคริปต์ยังไม่ได้บันทึก (Worker ส่งต่อแบบเบื้องหลัง อาจช้ากว่าการตรวจ) — ลองรัน diagnose อีกครั้ง หรือตรวจ GAS_URL ของ Worker');
    } else {
      bad('LINE ส่ง webhook ทดสอบแล้ว แต่สคริปต์ที่ Deploy อยู่ไม่ได้รับ/ไม่ได้บันทึก (LINE เห็นสถานะ ' + sc +
        (r.body && r.body.reason ? ', ' + r.body.reason : '') + ')\n' +
        '   สาเหตุที่พบบ่อย:\n' +
        '   • ยังไม่ได้ Deploy version ใหม่หลังอัปเดตโค้ด (Deploy > Manage deployments > แก้ไข > Version: New version)\n' +
        '   • Deploy ไม่ได้ตั้ง Execute as: Me และ Who has access: Anyone\n' +
        '   • Webhook URL เป็นของ deployment อื่น/โปรเจกต์อื่น');
    }
  }

  // 7) webhook ล่าสุดที่ได้รับ
  const last = props.getProperty('DIAG_LAST_WEBHOOK');
  if (last) {
    const t = JSON.parse(last);
    info('webhook ล่าสุด: ' + t.at + ' | ' + (t.events.join(', ') || '(ไม่มี event)') + '\n   ผล: ' + t.result + (t.error ? '\n   error: ' + t.error : ''));
    if (t.error) bad('มี error ตอนประมวลผล webhook ล่าสุด: ' + t.error);
  } else {
    info('ยังไม่เคยได้รับ webhook (นับตั้งแต่ Deploy เวอร์ชันที่มีการบันทึกนี้)');
  }

  // 8) reply ล่าสุด
  const lastReply = props.getProperty('DIAG_LAST_REPLY');
  if (lastReply) {
    const rr = JSON.parse(lastReply);
    if (rr.code === 200) ok('reply ล่าสุดสำเร็จ (' + rr.at + ')');
    else bad('reply ล่าสุดล้มเหลว ' + rr.at + ' — ' + rr.code + ' ' + rr.body);
  } else {
    info('ยังไม่มีการ reply');
  }

  // 9) ตรวจรูปแบบ Flex กับ LINE โดยตรง
  if (bot) {
    const sample = {
      id: 'LV-690101-001', name: 'ตัวอย่าง ครู', position: 'ครู', date: today_(), timeOut: '09:00', timeBack: '10:00',
      place: 'ตัวอย่าง', reason: 'ติดต่อราชการ', status: STATUS.PENDING, approver: '', returnedAt: '',
    };
    const r = line('post', '/message/validate/reply', {
      messages: [flex_('ระบบขอออกนอกสถานที่', linkBubble_()), requestFlex_(sample)],
    });
    if (r.code === 200) ok('รูปแบบ Flex message ถูกต้อง');
    else bad('Flex message ไม่ผ่านการตรวจของ LINE: ' + JSON.stringify(r.body));
  }

  info('คำสั่งที่บอตตอบ: "ขออนุญาตออกนอกสถานที่", "ลิงก์ขอออก", "ผูกบัญชี ชื่อ-สกุล", ข้อความที่มีรหัสคำขอ LV-... (ข้อความอื่นบอตไม่ตอบ)');

  const text = out.join('\n');
  console.log(text);
  try { SpreadsheetApp.getUi().alert('ผลการตรวจสอบ', text, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* รันจาก editor */ }
  return text;
}
