# ระบบบันทึกการขอออกนอกสถานที่ (โรงเรียน)

บุคลากรยื่นคำขอผ่าน**หน้าเว็บบนมือถือ** (GitHub Pages: https://pdrweb-system.github.io/tempolary-leave/) ข้อมูลเก็บใน **Google Sheet**
บอต **LINE** แสดงคำขอเป็น **Flex message** ในกลุ่มบุคลากร ผู้บริหารกดอนุมัติจากการ์ดได้ทันที
หน้าเว็บเป็นไฟล์ static บน GitHub Pages เรียก API ที่ **Google Apps Script** (ไม่ต้องมีเซิร์ฟเวอร์) และบอตใช้ **Reply API** อย่างเดียว จึง**ไม่เสียโควตาข้อความ**

## ขั้นตอนการทำงาน

```
ครูเปิดหน้าเว็บ (จาก Rich menu / ลิงก์ในกลุ่ม)
  → กรอกรหัสเข้าใช้งาน (ครั้งแรกครั้งเดียว ระบบจำไว้ในเครื่อง)
  → กรอกสถานที่ ภารกิจ วันเวลา → กด "บันทึกคำขอ"               [บันทึกลงชีต: รออนุมัติ]
  → กด "แจ้งเข้ากลุ่ม LINE" → LINE เปิดหน้าเลือกแชต → เลือกกลุ่มบุคลากร → ส่ง
  → บอตในกลุ่มเห็นรหัสคำขอ แล้วตอบเป็น Flex พร้อมปุ่ม [ไม่อนุมัติ] [อนุมัติ]
  → ผู้บริหารกดปุ่ม → บอตตอบ Flex "อนุมัติแล้ว" ในกลุ่ม           [บันทึกลงชีต: อนุมัติ]
  → ครูกลับมา กด "แจ้งกลับถึงโรงเรียน" บนหน้าเว็บ                  [บันทึกเวลากลับ]
```

> **ทำไมต้องกด "แจ้งเข้ากลุ่ม LINE":** Reply API ตอบได้เฉพาะเมื่อมีข้อความเข้ามาใน LINE ก่อน
> หน้าเว็บจึงเปิด LINE พร้อมข้อความที่มีรหัสคำขอให้ผู้ขอกดส่งเข้ากลุ่ม (1 แตะ) เพื่อให้บอตตอบเป็น Flex ได้โดยไม่เสียโควตา
> ถ้าต้องการให้แจ้งอัตโนมัติโดยไม่ต้องแตะ ต้องเปลี่ยนไปใช้ Push API ซึ่งนับโควตาข้อความ

## หน้าเว็บ (ออกแบบสำหรับมือถือ)

| แท็บ | ใช้ทำอะไร |
|---|---|
| **เข้าสู่ระบบ** | กรอกรหัสเข้าใช้งาน (แป้นตัวเลขบนมือถือ, ปุ่มแสดง/ซ่อนรหัส) ระบบจำการเข้าสู่ระบบไว้ในเครื่อง 180 วัน มีปุ่มออกจากระบบที่มุมขวาบน |
| **ยื่นคำขอ** | ชื่อผู้ขอแสดงอัตโนมัติจากรหัส, สถานที่, เลือกภารกิจแบบปุ่ม, วันนี้/พรุ่งนี้/ปฏิทิน, เวลาออก-กลับ พร้อมปุ่มลัด +1/+2/+3 ชม. ตรวจข้อมูลทันทีและแสดงข้อผิดพลาดใต้ช่อง |
| **คำขอของฉัน** | แสดง**เฉพาะคำขอของตนเอง** ดูสถานะ, แจ้งกลับถึงโรงเรียน, ยกเลิกคำขอที่รออนุมัติ, แจ้งเข้ากลุ่มอีกครั้ง |
| **วันนี้** (เฉพาะ `approver`/`admin`) | สรุปจำนวนคำขอของทุกคน ผู้ที่อยู่นอกโรงเรียน และผู้ที่กลับแล้ว ครูทั่วไปไม่เห็นแท็บนี้ และ API ปฏิเสธถ้าเรียกตรง |

ดีไซน์: โทนกรมท่า/น้ำเงินแบบเรียบ ฟอนต์ IBM Plex Sans Thai ปุ่มสูงอย่างน้อย 44–48px แถบเมนูด้านล่าง
รองรับโหมดมืดอัตโนมัติ ไอคอน SVG ทุกช่องมีป้ายกำกับ และรองรับการตั้งค่าลดการเคลื่อนไหว (reduced motion)

## บอต LINE ทำอะไรบ้าง

| เหตุการณ์ | บอตตอบ |
|---|---|
| ข้อความที่มีรหัสคำขอ (เช่น `LV-691203-001`) | Flex การ์ดคำขอ ถ้ารออนุมัติจะมีปุ่ม อนุมัติ / ไม่อนุมัติ |
| ผู้อนุมัติกดปุ่ม | Flex ผลการพิจารณา (คนอื่นกดจะได้ข้อความแจ้งว่าไม่มีสิทธิ์) |
| พิมพ์ `ขออนุญาตออกนอกสถานที่` | Flex สรุปการออกนอกสถานที่วันนี้ (ยังไม่กลับ / อนุมัติแล้ว / รออนุมัติ พร้อมรายชื่อ เวลา สถานที่) และปุ่มยื่นคำขอ |
| พิมพ์ `ลิงก์ขอออก` | การ์ดพร้อมปุ่มเปิดหน้าเว็บ |
| `ผูกบัญชี ชื่อ-สกุล` (ผู้อนุมัติ ทำครั้งเดียว) | ผูกบัญชี LINE กับชื่อในรายชื่อ เพื่อให้กดอนุมัติได้ |

ระบบนี้ตอบ**เฉพาะ** กรณีข้างบน ข้อความและ event อื่นทั้งหมดไม่ตอบ และถ้าตั้งค่าไว้จะส่งต่อให้ระบบเดิม (ดูหัวข้อถัดไป)

## ใช้บอตร่วมกับระบบเดิม (webhook ถูกใช้อยู่แล้ว)

LINE OA ตั้ง webhook ได้ URL เดียว และกลุ่ม LINE มีบอตได้ตัวเดียว ระบบนี้จึงทำหน้าที่เป็น**ตัวรับหน้า**:

```
LINE ──webhook──> Apps Script (ระบบนี้)
                    ├─ event ของระบบขอออกนอกสถานที่ → ตอบเอง (Reply)
                    └─ event อื่นทั้งหมด → ส่งต่อไป webhook เดิม (เซ็น X-Line-Signature ใหม่)
```

event ของระบบนี้ไม่ถูกส่งต่อ และ event อื่นระบบนี้ไม่ตอบ จึงไม่ตอบชนกัน
postback ของระบบนี้ขึ้นต้นด้วย `leave=` เพื่อแยกจากปุ่มของระบบเดิม

**ขั้นตอนตั้งค่า**
1. จด URL webhook ปัจจุบันจาก LINE Developers > Messaging API > Webhook URL (ของระบบเดิม)
2. ใน Script properties เพิ่ม
   - `FORWARD_WEBHOOK_URL` = URL webhook เดิมจากข้อ 1
   - `LINE_CHANNEL_SECRET` = Channel secret (LINE Developers > Basic settings)
3. รันฟังก์ชัน `testForward` ใน Apps Script ถ้า log ไม่มี error แปลว่าระบบเดิมรับได้
4. เปลี่ยน Webhook URL ใน LINE Developers เป็น URL `/exec` ของระบบนี้ (หรือ URL ของ Cloudflare Worker ถ้าตั้งตามหัวข้อ “แก้ error 302”)
5. ทดสอบใช้งานระบบเดิมตามปกติ (เช่นคำสั่งหรือ Rich menu เดิม) ว่ายังตอบได้

**ย้อนกลับ:** ถ้ามีปัญหา เปลี่ยน Webhook URL ใน LINE Developers กลับเป็น URL เดิม ระบบเดิมจะทำงานเหมือนก่อนทันที

**ข้อควรทราบ**
- ระบบเดิมจะได้รับ event ช้าลงเล็กน้อย (ประมาณ 1–2 วินาทีจากการผ่าน Apps Script)
- ถ้า Apps Script ล่มหรือโควตาเต็ม ระบบเดิมจะไม่ได้รับ event ไปด้วย (UrlFetch ของบัญชี Google ทั่วไปได้ 20,000 ครั้ง/วัน, Google Workspace 100,000 ครั้ง/วัน — 1 ข้อความในกลุ่ม = 1 ครั้ง)
- ระบบเดิมที่ตรวจ `X-Line-Signature` ใช้ได้ปกติ แต่ถ้าระบบเดิมจำกัด IP ผู้ส่งให้เป็นของ LINE เท่านั้น จะรับไม่ได้
- ระบบเดิมจะไม่เห็นข้อความที่มีรหัสคำขอ (`LV-...`), `ลิงก์ขอออก`, `ผูกบัญชี ...` และปุ่ม `leave=` ของระบบนี้

## ข้อมูลใน Google Sheet

- **Users** (ผู้ดูแลกรอกเอง): ชื่อ-สกุล, ตำแหน่ง, สิทธิ์ (`teacher` / `approver` / `admin`), LINE userId (ระบบกรอกให้เมื่อผู้อนุมัติพิมพ์ `ผูกบัญชี`), **รหัสเข้าใช้งาน**
- **Requests**: รหัสคำขอ, บันทึกเมื่อ, ชื่อ-สกุล, ตำแหน่ง, วันที่ออก, เวลาออก, กำหนดกลับ, สถานที่, เหตุผล, สถานะ, ผู้พิจารณา, พิจารณาเมื่อ, กลับถึงโรงเรียนเมื่อ, หมายเหตุ

ใช้ Pivot table หรือกราฟจากชีต Requests ทำรายงานรายเดือนได้ทันที

## โครงสร้างไฟล์

```
index.html          หน้าเว็บ (GitHub Pages) — HTML/CSS/JS ในไฟล์เดียว เรียก API ด้วย fetch
config.js           ตั้งค่าหน้าเว็บ: apiUrl = URL /exec ของ Apps Script
src/                โค้ด Apps Script (API + webhook LINE)
  appsscript.json   การตั้งค่าโปรเจกต์ (เขตเวลา Asia/Bangkok, Web app)
  Config.js         ชื่อโรงเรียน ชื่อกลุ่ม LINE รายการภารกิจ คอลัมน์ในชีต
  Main.js           doPost: รับ API จากหน้าเว็บ และ webhook LINE, Flex ของคำขอ
  Relay.js          ส่งต่อ event อื่นให้ระบบเดิมที่ใช้บอตตัวเดียวกัน
  Service.js        ตรรกะหลัก: ยื่น/ยกเลิก/อนุมัติ/แจ้งกลับ, ตรวจข้อมูล, ข้อความแจ้งเข้ากลุ่ม
  Api.js            API ที่หน้าเว็บเรียก (apiLogin, apiInit, apiSubmit, apiMine, apiCancel, apiReturn, apiToday)
  Auth.js           เข้าสู่ระบบด้วยรหัส และ session token (HMAC)
  Line.js           เรียก Reply API, สร้าง Flex, วันที่แบบไทย
  Sheet.js          อ่าน/เขียน Google Sheet
  Setup.js          สร้างชีตและหัวตาราง (setup), สร้างรหัสเข้าใช้งาน และทดสอบ token
cloudflare-worker/
  worker.js         ตัวรับ webhook ที่ตอบ LINE เป็น 200 แล้วส่งต่อให้ Apps Script (แก้ error 302)
```

## วิธีติดตั้ง

### 1. LINE Official Account
ใช้ LINE OA ตัวเดิมที่อยู่ในกลุ่มบุคลากรได้เลย ต้องใช้:
- **Channel access token (long-lived)** — LINE Developers > Messaging API
- **Channel secret** — LINE Developers > Basic settings (ใช้เมื่อส่งต่อ webhook ให้ระบบเดิม)

ถ้าเป็น OA ใหม่: เปิด **Allow bot to join group chats** และใน LINE Official Account Manager เปิด **Webhook**

### 2. Google Sheet และ Apps Script
1. สร้าง Google Sheet ใหม่ > เมนู **ส่วนขยาย > Apps Script**
2. สร้างไฟล์ตามโฟลเดอร์ `src/` แล้วคัดลอกโค้ดไปวาง:
   ไฟล์ **Script** ชื่อ `Config`, `Main`, `Auth`, `Relay`, `Service`, `Api`, `Line`, `Sheet`, `Setup` (ไม่มีไฟล์ HTML — หน้าเว็บอยู่บน GitHub Pages)
   - ใน **Project Settings** ติ๊ก *Show "appsscript.json"* แล้วคัดลอก `src/appsscript.json` ไปวางทับ
   - หรือใช้ [clasp](https://github.com/google/clasp): คัดลอก `.clasp.json.example` เป็น `.clasp.json` ใส่ Script ID แล้วรัน `clasp push`
3. แก้ `SCHOOL_NAME`, `LINE_GROUP_NAME` และ `WEB_URL` (URL หน้าเว็บ GitHub Pages) ใน `Config.js`
4. **Project Settings > Script properties** เพิ่ม `LINE_CHANNEL_ACCESS_TOKEN`
   (ไม่บังคับ: `LINE_BOT_USER_ID` = Bot user ID `U...` เพื่อกรอง webhook ปลอม)
5. เลือกฟังก์ชัน `setup` แล้วกด **Run** (อนุญาตสิทธิ์ครั้งแรก) ระบบจะสร้างชีต Users และ Requests
6. กรอก**รายชื่อบุคลากร**ในชีต Users (ชื่อ-สกุล, ตำแหน่ง) และตั้งสิทธิ์ผู้บริหารเป็น `approver` หรือ `admin`
7. สร้าง**รหัสเข้าใช้งาน**: เปิดชีตแล้วเลือกเมนู **ระบบออกนอกสถานที่ > สร้างรหัสเข้าใช้งานให้คนที่ยังไม่มี**
   ระบบสุ่มรหัส 6 หลักไม่ซ้ำกันให้ทุกคนที่ยังไม่มีรหัส แล้วแจ้งรหัสให้ครูแต่ละคน**เป็นการส่วนตัว**
   - จะกำหนดรหัสเองก็ได้ (อย่างน้อย 4 ตัว ห้ามซ้ำกัน) ถ้ารหัสมีตัวอักษร ให้ตั้ง `numericCode: false` ใน `config.js`
   - ครูลืมรหัส: ผู้ดูแลดูหรือเปลี่ยนรหัสในชีตได้เลย
   - **เปลี่ยนรหัสของใคร = คนนั้นถูกออกจากระบบทุกเครื่องทันที** (ใช้เมื่อรหัสรั่วหรือเครื่องหาย)
   - `approver` อนุมัติคำขอของตัวเองไม่ได้
   - `admin` อนุมัติได้ทุกคำขอ

### 3. Deploy เป็น Web app
1. **Deploy > New deployment > Web app** — Execute as: **Me**, Who has access: **Anyone**
2. คัดลอก URL ที่ลงท้ายด้วย `/exec` แล้วใส่ใน `config.js` ที่รากของ repo (`apiUrl: 'https://script.google.com/macros/s/.../exec'`) แล้ว commit/push
   GitHub Pages จะอัปเดตหน้าเว็บภายในไม่กี่นาที (เปิด URL `/exec` ตรง ๆ จะเห็นข้อความ “API … ทำงานปกติ”)
3. ถ้า webhook ของ OA ถูกใช้โดยระบบอื่นอยู่ ให้ทำตามหัวข้อ “ใช้บอตร่วมกับระบบเดิม” **ก่อน** เปลี่ยน Webhook URL
   ถ้าไม่มีระบบอื่น นำ URL ไปใส่ LINE Developers > Messaging API > **Webhook URL** แล้วเปิด **Use webhook** ได้เลย

> Apps Script ตอบ webhook ด้วย **302** เสมอ LINE จึงแจ้ง error *“The webhook returned an HTTP status code other than 200 (302 Found)”*
> ระบบยังทำงานได้ แต่แนะนำให้ตั้ง **Cloudflare Worker** คั่นหน้าเพื่อให้ LINE ได้ 200 (ดูหัวข้อ “แก้ error 302 ด้วย Cloudflare Worker”)
>
> หน้าเว็บเรียก Apps Script แบบ `POST` (Content-Type `text/plain`) ซึ่ง Apps Script ตอบกลับพร้อมอนุญาต CORS ให้อยู่แล้ว
> ต้อง Deploy แบบ **Who has access: Anyone** ไม่เช่นนั้นหน้าเว็บจะขึ้นว่า “API ตอบกลับไม่ถูกต้อง”
>
> เมื่อแก้โค้ด ต้อง **Deploy > Manage deployments > แก้ไข > Version: New version** เพื่อให้ URL เดิมใช้โค้ดใหม่

### 4. ตั้งค่ากลุ่ม LINE
1. ตรวจว่าบอตอยู่ใน**กลุ่มบุคลากร** (ชื่อตรงกับ `LINE_GROUP_NAME`) แล้วพิมพ์ `ลิงก์ขอออก` บอตจะส่งการ์ดพร้อมลิงก์หน้าเว็บ
2. ผู้บริหารแต่ละคน แอดบอตเป็นเพื่อน แล้วพิมพ์ในแชตส่วนตัวครั้งเดียว: `ผูกบัญชี ชื่อ-สกุล` (ตรงกับชีต Users)
3. (แนะนำ) ปักหมุดลิงก์หน้าเว็บในกลุ่ม หรือสร้าง **Rich menu** ปุ่มชนิด **ลิงก์** ไปที่หน้าเว็บ `https://pdrweb-system.github.io/tempolary-leave/`

## แก้ error 302 ด้วย Cloudflare Worker

Apps Script ส่ง `302 Found` ทุกครั้งที่รับ POST (ข้อจำกัดของ Google แก้ในโค้ด Apps Script ไม่ได้)
โค้ดยังทำงานครบ แต่ LINE นับเป็น error และถ้าเปิด **Webhook redelivery** LINE จะส่ง event ซ้ำ
(ระบบนี้ทิ้ง event ที่เป็นการส่งซ้ำแล้ว จึงไม่ทำงานซ้ำ แต่หน้า LINE Developers จะยังขึ้น error)

วิธีแก้คือให้ LINE ส่ง webhook ไปที่ Cloudflare Worker (ฟรี) ซึ่งตอบ **200** ทันที แล้วส่งต่อให้ Apps Script ในเบื้องหลัง
และ Worker **ตรวจ `X-Line-Signature` ของจริง**ได้ (Apps Script ทำไม่ได้) จึงปลอดภัยขึ้นด้วย

```
LINE ──> Cloudflare Worker (ตอบ 200, ตรวจลายเซ็น) ──> Apps Script ──> ระบบเดิม (ถ้าตั้งส่งต่อ)
```

**ขั้นตอน**
1. สมัคร/เข้า [Cloudflare Dashboard](https://dash.cloudflare.com/) > **Workers & Pages** > **Create** > **Create Worker** ตั้งชื่อ เช่น `line-leave-webhook` > **Deploy**
2. กด **Edit code** ลบโค้ดเดิม วางโค้ดจาก [`cloudflare-worker/worker.js`](cloudflare-worker/worker.js) แล้วกด **Deploy**
3. **Settings > Variables and Secrets** เพิ่ม
   - `GAS_URL` = URL `/exec` ของ Apps Script
   - `LINE_CHANNEL_SECRET` (ชนิด Secret) = Channel secret จาก LINE Developers > Basic settings
   - `RELAY_KEY` (ชนิด Secret) = ข้อความสุ่มยาว ๆ ที่คิดขึ้นเอง
4. ใน Apps Script > Script properties เพิ่ม `RELAY_KEY` = ค่าเดียวกับข้อ 3
   (ตั้งแล้ว Apps Script จะรับ webhook เฉพาะที่มาผ่าน Worker — หน้าเว็บยังเรียก API ได้ตามปกติ)
5. LINE Developers > Messaging API > **Webhook URL** = URL ของ Worker (เช่น `https://line-leave-webhook.<ชื่อบัญชี>.workers.dev`) แล้วกด **Verify** ต้องขึ้น **Success**
6. ทดสอบส่งข้อความในกลุ่ม ทั้งของระบบนี้และของระบบเดิม

**ย้อนกลับ:** เปลี่ยน Webhook URL กลับเป็น URL `/exec` และลบ Script property `RELAY_KEY`

## บอตไม่ตอบ? ตรวจสอบด้วย diagnose

ในชีตเลือกเมนู **ระบบออกนอกสถานที่ > ตรวจสอบการเชื่อมต่อ LINE** (หรือรัน `diagnose` ใน Apps Script editor แล้วดู Execution log)
ระบบจะตรวจ token, `LINE_BOT_USER_ID`, Webhook URL/Use webhook, `RELAY_KEY`, ชีต, ให้ LINE ยิง webhook ทดสอบมาที่สคริปต์,
ตรวจรูปแบบ Flex และแสดง webhook/reply ครั้งล่าสุด พร้อมบอกวิธีแก้แต่ละข้อ

สาเหตุที่พบบ่อย: แก้โค้ดแล้วไม่ได้ **Deploy > New version**, Deploy ไม่ได้ตั้ง *Anyone*, Webhook URL ลงท้าย `/dev`,
ตั้ง `RELAY_KEY` โดยไม่ได้ใช้ Worker, หรือ `LINE_BOT_USER_ID` ใส่เป็น @ID แทน `U...`

## ความปลอดภัยและข้อจำกัด
- ครูเข้าสู่ระบบด้วยรหัสเข้าใช้งาน ทุกคำสั่งตรวจตัวตนที่ฝั่ง Apps Script จาก session token ที่เซ็นด้วย HMAC
  (ไม่เชื่อชื่อที่หน้าเว็บส่งมา) ครูจึงเห็นและแก้ไขได้เฉพาะคำขอของตนเอง
- ในเครื่องเก็บเฉพาะ session token ไม่เก็บรหัส ถ้าต้องการให้ทุกคนออกจากระบบพร้อมกัน ให้ลบ Script property `AUTH_SECRET`
- กรอกรหัสผิดระบบจะหน่วงเวลา 1.5 วินาทีเพื่อลดการเดารหัส แต่รหัสยังเก็บเป็นข้อความในชีต จึงต้องจำกัดสิทธิ์เปิดชีตเฉพาะผู้ดูแล
- **การอนุมัติ**ตรวจตัวตนจากบัญชี LINE ที่ผูกไว้ทุกครั้ง ผู้ไม่มีสิทธิ์กดอนุมัติไม่ได้
- หากผู้อนุมัติเปลี่ยนบัญชี LINE ให้ผู้ดูแลลบค่าในคอลัมน์ LINE userId แล้วให้พิมพ์ `ผูกบัญชี` ใหม่
- Apps Script อ่าน header `X-Line-Signature` ไม่ได้ จึงตรวจลายเซ็นของ LINE ไม่ได้ ให้ตั้ง `LINE_BOT_USER_ID` เพื่อกรองชั้นหนึ่ง
- จำกัดสิทธิ์แก้ไข Google Sheet ให้เฉพาะผู้ดูแลระบบ
