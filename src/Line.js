/** ตัวช่วยเรียก LINE Messaging API และสร้างข้อความ */

const LINE_API = 'https://api.line.me/v2/bot';

/**
 * ตอบกลับด้วย Reply API (ฟรี ไม่นับโควตา) — replyToken ใช้ได้ครั้งเดียว และต้องตอบภายในเวลาจำกัด
 * messages: string | object | array (สูงสุด 5 ข้อความ)
 */
function reply_(replyToken, messages) {
  if (!replyToken) return;
  const token = getProp_('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) throw new Error('ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน Script Properties');
  const list = (Array.isArray(messages) ? messages : [messages])
    .filter(Boolean)
    .map(function (m) { return typeof m === 'string' ? { type: 'text', text: m } : m; })
    .slice(0, 5);
  const res = UrlFetchApp.fetch(LINE_API + '/message/reply', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ replyToken: replyToken, messages: list }),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  const info = { at: nowText_(), code: code, body: res.getContentText().slice(0, 1500) };
  if (code !== 200) console.error('LINE reply error ' + code + ': ' + info.body);
  try {
    PropertiesService.getScriptProperties().setProperty('DIAG_LAST_REPLY', JSON.stringify(info));
  } catch (e) { /* ignore */ }
}

// ---------- Actions ----------

function pbAction_(label, data, displayText) {
  const a = { type: 'postback', label: label.slice(0, 20), data: data };
  if (displayText) a.displayText = displayText;
  return a;
}

function buildData_(obj) {
  return Object.keys(obj).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]);
  }).join('&');
}

function parseData_(s) {
  const o = {};
  (s || '').split('&').forEach(function (p) {
    if (!p) return;
    const i = p.indexOf('=');
    const k = i < 0 ? p : p.slice(0, i);
    const v = i < 0 ? '' : p.slice(i + 1);
    o[decodeURIComponent(k)] = decodeURIComponent(v);
  });
  return o;
}

// ---------- Flex ----------

const UI = {
  NAVY: '#1E3A5F',
  BLUE: '#2563EB',
  GREEN: '#15803D',
  RED: '#DC2626',
  TEXT: '#0F172A',
  MUTED: '#64748B',
  LINE: '#E2E8F0',
};

/** สีพื้น/ตัวอักษรของป้ายสถานะ (คอนทราสต์ผ่าน 4.5:1) */
function statusStyle_(status) {
  switch (status) {
    case STATUS.PENDING: return { bg: '#FEF3C7', fg: '#92400E' };
    case STATUS.APPROVED: return { bg: '#DCFCE7', fg: '#166534' };
    case STATUS.REJECTED: return { bg: '#FEE2E2', fg: '#991B1B' };
    case STATUS.CANCELLED: return { bg: '#E5E7EB', fg: '#374151' };
    case 'กลับแล้ว': return { bg: '#E0E7FF', fg: '#3730A3' };
    default: return { bg: '#DBEAFE', fg: '#1E40AF' };
  }
}

function statusPill_(status) {
  const st = statusStyle_(status);
  return {
    type: 'box',
    layout: 'vertical',
    flex: 0,
    backgroundColor: st.bg,
    cornerRadius: 'xxl',
    paddingStart: '10px',
    paddingEnd: '10px',
    paddingTop: '3px',
    paddingBottom: '3px',
    contents: [{ type: 'text', text: status, size: 'xs', color: st.fg, weight: 'bold' }],
  };
}

function infoRow_(label, value) {
  return {
    type: 'box',
    layout: 'baseline',
    spacing: 'md',
    contents: [
      { type: 'text', text: label, color: UI.MUTED, size: 'sm', flex: 3 },
      { type: 'text', text: String(value || '-'), wrap: true, color: UI.TEXT, size: 'sm', flex: 8 },
    ],
  };
}

/**
 * การ์ดแสดงรายละเอียดคำขอ
 * r: object คำขอ (ใช้ได้ทั้งคำขอจริงและร่างในขั้นตอนยืนยัน)
 * opts: { title, buttons: [{action, style, color}] }
 */
function requestBubble_(r, opts) {
  opts = opts || {};
  const status = r.status || 'ร่างคำขอ';
  const rows = [
    infoRow_('ผู้ขอ', r.name + (r.position ? ' · ' + r.position : '')),
    infoRow_('วันที่', thaiDate_(r.date)),
    infoRow_('เวลา', r.timeOut + '–' + r.timeBack + ' น.'),
    infoRow_('สถานที่', r.place),
    infoRow_('ภารกิจ', r.reason),
  ];
  if (r.approver) rows.push(infoRow_('ผู้พิจารณา', r.approver));
  if (r.returnedAt) rows.push(infoRow_('กลับเมื่อ', r.returnedAt.slice(11) + ' น.'));

  const bubble = {
    type: 'bubble',
    size: 'mega',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      paddingAll: '18px',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'md',
          contents: [
            { type: 'text', text: opts.title || 'คำขอออกนอกสถานที่', weight: 'bold', size: 'md', color: UI.NAVY, flex: 1, wrap: true },
            statusPill_(status),
          ],
        },
        { type: 'text', text: r.id || 'ตรวจสอบข้อมูลก่อนส่ง', size: 'xs', color: UI.MUTED },
        { type: 'separator', color: UI.LINE },
        { type: 'box', layout: 'vertical', spacing: 'sm', contents: rows },
      ],
    },
  };
  if (opts.buttons && opts.buttons.length) {
    bubble.footer = {
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      paddingAll: '12px',
      contents: opts.buttons.map(function (b) {
        return { type: 'button', style: b.style || 'primary', color: b.color, height: 'sm', action: b.action };
      }),
    };
  }
  return bubble;
}

function uriAction_(label, uri) {
  return { type: 'uri', label: label.slice(0, 40), uri: uri };
}

/** การ์ดแนะนำระบบพร้อมปุ่มเปิดหน้าเว็บ */
function linkBubble_() {
  return {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: UI.NAVY,
      paddingAll: '18px',
      contents: [
        { type: 'text', text: CONFIG.SCHOOL_NAME, color: '#CBD5E1', size: 'xs' },
        { type: 'text', text: 'ระบบขอออกนอกสถานที่', color: '#FFFFFF', size: 'lg', weight: 'bold' },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      paddingAll: '18px',
      spacing: 'sm',
      contents: [
        { type: 'text', text: '1. กดปุ่มด้านล่างเพื่อยื่นคำขอ', size: 'sm', color: UI.TEXT, wrap: true },
        { type: 'text', text: '2. เมื่อส่งแล้ว กด "แจ้งเข้ากลุ่ม LINE"', size: 'sm', color: UI.TEXT, wrap: true },
        { type: 'text', text: '3. ผู้บริหารกดอนุมัติจากการ์ดในกลุ่ม', size: 'sm', color: UI.TEXT, wrap: true },
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      paddingAll: '12px',
      contents: [{ type: 'button', style: 'primary', color: UI.BLUE, action: uriAction_('ยื่นคำขอออกนอกสถานที่', webAppUrl_()) }],
    },
  };
}

/** การ์ดสรุปผู้ขอออกนอกสถานที่วันนี้ (อนุมัติแล้ว + รออนุมัติ) พร้อมปุ่มยื่นคำขอ */
function todayBubble_(list) {
  const MAX = 12;
  const approved = list.filter(function (r) { return r.status === STATUS.APPROVED; });
  const pending = list.filter(function (r) { return r.status === STATUS.PENDING; });
  const outNow = approved.filter(function (r) { return !r.returnedAt; });

  const stat = function (label, n, color) {
    return {
      type: 'box', layout: 'vertical', flex: 1, alignItems: 'center',
      contents: [
        { type: 'text', text: String(n), size: 'xl', weight: 'bold', color: color, align: 'center' },
        { type: 'text', text: label, size: 'xxs', color: UI.MUTED, align: 'center' },
      ],
    };
  };

  const rows = list.slice(0, MAX).map(function (r) {
    const back = r.returnedAt ? 'กลับแล้ว ' + r.returnedAt.slice(11) + ' น.' : 'กลับ ' + r.timeBack + ' น.';
    return {
      type: 'box', layout: 'horizontal', spacing: 'md', paddingTop: '6px', paddingBottom: '6px',
      contents: [
        { type: 'text', text: r.timeOut, size: 'sm', weight: 'bold', color: UI.NAVY, flex: 0, gravity: 'top' },
        {
          type: 'box', layout: 'vertical', flex: 1, spacing: 'xs',
          contents: [
            { type: 'text', text: r.name, size: 'sm', weight: 'bold', color: UI.TEXT, wrap: true },
            { type: 'text', text: r.place + ' · ' + back, size: 'xs', color: UI.MUTED, wrap: true },
          ],
        },
        statusPill_(r.returnedAt ? 'กลับแล้ว' : r.status),
      ],
    };
  });
  if (!rows.length) {
    rows.push({ type: 'text', text: 'วันนี้ยังไม่มีผู้ขอออกนอกสถานที่', size: 'sm', color: UI.MUTED, align: 'center', margin: 'md' });
  } else if (list.length > MAX) {
    rows.push({ type: 'text', text: 'และอีก ' + (list.length - MAX) + ' รายการ (ดูทั้งหมดในหน้าเว็บ)', size: 'xs', color: UI.MUTED, margin: 'sm' });
  }

  return {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: UI.NAVY, paddingAll: '18px',
      contents: [
        { type: 'text', text: CONFIG.SCHOOL_NAME, color: '#CBD5E1', size: 'xs' },
        { type: 'text', text: 'การออกนอกสถานที่วันนี้', color: '#FFFFFF', size: 'lg', weight: 'bold' },
        { type: 'text', text: thaiDate_(today_()) + ' · ข้อมูล ณ ' + nowTime_() + ' น.', color: '#CBD5E1', size: 'xs' },
      ],
    },
    body: {
      type: 'box', layout: 'vertical', paddingAll: '18px', spacing: 'md',
      contents: [
        {
          type: 'box', layout: 'horizontal',
          contents: [
            stat('ยังไม่กลับ', outNow.length, UI.BLUE),
            stat('อนุมัติแล้ว', approved.length, UI.GREEN),
            stat('รออนุมัติ', pending.length, '#B45309'),
          ],
        },
        { type: 'separator', color: UI.LINE },
        { type: 'box', layout: 'vertical', contents: rows },
      ],
    },
    footer: {
      type: 'box', layout: 'vertical', paddingAll: '12px',
      contents: [{ type: 'button', style: 'primary', color: UI.BLUE, action: uriAction_('ยื่นคำขอออกนอกสถานที่', webAppUrl_()) }],
    },
  };
}

function webAppUrl_() {
  return CONFIG.WEB_URL;
}

function flex_(altText, contents) {
  return { type: 'flex', altText: altText.slice(0, 400), contents: contents };
}

// ---------- วันที่/เวลา ----------

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function today_() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
}

function nowText_() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
}

function nowTime_() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'HH:mm');
}

function addDays_(ymd, n) {
  const p = ymd.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

/** "2026-12-03" -> "3 ธ.ค. 2569" */
function thaiDate_(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
  if (!m) return ymd || '-';
  return Number(m[3]) + ' ' + TH_MONTHS[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543);
}

/** รับ "8:30", "08.30", "1330" -> "08:30" / "13:30" หรือ null ถ้าไม่ถูกต้อง */
function parseTime_(s) {
  const m = /^\s*(\d{1,2})\s*[:.]?\s*(\d{2})\s*(น\.?)?\s*$/.exec(s || '');
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return pad2_(h) + ':' + pad2_(mi);
}
