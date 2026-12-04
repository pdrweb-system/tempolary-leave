/**
 * Cloudflare Worker: ตัวรับ webhook ของ LINE แทน Apps Script
 *
 * ปัญหา: Apps Script ตอบ HTTP POST ด้วย 302 เสมอ LINE จึงแจ้ง error
 *        "The webhook returned an HTTP status code other than 200 (302 Found)"
 * วิธีแก้: ให้ LINE ส่ง webhook มาที่ Worker นี้ Worker ตอบ 200 ทันที
 *          แล้วส่งต่อ body เดิมไปยัง Apps Script ในเบื้องหลัง
 *
 * ตัวแปร (Worker > Settings > Variables and Secrets):
 *   GAS_URL              (จำเป็น)   URL /exec ของ Apps Script
 *   LINE_CHANNEL_SECRET  (แนะนำ)    Channel secret — Worker จะตรวจ X-Line-Signature และปฏิเสธคำขอปลอม
 *   RELAY_KEY            (แนะนำ)    รหัสลับเดียวกับ Script property RELAY_KEY ของ Apps Script
 *                                   เพื่อให้ Apps Script รับ webhook เฉพาะที่ผ่าน Worker นี้
 */
export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'POST') {
      return new Response('LINE webhook relay is running', { status: 200 });
    }

    const body = await request.text();
    const signature = request.headers.get('x-line-signature') || '';

    if (env.LINE_CHANNEL_SECRET && !(await validSignature(body, signature, env.LINE_CHANNEL_SECRET))) {
      return new Response('Invalid signature', { status: 401 });
    }

    let url = env.GAS_URL;
    if (env.RELAY_KEY) url += (url.includes('?') ? '&' : '?') + 'relay=' + encodeURIComponent(env.RELAY_KEY);

    // ส่งต่อในเบื้องหลัง: LINE ได้ 200 ทันทีโดยไม่ต้องรอ Apps Script
    ctx.waitUntil(
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body,
        redirect: 'follow',
      }).catch((err) => console.error('forward to Apps Script failed', err))
    );

    return new Response('OK', { status: 200 });
  },
};

async function validSignature(body, signature, secret) {
  if (!signature) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
