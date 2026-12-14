/**
 * การตั้งค่าระบบบันทึกการขอออกนอกสถานที่
 *
 * Script Properties (Project Settings > Script properties):
 *   LINE_CHANNEL_ACCESS_TOKEN  (จำเป็น)  Channel access token (long-lived) ของ LINE OA
 *   SPREADSHEET_ID             (ไม่บังคับ) ถ้าสคริปต์ไม่ได้ผูกกับชีต ให้ใส่ ID ของ Google Sheet
 *   LINE_BOT_USER_ID           (ไม่บังคับ) Bot user ID (Uxxxx) ใช้ตรวจว่า webhook มาจากบอตของเราจริง
 *   FORWARD_WEBHOOK_URL        (ไม่บังคับ) webhook เดิมของระบบอื่นที่ใช้บอตตัวเดียวกัน — event อื่นจะถูกส่งต่อไปที่นี่
 *   LINE_CHANNEL_SECRET        (จำเป็นถ้าส่งต่อ) Channel secret ใช้เซ็น X-Line-Signature ให้ระบบเดิม
 *   RELAY_KEY                  (ไม่บังคับ) รหัสลับที่ Cloudflare Worker แนบมา (?relay=...) ตั้งแล้วจะรับ webhook เฉพาะที่ผ่าน Worker
 *   LINE_CHANNEL_ACCESS_TOKEN_2 (ไม่บังคับ) token ของบอตตัวที่ 2 สำหรับ push แจ้งเตือนเข้ากลุ่มอื่น
 *                              (ตั้ง Webhook URL ของบอตนั้นเป็น .../exec?bot=2) มีได้ถึง _9
 *   FORWARD_WEBHOOK_URL_2 + LINE_CHANNEL_SECRET_2 (ไม่บังคับ) webhook เดิมของบอตตัวที่ 2 — ส่งต่อทุก event ไปให้
 *   AUTH_SECRET                (สร้างอัตโนมัติ) กุญแจเซ็น session ของหน้าเว็บ ลบค่านี้ = ทุกคนต้องเข้าสู่ระบบใหม่
 */
const CONFIG = {
  SCHOOL_NAME: 'โรงเรียนวัดปรีดาราม ( มณีศิริวรรณ )',
  WEB_URL: 'https://pdrweb-system.github.io/tempolary-leave/', // หน้าเว็บยื่นคำขอ (GitHub Pages) ใช้ในปุ่มของ Flex
  LINE_GROUP_NAME: 'กลุ่มบุคลากร', // ชื่อกลุ่ม LINE ที่มีบอตอยู่ (หน้าเว็บบอกผู้ขอว่าต้องส่งเข้ากลุ่มไหน)
  TIMEZONE: 'Asia/Bangkok',
  SESSION_DAYS: 180, // จำการเข้าสู่ระบบในเครื่องกี่วัน (เปลี่ยนรหัสของครูในชีต = ออกจากระบบทุกเครื่องทันที)
  MIN_CODE_LENGTH: 4,
  SHEETS: {
    USERS: 'Users',
    REQUESTS: 'Requests',
    GROUPS: 'Groups',
  },
  REASONS: ['ติดต่อราชการ', 'ประชุม/อบรม', 'พานักเรียนไปกิจกรรม', 'พบแพทย์', 'ธุระส่วนตัว'],
};

const ROLE = {
  TEACHER: 'teacher',
  APPROVER: 'approver',
  ADMIN: 'admin',
};

const STATUS = {
  PENDING: 'รออนุมัติ',
  APPROVED: 'อนุมัติ',
  REJECTED: 'ไม่อนุมัติ',
  CANCELLED: 'ยกเลิก',
};

// รหัสคำขอ เช่น LV-691203-001 (บอตค้นหาจากข้อความในกลุ่ม)
const REQ_ID_RE = /LV-\d{6}-\d{3}/;

// ลำดับคอลัมน์ในชีต (index เริ่มที่ 0) — ถ้าแก้หัวตาราง ให้แก้ทั้ง COLS และ HEADERS ให้ตรงกัน
const USER_COLS = { name: 0, position: 1, role: 2, userId: 3, code: 4 };
const USER_HEADERS = ['ชื่อ-สกุล', 'ตำแหน่ง', 'สิทธิ์', 'LINE userId (เฉพาะผู้อนุมัติ)', 'รหัสเข้าใช้งาน'];

// กลุ่ม LINE ที่บอตอยู่ (บันทึกอัตโนมัติเมื่อมีข้อความในกลุ่ม) — แอดมินเลือกกลุ่มที่จะแจ้งเตือนในหน้าจัดการ
const GROUP_COLS = { groupId: 0, name: 1, notify: 2, status: 3, updatedAt: 4, bot: 5 };
const GROUP_HEADERS = ['LINE groupId', 'ชื่อกลุ่ม', 'แจ้งเตือนคำขอใหม่', 'สถานะ', 'อัปเดตเมื่อ', 'บอต (ว่าง = บอตหลัก)'];
const GROUP_STATUS = { IN: 'อยู่ในกลุ่ม', LEFT: 'ออกจากกลุ่มแล้ว' };

const REQ_COLS = {
  id: 0,
  createdAt: 1,
  name: 2,
  position: 3,
  date: 4,
  timeOut: 5,
  timeBack: 6,
  place: 7,
  reason: 8,
  status: 9,
  approver: 10,
  approvedAt: 11,
  returnedAt: 12,
  note: 13,
};
const REQ_HEADERS = [
  'รหัสคำขอ', 'บันทึกเมื่อ', 'ชื่อ-สกุล', 'ตำแหน่ง',
  'วันที่ออก', 'เวลาออก', 'กำหนดกลับ', 'สถานที่', 'เหตุผล/ภารกิจ',
  'สถานะ', 'ผู้พิจารณา', 'พิจารณาเมื่อ', 'กลับถึงโรงเรียนเมื่อ', 'หมายเหตุ',
];

function getProp_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}
