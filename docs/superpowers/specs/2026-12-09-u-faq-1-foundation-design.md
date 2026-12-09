# U-FAQ ฉบับที่ 1: ฐานระบบและเนื้อหา

วันที่: 2026-12-09
ภาพรวมโครงการและการตัดสินใจ: `2026-12-09-u-faq-overview.md`

## 1. ขอบเขต

เมื่อฉบับนี้เสร็จ ระบบทำสิ่งต่อไปนี้ได้

- เจ้าหน้าที่ login แล้วจัดการหมวดหมู่และบทความ (FAQ และคู่มือ) เป็นภาษาไทยและอังกฤษ
- เจ้าหน้าที่กดให้ AI ร่างคำแปลภาษาอังกฤษ ตรวจแก้ แล้วเผยแพร่
- บุคคลทั่วไปเปิด Portal อ่านตามหมวด และค้นหาแบบผสมได้ทั้งสองภาษา
- ผู้ใช้ทั่วไป login ได้ด้วย Microsoft 365 หรือลิงก์ทางอีเมล และลบบัญชีของตัวเองได้
- ADMIN จัดการรายชื่อเจ้าหน้าที่และค่าตั้งของระบบ
- บทความที่เผยแพร่ถูกทำ embedding ผ่านคิวงาน และมีฟังก์ชัน `searchKnowledge` พร้อมให้ chatbot ใช้

ไม่อยู่ในฉบับนี้: การส่งและตอบคำถาม, ไฟล์แนบ, หน้า "คำถามของฉัน" (ฉบับที่ 2) และ chatbot (ฉบับที่ 3)

## 2. Stack และกระบวนการที่รัน

| ส่วน | เทคโนโลยี |
|---|---|
| เว็บ | Next.js 16 (App Router), React 19, TypeScript, Node 22 |
| UI | Tailwind 4, shadcn, lucide-react, TanStack Query, TipTap, sonner |
| ฐานข้อมูล | PostgreSQL 16 + pgvector + `pg_trgm`, Prisma 7 |
| Auth | better-auth |
| คิวงาน | BullMQ 5 + Redis (ioredis) |
| AI | `@google/genai` |
| อีเมล | nodemailer (SMTP) |
| ตรวจข้อมูล | zod |
| ทดสอบ | Vitest, Playwright |

รุ่นของแพ็กเกจที่ใช้ร่วมกับ U-Course-Builder ให้ตรึงตาม `package.json` ของต้นทาง ณ วันที่เริ่มสร้าง (เช่น `next` 16.4.6, `better-auth` 1.7.14, `prisma` 7.10, `bullmq` 5.71, `zod` 4.6) และใช้ image `pgvector/pgvector:pg16` กับ `redis:7-alpine` เหมือนต้นทาง

Docker Compose มีห้าบริการ

- **db** PostgreSQL จาก image `pgvector/pgvector`
- **redis** คิวงานและตัวนับ rate limit
- **web** แอป Next.js
- **worker** กระบวนการ Node แยก (`npm run worker`) ใช้ image เดียวกับ web รันงานจากคิว
- **mailpit** รับอีเมลระหว่างพัฒนาเท่านั้น

ฐานข้อมูลต้องสร้างด้วย encoding UTF-8 และ `LC_CTYPE` ที่ไม่ใช่ `C` มิฉะนั้น `pg_trgm` จะไม่สร้าง trigram ให้ตัวอักษรไทย มี integration test ยืนยันเรื่องนี้ (ข้อ 11)

## 3. โครงสร้างโฟลเดอร์

```
src/
  app/
    [locale]/            Portal: หน้าแรก, c/[slug], a/[slug], search, login, account, privacy
    admin/               Admin: articles, categories, users, settings
    api/v1/public/       API ที่ไม่ต้อง login
    api/v1/admin/        API ของเจ้าหน้าที่
    api/auth/            ปลายทางของ better-auth
  features/
    articles/            หมวดหมู่และบทความ: service, validation, UI ของ Admin และ Portal
    search/              chunker, การทำดัชนี, vector store, การค้นแบบผสม
    translation/         ร่างคำแปลด้วย AI
    auth/                ค่าตั้ง better-auth, requireRole, การจัดการผู้ใช้
    settings/            ค่าตั้งของระบบ
  shared/
    components/          ชิ้น UI พื้นฐาน
    lib/ai/              interface ของผู้ให้บริการ AI, ตัวเชื่อม Gemini, ตัวจำลอง, บันทึกการใช้
    lib/i18n/            ตัวแปลข้อความ UI
    lib/jobs/            การเชื่อม BullMQ และการลงทะเบียนงาน
    lib/                 prisma, อีเมล, rate limit, errors, api-response, slug, text
worker.ts                จุดเริ่มของ worker
prisma/                  schema และ migrations
```

แต่ละ feature เปิดให้ส่วนอื่นใช้ผ่านสองไฟล์เท่านั้น: `index.ts` (ใช้ได้ฝั่ง client) และ `server.ts` (เฉพาะฝั่ง server) ไฟล์ภายใน feature ห้าม import ข้าม feature โดยตรง

## 4. ข้อมูล

ทุกตารางใช้ `id` เป็น UUID และมี `createdAt`, `updatedAt` ค่า locale มีสองค่า: `th` และ `en`

### ผู้ใช้และ session

ตาราง `user`, `session`, `account`, `verification` ตามที่ better-auth กำหนด โดย `user` เพิ่มคอลัมน์

| คอลัมน์ | ค่า |
|---|---|
| `role` | `ADMIN`, `STAFF`, `USER` (ค่าตั้งต้น `USER`) |
| `isActive` | boolean ค่าตั้งต้น true บัญชีที่ปิดอยู่ login ไม่ได้และ session ถูกยกเลิก |
| `locale` | ภาษาที่ผู้ใช้เลือก |

### Category และ CategoryTranslation

- **Category** `slug` (ไม่ซ้ำ, ตัวอักษรละติน, ใช้ร่วมทุกภาษา), `icon`, `sortOrder`, `isActive`
- **CategoryTranslation** `categoryId`, `locale`, `name`, `description` ไม่ซ้ำที่ (`categoryId`, `locale`)

หมวดหมู่ต้องมีชื่อภาษาไทยเสมอ ชื่ออังกฤษเว้นได้ และ Portal ภาษาอังกฤษแสดงชื่อไทยแทนเมื่อไม่มี

### Article และ ArticleTranslation

- **Article** `categoryId` (เว้นได้ ลบหมวดแล้วเป็น null), `type` (`FAQ` หรือ `GUIDE`), `sortOrder`, `viewCount`, `sourceQuestionId` (UUID เว้นได้ ยังไม่มี foreign key จนกว่าฉบับที่ 2 จะสร้างตารางคำถาม), `createdById`
- **ArticleTranslation** หนึ่งแถวต่อภาษาของบทความ

| คอลัมน์ | ความหมาย |
|---|---|
| `articleId`, `locale` | ไม่ซ้ำที่คู่นี้ |
| `title`, `excerpt` | หัวข้อและคำโปรย ถ้าไม่กรอก excerpt ใช้ 200 ตัวอักษรแรกของเนื้อหา |
| `slug` | ไม่ซ้ำที่ (`locale`, `slug`) สร้างจากหัวข้อด้วย `generateSlug` ตอนสร้างครั้งแรก และไม่เปลี่ยนเมื่อแก้หัวข้อ |
| `content` | HTML ที่ผ่านการ sanitize แล้ว |
| `contentText` | ข้อความล้วนที่สกัดจาก `content` ใช้กับ `pg_trgm` |
| `status` | `DRAFT` หรือ `PUBLISHED` |
| `publishedAt` | เวลาที่เผยแพร่ครั้งแรก |
| `aiDrafted` | true เมื่อ AI ร่างและยังไม่มีคนบันทึกทับ |
| `indexStatus` | `NONE`, `PENDING`, `READY`, `FAILED` |
| `indexError`, `indexedAt` | ข้อความผิดพลาดล่าสุดและเวลาที่ทำดัชนีสำเร็จ |
| `updatedById` | ผู้แก้ไขล่าสุด |

กฎของบทความ

- ทุกบทความต้องมีฉบับภาษาไทย ฉบับอังกฤษมีหรือไม่มีก็ได้
- สถานะแยกกันต่อภาษา ฉบับไทยเผยแพร่ได้ขณะที่ฉบับอังกฤษยังเป็นร่าง
- ฉบับอังกฤษเผยแพร่ได้เมื่อฉบับไทยเผยแพร่อยู่เท่านั้น การเปลี่ยนฉบับไทยกลับเป็นร่างจะเปลี่ยนฉบับอังกฤษเป็นร่างด้วย

### ArticleChunk

`translationId` (ลบตาม translation), `articleId`, `locale`, `chunkIndex`, `chunkText`, `contentHash` (SHA-256 ของ `chunkText`), `embedding vector(768)`

- ไม่ซ้ำที่ (`translationId`, `chunkIndex`)
- ดัชนี HNSW แบบ cosine บน `embedding`
- มีเฉพาะชิ้นของ translation ที่สถานะ `PUBLISHED`

### ตารางอื่น

- **Setting** `key` (ไม่ซ้ำ), `value` (JSON) คีย์ในฉบับนี้: `siteName` (th/en), `contactEmail`, `privacyPolicy` (HTML th/en)
- **AiUsage** `feature` (`EMBED_DOCUMENT`, `EMBED_QUERY`, `TRANSLATE`), `model`, `inputTokens`, `outputTokens`, `createdAt`
- **SearchLog** `query`, `locale`, `resultCount`, `createdAt` ไม่เก็บ IP หรือตัวตนผู้ค้น

ข้อมูลของคิวงานและตัวนับ rate limit อยู่ใน Redis ไม่อยู่ในฐานข้อมูลนี้

## 5. Auth และสิทธิ์

### ช่องทาง login

| ช่องทาง | ใครใช้ได้ | เงื่อนไข |
|---|---|---|
| Microsoft 365 (Entra ID, OIDC, จำกัด tenant ของจุฬาฯ) | ทุกบทบาท | เปิดเมื่อมีค่า `ENTRA_*` ครบ |
| ลิงก์เข้าสู่ระบบทางอีเมล | เฉพาะ `USER` | ลิงก์ใช้ได้ครั้งเดียว หมดอายุใน 15 นาที |
| อีเมล + รหัสผ่าน | เฉพาะบัญชีที่สร้างด้วยสคริปต์ | ใช้กับ ADMIN สำรองและบัญชีทดสอบ ไม่มีหน้าสมัครหรือหน้าลืมรหัสผ่าน |

- ทุกบทบาทใช้หน้า `/[locale]/login` เดียวกัน บทบาทของบัญชีเป็นตัวกำหนดว่าเข้า `/admin` ได้หรือไม่
- ถ้าอีเมลที่ขอลิงก์เป็นของบัญชี `STAFF` หรือ `ADMIN` ระบบไม่ส่งลิงก์ แต่ตอบข้อความเดียวกับกรณีปกติ เพื่อไม่เปิดเผยว่าอีเมลใดเป็นเจ้าหน้าที่
- อีเมลใหม่ที่ login สำเร็จครั้งแรกได้บัญชีบทบาท `USER` อัตโนมัติ

### การเป็นเจ้าหน้าที่

SSO ยืนยันตัวตนเท่านั้น ไม่ได้ให้สิทธิ์

1. ADMIN เพิ่มอีเมลและบทบาท (`STAFF` หรือ `ADMIN`) ในหน้า `/admin/users` ระบบสร้างแถว `user` ไว้ล่วงหน้า
2. เมื่อเจ้าของอีเมล login ด้วย Microsoft 365 ครั้งแรก บัญชี Microsoft ถูกผูกกับแถวนั้นตามอีเมล
3. ADMIN เปลี่ยนบทบาทหรือปิดบัญชีได้ ระบบไม่ยอมให้ปิดหรือลดบทบาท ADMIN ที่ยังใช้งานได้คนสุดท้าย

ADMIN คนแรกและ ADMIN สำรองสร้างด้วย `npm run admin:create` ซึ่งรับอีเมลและรหัสผ่านจากบรรทัดคำสั่ง

### สิทธิ์

| การกระทำ | USER | STAFF | ADMIN |
|---|---|---|---|
| อ่านและค้น Portal | ได้ (รวมผู้ไม่ login) | ได้ | ได้ |
| แก้โปรไฟล์และลบบัญชีตัวเอง | ได้ | ได้ | ได้ |
| จัดการหมวดหมู่และบทความ, สั่งร่างคำแปล, สั่งทำดัชนีใหม่ | ไม่ได้ | ได้ | ได้ |
| จัดการผู้ใช้และค่าตั้ง | ไม่ได้ | ไม่ได้ | ได้ |

การตรวจสิทธิ์อยู่ที่ฟังก์ชันเดียว `requireRole(...roles)` ใน `features/auth/server.ts` ทุก API ใต้ `/api/v1/admin` และ layout ของ `/admin` เรียกฟังก์ชันนี้

## 6. สองภาษา

### ข้อความ UI

พอร์ต `translate.ts`, `config.ts`, `client.tsx`, `server.ts` จาก `src/shared/lib/i18n` ของต้นทาง ข้อความอยู่ในไฟล์ TypeScript ต่อกลุ่มหน้า มี test ตรวจว่าทุกคีย์มีครบทั้งสองภาษา

- **Portal** ใช้ภาษาจาก URL: `/th/...` และ `/en/...` การเข้า `/` พาไปตาม cookie ภาษา ถ้าไม่มีใช้ header `Accept-Language` ถ้าไม่ตรงทั้งคู่ใช้ `th`
- **Admin** ใช้ภาษาจาก cookie ค่าตั้งต้น `th` URL ไม่มีรหัสภาษา

### เนื้อหา

- URL บทความ: `/[locale]/a/[slug]` โดย slug เป็นของภาษานั้น
- เมื่อเปิดบทความใน `/en` แต่ไม่มีฉบับอังกฤษที่เผยแพร่ ระบบแสดงฉบับไทยพร้อมแถบแจ้งว่ายังไม่มีคำแปล
- หน้าบทความใส่ `hreflang` ชี้ไปยังฉบับอีกภาษาเมื่อมีทั้งสองฉบับ

### ร่างคำแปลด้วย AI

1. ในฟอร์มบทความ แท็บภาษาอังกฤษมีปุ่ม "ร่างคำแปลด้วย AI" ใช้ได้เมื่อฉบับไทยมีเนื้อหา และฉบับอังกฤษไม่ได้อยู่ในสถานะ `PUBLISHED`
2. ถ้าฉบับอังกฤษมีเนื้อหาอยู่แล้ว ระบบถามยืนยันก่อนเขียนทับ
3. ระบบส่งงาน `translate-draft` เข้าคิว worker ส่งหัวข้อ excerpt และ HTML ของฉบับไทยให้โมเดล โดยสั่งให้คงโครงสร้าง HTML เดิม
4. ผลลัพธ์ผ่านการ sanitize แล้วบันทึกเป็นฉบับอังกฤษสถานะ `DRAFT` และ `aiDrafted = true`
5. เมื่อเจ้าหน้าที่บันทึกฉบับอังกฤษ `aiDrafted` เป็น false ฉบับที่ `aiDrafted` ยังเป็น true เผยแพร่ไม่ได้

แปลทิศทางเดียวจากไทยเป็นอังกฤษ ฟอร์มแสดงสถานะ กำลังแปล, เสร็จ, หรือล้มเหลวพร้อมปุ่มลองใหม่

## 7. คิวงาน

เว็บส่งงานเข้า BullMQ และ worker เป็นผู้รัน งานทุกชนิดทำซ้ำได้โดยผลลัพธ์ไม่เปลี่ยน และลองใหม่สูงสุด 3 ครั้งโดยเว้นช่วงเพิ่มขึ้น

| งาน | ข้อมูลที่ส่ง | สิ่งที่ทำ |
|---|---|---|
| `index-translation` | `translationId` | ทำดัชนีของ translation หนึ่งฉบับ (ข้อ 8) |
| `translate-draft` | `articleId` | ร่างคำแปลอังกฤษ (ข้อ 6) |
| `send-email` | ผู้รับ, แม่แบบ, ตัวแปร, locale | ส่งอีเมลผ่าน SMTP |
| `sweep-pending-index` | ไม่มี ตั้งเวลาทุก 10 นาที | ส่ง `index-translation` ให้ translation ที่ `PUBLISHED` และค้างที่ `PENDING` เกิน 5 นาที |

## 8. การทำดัชนีและการค้นหา

### ผู้ให้บริการ AI

`shared/lib/ai` เปิด interface เดียว

- `embed(texts, kind)` โดย `kind` เป็น `document` หรือ `query` คืนเวกเตอร์ 768 มิติที่ normalize แล้ว
- `generateText({ system, prompt })` คืนข้อความและจำนวน token

มีสองตัวเชื่อม เลือกด้วย `AI_PROVIDER`: `gemini` (ใช้ `gemini-embedding-001` และโมเดลจาก `GEMINI_TEXT_MODEL`) และ `fake` (ให้ผลคงที่จากเนื้อหา ไม่เรียกเครือข่าย ใช้ใน dev และ test) ทุกการเรียกบันทึกลง `AiUsage`

### การทำดัชนี

เมื่อบันทึก translation เป็น `PUBLISHED` หรือแก้เนื้อหาของฉบับที่เผยแพร่อยู่

1. ใน transaction เดียวกับการบันทึก ตั้ง `indexStatus = PENDING`
2. หลัง commit ส่งงาน `index-translation` ถ้าการส่งงานล้มเหลว งาน `sweep-pending-index` จะเก็บตก
3. worker แบ่ง `content` เป็นชิ้น: แบ่งตามหัวข้อ `h1`–`h3` ก่อน ชิ้นที่ยาวเกิน 2,000 ตัวอักษรแบ่งต่อตามย่อหน้า ทุกชิ้นขึ้นต้นด้วยชื่อหมวดและหัวข้อบทความ
4. เทียบ `contentHash` กับชิ้นเดิม ส่ง embed เฉพาะชิ้นที่ไม่มีหรือเปลี่ยน
5. ใน transaction เดียว เขียนชุดชิ้นใหม่แทนชุดเดิม ตั้ง `indexStatus = READY` และ `indexedAt`
6. ถ้าลองครบแล้วยังล้มเหลว ตั้ง `indexStatus = FAILED` พร้อม `indexError` ชิ้นชุดเดิมยังอยู่

เมื่อ translation เปลี่ยนเป็น `DRAFT` หรือถูกลบ ชิ้นทั้งหมดถูกลบใน transaction เดียวกับการบันทึก และตั้ง `indexStatus = NONE` การค้นหาจึงไม่เห็นเนื้อหาที่ไม่ได้เผยแพร่แม้ worker หยุดทำงาน

ตารางบทความใน Admin แสดงสถานะดัชนีต่อภาษา และมีปุ่ม "ทำดัชนีใหม่" ต่อบทความ

### การค้นหา

ฟังก์ชันแกนสองตัวใน `features/search/server.ts`

- `searchKnowledge({ query, locale, limit })` คืนชิ้นเนื้อหาพร้อม `articleId`, หัวข้อ, slug, locale และคะแนน สำหรับ chatbot ในฉบับที่ 3
- `searchArticles({ query, locale, limit })` คืนรายการบทความพร้อมข้อความช่วงที่ตรงที่สุด สำหรับหน้าค้นหาของ Portal

ขั้นตอนของ `searchArticles`

1. ตรวจคำค้น: ตัดช่องว่าง ยาว 2–200 ตัวอักษร
2. กำหนดชุดเนื้อหาที่ค้น: ฉบับที่เผยแพร่ของ locale ที่ขอ และถ้า locale เป็น `en` รวมฉบับไทยของบทความที่ไม่มีฉบับอังกฤษเผยแพร่
3. ค้นสองทางพร้อมกัน
   - **ความหมาย** embed คำค้น (หมดเวลาที่ 3 วินาที) แล้วหา 30 ชิ้นที่ cosine similarity สูงสุดและไม่ต่ำกว่า 0.35 ยุบเหลืออันดับต่อบทความโดยใช้ชิ้นที่ดีที่สุด
   - **คำตรงตัว** ใช้ `word_similarity` ของ `pg_trgm` กับ `title`, `excerpt`, `contentText` ให้น้ำหนักหัวข้อสูงสุด เอา 30 บทความแรก
4. รวมอันดับด้วย Reciprocal Rank Fusion: คะแนนของบทความคือผลรวมของ `1 / (60 + อันดับ)` จากทั้งสองรายการ
5. คืน 10 บทความแรก พร้อมข้อความจากชิ้นที่ดีที่สุด หรือ excerpt เมื่อบทความมาจากทางคำตรงตัวอย่างเดียว
6. บันทึก `SearchLog`

ค่า 0.35, 30, 60 และ 10 เป็นค่าตั้งต้นที่เก็บเป็นค่าคงที่ในไฟล์เดียว

### API สาธารณะ

| ปลายทาง | หน้าที่ |
|---|---|
| `GET /api/v1/public/categories?locale=` | หมวดที่เปิดอยู่ พร้อมจำนวนบทความที่เผยแพร่ |
| `GET /api/v1/public/articles?locale=&category=&type=` | รายการบทความที่เผยแพร่ |
| `GET /api/v1/public/articles/[slug]?locale=` | บทความหนึ่งเรื่อง และเพิ่ม `viewCount` |
| `GET /api/v1/public/search?q=&locale=` | `searchArticles` จำกัด 30 ครั้งต่อนาทีต่อ IP |

ตัวนับ rate limit เก็บใน Redis จึงถูกต้องแม้รัน web หลายตัว ถ้า Redis ใช้ไม่ได้ การค้นหายังทำงานโดยไม่จำกัดจำนวนครั้ง และบันทึก log

## 9. หน้าจอ

### Portal

| หน้า | เนื้อหา |
|---|---|
| `/[locale]` | ช่องค้นหา, การ์ดหมวดหมู่, บทความที่เปิดอ่านมากที่สุด |
| `/[locale]/c/[slug]` | บทความในหมวด แยกกลุ่ม FAQ กับคู่มือ |
| `/[locale]/a/[slug]` | เนื้อหาบทความ, สารบัญจากหัวข้อ, บทความอื่นในหมวดเดียวกัน |
| `/[locale]/search?q=` | ผลค้นหาพร้อมข้อความช่วงที่ตรง และข้อความเมื่อไม่พบผล |
| `/[locale]/login` | ปุ่ม Microsoft 365 และช่องกรอกอีเมลเพื่อรับลิงก์ |
| `/[locale]/account` | ชื่อ, ภาษา, ออกจากระบบ, ลบบัญชี |
| `/[locale]/privacy` | นโยบายความเป็นส่วนตัวจากค่าตั้ง |

ทุกหน้าของ Portal render ฝั่ง server มี metadata ต่อหน้า และมีตัวสลับภาษาที่พาไปหน้าเดียวกันของอีกภาษา

### Admin

| หน้า | เนื้อหา |
|---|---|
| `/admin/articles` | ตารางบทความ กรองตามสถานะ ชนิด หมวด และสถานะดัชนี แสดงสถานะของแต่ละภาษา |
| `/admin/articles/new`, `/admin/articles/[id]` | ฟอร์มบทความ มีแท็บไทยและอังกฤษ ตัวแก้ไข TipTap ปุ่มร่างคำแปล |
| `/admin/categories` | เพิ่ม แก้ เรียงลำดับ เปิดปิดหมวดหมู่ |
| `/admin/users` | รายชื่อเจ้าหน้าที่ เพิ่มอีเมล เปลี่ยนบทบาท ปิดบัญชี (ADMIN เท่านั้น) |
| `/admin/settings` | ชื่อเว็บไซต์ อีเมลติดต่อ นโยบายความเป็นส่วนตัว (ADMIN เท่านั้น) |

### Theme

ใช้ Liyon แบบเดียวกับ U-Course-Builder พร้อมชุดสีของจุฬาฯ เป็นชุดตั้งต้น (ตัดสินใจ 2026-12-09)

- **ที่มาของ Liyon** พอร์ตสคริปต์ `sync-liyon-theme.ts` จากต้นทาง ดึงจากต้นฉบับ `/Users/jira/Liyon-Theme` เฉพาะไฟล์ที่ U-FAQ ใช้ (palettes, base, glass, shell, compat, auth, admin, pages) ไฟล์ที่ sync มาห้ามแก้ด้วยมือ
- **ชุดสี `chula-pink`** กำหนด token ชุดเดียวกับชุด `royal-blue` ของ Liyon (`--brand`, `--brand-light`, `--brand-deep`, `--brand-ink`, `--brand-glow` และสีพื้น) ทั้งโหมดสว่างและโหมดมืด เก็บในไฟล์ของ U-FAQ เอง ไม่แก้ต้นฉบับ Liyon ตั้ง `data-palette="chula-pink"` ที่ `<html>`
- **สีหลัก** ชมพูจุฬาฯ `#DA5F8E` (RGB 218, 95, 142) ตามตัวอย่างสีที่เจ้าของโครงการให้มา
- **กฎความต่างของสี** ตัวอักษรขาวบน `#DA5F8E` ได้ 3.50:1 จึงใช้ได้เฉพาะตัวอักษรใหญ่ ขอบ ไอคอน และวงโฟกัส ข้อความปกติต้องใช้เฉดเข้มที่ได้อย่างน้อย 4.5:1:
  - `--brand-deep` (ค่าเริ่มต้นที่เสนอ `#BF2C64`, ขาวบนพื้นนี้ 5.59:1) สำหรับพื้นปุ่มที่มีข้อความปกติ
  - `--brand-ink` (ค่าเริ่มต้นที่เสนอ `#A62657`, 6.92:1 บนพื้นขาว) สำหรับลิงก์และข้อความสีบนพื้นสว่าง
- **เทสต์** มี unit test คำนวณค่าความต่างของทุกคู่สีข้อความกับพื้นในชุด `chula-pink` ทั้งสองโหมด และล้มเมื่อต่ำกว่า 4.5:1
- **ฟอนต์** Sarabun สำหรับภาษาไทยและ Inter สำหรับภาษาอังกฤษผ่าน `next/font` เหมือนต้นทาง
- **โลโก้** ต้องได้ไฟล์โลโก้ (SVG) และข้อกำหนดการใช้จากเจ้าของโครงการก่อนเริ่มแผน 1B

## 10. ข้อผิดพลาดและความปลอดภัย

| สถานการณ์ | พฤติกรรม |
|---|---|
| embedding ล้มเหลวตอนทำดัชนี | บทความยังเผยแพร่ สถานะดัชนีเป็น `FAILED` และยังค้นเจอด้วยคำตรงตัว |
| embedding ล้มเหลวหรือหมดเวลาตอนค้นหา | ใช้ผลจากคำตรงตัวอย่างเดียว และบันทึก log |
| โมเดลแปลล้มเหลว | ฉบับอังกฤษเดิมไม่ถูกแตะ ฟอร์มแสดงว่าล้มเหลวพร้อมปุ่มลองใหม่ |
| ส่งอีเมลลิงก์ login ไม่สำเร็จ | งานลองใหม่ตามคิว หน้า login แนะนำให้ขอลิงก์ใหม่หลังไม่ได้รับอีเมล |
| worker หยุดทำงาน | เว็บและการค้นหายังทำงาน งานค้างในคิวและรันต่อเมื่อ worker กลับมา |
| Redis ใช้ไม่ได้ | การอ่านและค้นหายังทำงาน การบันทึกบทความสำเร็จโดยสถานะดัชนีค้างที่ `PENDING` และ `sweep-pending-index` เก็บตกเมื่อ Redis กลับมา ส่วนลิงก์ login ทางอีเมลและการร่างคำแปลแจ้งผู้ใช้ให้ลองใหม่ |
| Microsoft 365 ใช้ไม่ได้ | ADMIN สำรอง login ด้วยรหัสผ่าน ผู้ใช้ทั่วไปใช้ลิงก์ทางอีเมล |

ความปลอดภัย

- HTML ของบทความและนโยบายผ่าน DOMPurify ฝั่ง server ก่อนบันทึก และอีกครั้งก่อนแสดง
- ทุก API ตรวจข้อมูลเข้าด้วย zod และตอบในรูปแบบเดียวจาก `api-response` กับ `handleApiError`
- API ที่เปลี่ยนข้อมูลตรวจ header `Origin` ให้ตรงกับ `APP_URL`
- ระบบใช้เฉพาะ cookie ที่จำเป็น (session และภาษา) จึงไม่มีแถบขอความยินยอม cookie
- การลบบัญชีลบแถว `user`, `session` และ `account` ของผู้ใช้ทันที สำหรับเจ้าหน้าที่ บทความที่เขียนไว้ยังอยู่โดย `createdById` และ `updatedById` เป็น null

## 11. การทดสอบ

เขียน test ก่อนโค้ดในทุกส่วนที่เขียนใหม่

- **Unit** chunker, การเทียบ hash ของชิ้น, Reciprocal Rank Fusion, กฎสถานะของบทความสองภาษา, `requireRole`, กฎ ADMIN คนสุดท้าย, ตัวแปลข้อความ UI และความครบของคีย์สองภาษา
- **Integration กับ PostgreSQL และ Redis จริง** service ของบทความและหมวดหมู่, API routes, การทำดัชนีและการลบชิ้นเมื่อเลิกเผยแพร่, การค้นแบบผสมด้วยผู้ให้บริการ `fake`, และการยืนยันว่า `pg_trgm` จับคู่ข้อความไทยได้
- **E2E** เส้นทางที่ 1: เจ้าหน้าที่ login สร้างบทความไทย ร่างคำแปล ตรวจ เผยแพร่สองภาษา แล้วผู้ใช้ค้นเจอในทั้งสองภาษา เส้นทางที่ 2: ผู้ใช้ขอลิงก์ login เปิดจาก Mailpit เข้าหน้าบัญชี แล้วลบบัญชี

test ไม่เรียก Gemini, Microsoft หรือ SMTP จริง

## 12. การพอร์ตจาก U-Course-Builder

| ต้นทาง | ปลายทาง | สิ่งที่แก้ |
|---|---|---|
| `features/communication/components/help/kb-*.tsx` | `features/articles` | เพิ่มแท็บภาษา, ช่อง `type`, สถานะดัชนี, ปุ่มร่างคำแปล |
| `help-docs-shell.tsx`, `help-docs.ts`, `use-help-article.ts` | `features/articles` และ `app/[locale]` | เพิ่มการค้นหา ตัวสลับภาษา เปลี่ยนเป็น render ฝั่ง server |
| `knowledge-base.service.ts`, `validations/knowledge-base.ts` | `features/articles` | ตัด `tenantId`, แยกตาราง translation, เรียกการทำดัชนี |
| API routes ใต้ `knowledge-base` และ `public/knowledge-base` | `app/api/v1` | ใช้ `requireRole` แทน `requirePermission` |
| `shared/components/liyon/*` และ `components/ui/*` ที่ถูก import จริง | `shared/components` | คัดลอกเฉพาะชิ้นที่ใช้ |
| `content-chunker.service.ts` (`chunkTiptapLesson`, `chunkPlainText`) | `features/search` | รับ HTML ของบทความ ตัดชนิดเนื้อหาอื่นออก |
| `vector-store/pgvector-store.ts`, `types.ts` | `features/search` | ตัด tenant, course, lesson ออก ผูกกับ `ArticleChunk` |
| `shared/lib/ai/embeddings.ts`, `gemini.ts`, `ai-metrics.ts` | `shared/lib/ai` | ย่อเหลือ embedding กับ generate text หลัง interface เดียว |
| `features/ai-tutor/_internal/rag/embedding.queue.ts` | `shared/lib/jobs` และ `features/search` | ใช้รูปแบบคิวและ worker เดิม เปลี่ยนงานเป็นระดับ translation |
| `shared/lib/i18n/{translate,config,client,server}` | `shared/lib/i18n` | Portal อ่านภาษาจาก URL |
| `text.ts`, `errors`, `api-response` | `shared/lib` | ไม่แก้ |
| `slug.ts` | `shared/lib` | เขียนใหม่ให้คงสระและวรรณยุกต์ไทย (ของต้นทางตัดทิ้ง) |

เขียนใหม่: `features/auth`, `features/translation`, การค้นแบบผสม, `shared/lib/jobs`, อีเมล, หน้าผู้ใช้และค่าตั้ง

## 13. ลำดับการสร้าง

แต่ละขั้นจบแล้วรันและทดสอบได้

1. **โครง** Next.js, Prisma, Docker Compose, schema และ migration ทั้งหมด, i18n, BullMQ กับ worker, อีเมลกับ Mailpit
2. **Auth และ theme** พอร์ต Liyon พร้อมชุดสี `chula-pink`, better-auth, สามช่องทาง login, `requireRole`, `admin:create`, หน้า login และหน้าบัญชี
3. **หมวดหมู่และบทความ** หน้า Admin และ Portal สองภาษา ยังไม่มีการค้นหา
4. **ดัชนีและการค้นหา** ผู้ให้บริการ AI, chunker, งานทำดัชนี, `searchKnowledge`, `searchArticles`, หน้าค้นหา
5. **ร่างคำแปลด้วย AI**
6. **ผู้ใช้และค่าตั้ง** หน้า `/admin/users`, `/admin/settings`, หน้านโยบาย

## 14. ค่าตั้งของระบบ

| ตัวแปร | ความหมาย |
|---|---|
| `DATABASE_URL` | การเชื่อม PostgreSQL |
| `REDIS_URL` | การเชื่อม Redis |
| `APP_URL` | URL ภายนอกของระบบ |
| `BETTER_AUTH_SECRET` | คีย์ลงนาม session |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` | เว้นว่างทั้งสามค่าเพื่อปิดปุ่ม Microsoft 365 |
| `AI_PROVIDER` | `gemini` หรือ `fake` |
| `GEMINI_API_KEY`, `GEMINI_TEXT_MODEL` | ใช้เมื่อ `AI_PROVIDER=gemini` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | การส่งอีเมล |

## 15. สิ่งที่ต้องยืนยันตอนทำแผนลงมือสร้าง

รายการเหล่านี้เป็นข้อเท็จจริงภายนอกที่ยังไม่ได้ตรวจ ไม่ใช่การตัดสินใจที่ค้างอยู่

- รหัสโมเดลข้อความของ Gemini ที่ใช้เป็นค่าตั้งต้นของ `GEMINI_TEXT_MODEL` ตรวจกับรายการโมเดลปัจจุบันของ Google และ `text-models.ts` ของต้นทาง
- วิธีที่ better-auth รุ่นปัจจุบันตั้งค่า Entra ID แบบ tenant เดียว, magic link และการผูกบัญชีตามอีเมลที่สร้างไว้ล่วงหน้า
- ข้อกำหนดของหน่วยงาน IT จุฬาฯ ในการลงทะเบียนแอปและ claim ที่ส่งกลับมา (อีเมลอยู่ใน claim ใด)
