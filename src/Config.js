/**
 * การตั้งค่าระบบบันทึกการขอออกนอกสถานที่
 *
 * ค่าลับ (secret) เก็บใน Script Properties (Project Settings > Script properties):
 *   LINE_CHANNEL_ACCESS_TOKEN  (จำเป็น)  Channel access token (long-lived) ของ LINE OA
 *   SPREADSHEET_ID             (ไม่บังคับ) ถ้าสคริปต์ไม่ได้ผูกกับชีต ให้ใส่ ID ของ Google Sheet
 *   LINE_BOT_USER_ID           (ไม่บังคับ) Bot user ID (Uxxxx) ใช้ตรวจว่า webhook มาจากบอตของเราจริง
 *   WEBAPP_URL                 (ไม่บังคับ) URL /exec ของเว็บแอป ถ้าไม่ใส่ระบบหาเอง
 *   LINK_SECRET                (สร้างอัตโนมัติ) กุญแจสำหรับเซ็นลิงก์เข้าเว็บแอป ห้ามเผยแพร่
 */
const CONFIG = {
  SCHOOL_NAME: 'โรงเรียนของเรา',
  TIMEZONE: 'Asia/Bangkok',
  SESSION_TTL_SEC: 1800, // เวลาที่ค้างขั้นตอนกรอกคำขอได้ (วินาที)
  MAX_LIST: 10, // จำนวนการ์ดสูงสุดต่อครั้ง (LINE จำกัด carousel ที่ 12)
  LINK_TTL_DAYS: 7, // อายุลิงก์เปิดเว็บแอปที่ส่งใน LINE (วัน)
  SHEETS: {
    USERS: 'Users',
    REQUESTS: 'Requests',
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

// ลำดับคอลัมน์ในชีต (index เริ่มที่ 0) — ถ้าแก้หัวตาราง ให้แก้ทั้ง COLS และ HEADERS ให้ตรงกัน
const USER_COLS = { userId: 0, name: 1, position: 2, role: 3, createdAt: 4 };
const USER_HEADERS = ['LINE userId', 'ชื่อ-สกุล', 'ตำแหน่ง', 'สิทธิ์', 'ลงทะเบียนเมื่อ'];

const REQ_COLS = {
  id: 0,
  createdAt: 1,
  userId: 2,
  name: 3,
  position: 4,
  date: 5,
  timeOut: 6,
  timeBack: 7,
  place: 8,
  reason: 9,
  status: 10,
  approver: 11,
  approvedAt: 12,
  returnedAt: 13,
  note: 14,
};
const REQ_HEADERS = [
  'รหัสคำขอ', 'บันทึกเมื่อ', 'LINE userId', 'ชื่อ-สกุล', 'ตำแหน่ง',
  'วันที่ออก', 'เวลาออก', 'กำหนดกลับ', 'สถานที่', 'เหตุผล/ภารกิจ',
  'สถานะ', 'ผู้พิจารณา', 'พิจารณาเมื่อ', 'กลับถึงโรงเรียนเมื่อ', 'หมายเหตุ',
];

function getProp_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}
