/**
 * ส่งต่อ webhook ให้ระบบเดิมที่ใช้ LINE OA ตัวเดียวกัน
 *
 * LINE ตั้ง webhook ได้ URL เดียว จึงให้ LINE ส่งมาที่สคริปต์นี้ แล้วสคริปต์ส่ง event
 * ที่ไม่ใช่ของระบบขอออกนอกสถานที่ต่อไปยังระบบเดิม พร้อมเซ็น X-Line-Signature ใหม่
 * ด้วย Channel secret ระบบเดิมจึงตรวจลายเซ็นผ่านเหมือนรับจาก LINE โดยตรง
 *
 * Script Properties:
 *   FORWARD_WEBHOOK_URL  URL webhook เดิมของระบบอื่น (ไม่ตั้ง = ไม่ส่งต่อ)
 *   LINE_CHANNEL_SECRET  Channel secret (LINE Developers > Basic settings) ใช้เซ็นลายเซ็น
 *   บอตเสริม (…/exec?bot=2): FORWARD_WEBHOOK_URL_2 และ LINE_CHANNEL_SECRET_2 (ของบอตตัวนั้น)
 */

/** ส่งต่อ event — คืนข้อความสถานะ (ใช้ใน trace ของ diagnose) */
function forwardEvents_(destination, events, bot) {
  const sfx = bot ? '_' + bot : '';
  const url = getProp_('FORWARD_WEBHOOK_URL' + sfx);
  if (!url) return 'ไม่ได้ตั้ง FORWARD_WEBHOOK_URL' + sfx;
  const secret = getProp_('LINE_CHANNEL_SECRET' + sfx);
  if (!secret) {
    console.error('ตั้ง FORWARD_WEBHOOK_URL' + sfx + ' แล้ว แต่ยังไม่ได้ตั้ง LINE_CHANNEL_SECRET' + sfx + ' จึงส่งต่อไม่ได้');
    return 'ยังไม่ได้ตั้ง LINE_CHANNEL_SECRET' + sfx;
  }
  const payload = JSON.stringify({ destination: destination, events: events });
  const signature = Utilities.base64Encode(
    Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8)
  );
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json; charset=UTF-8',
      headers: { 'X-Line-Signature': signature },
      payload: Utilities.newBlob(payload, 'application/json').getBytes(),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    const code = res.getResponseCode();
    if (code < 200 || code >= 400) {
      console.error('ส่งต่อ webhook ไม่สำเร็จ ' + code + ': ' + res.getContentText().slice(0, 500));
      return 'ส่งต่อไม่สำเร็จ ' + code;
    }
    return 'ส่งต่อแล้ว ' + code;
  } catch (err) {
    console.error('ส่งต่อ webhook ไม่สำเร็จ: ' + (err && err.message ? err.message : err));
    return 'ส่งต่อไม่สำเร็จ: ' + (err && err.message ? err.message : err);
  }
}

/** ทดสอบส่งต่อ (เหมือนกดปุ่ม Verify ของ LINE ให้ระบบเดิม) — ดูผลใน Execution log */
function testForward() {
  console.log('บอตหลัก: ' + forwardEvents_(getProp_('LINE_BOT_USER_ID') || '', []));
}

/** ทดสอบส่งต่อของบอตตัวที่ 2 */
function testForward2() {
  console.log('บอต 2: ' + forwardEvents_('', [], '2'));
}
