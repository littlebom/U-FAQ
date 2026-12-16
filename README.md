# U-FAQ

Knowledge base and FAQ: a public Portal, an Admin area for staff, and content stored for RAG.
Design: `docs/superpowers/specs/`. Plans: `docs/superpowers/plans/`.

## Requirements

Node 22, PostgreSQL 16 or later with pgvector on localhost:5432, `redis-server`, and Mailpit
(`brew install postgresql@17 pgvector redis mailpit`). Docker is needed only for the container deployment.

## First run

Once, create the database user and databases (the user must be able to create the `vector` extension):

```bash
psql -h localhost -d postgres -c "CREATE ROLE ufaq LOGIN SUPERUSER PASSWORD 'ufaq'" \
  -c "CREATE DATABASE ufaq OWNER ufaq" -c "CREATE DATABASE ufaq_test OWNER ufaq"
```

Then:

```bash
cp .env.example .env
npm install
npm run services:local
npm run db:migrate
ADMIN_PASSWORD='choose-a-long-password' npm run admin:create -- --email you@example.com --name "Your Name"
npm run dev
```

`UPLOAD_DIR` (optional) is where question attachments are stored; the default is `.local-services/uploads`.

Open http://localhost:3010 (`npm run dev` serves port 3010; 3000 is left to other projects). Mail sent in development is at http://localhost:8026.

Run the worker in a second terminal:

```bash
npm run worker
```

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Type-check, lint and unit tests |
| `npm run test:db` | Tests against the throwaway database, Redis and Mailpit (needs `npm run services:local`) |
| `npm run test:e2e` | Browser tests on port 3011 against the throwaway database (needs `npm run services:local` and Google Chrome) |
| `npm run db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `npm run mail:test -- you@example.com` | Send a test email through SMTP |
| `npm run admin:create -- --email <email>` | Create an ADMIN (or reset one's password). Password from `ADMIN_PASSWORD` |
| `npm run sync:liyon` | Copy the Liyon theme CSS from `/Users/jira/Liyon-Theme` (never edit the copies) |

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. `npx prisma migrate dev --name <name> --create-only`
3. Read the generated SQL. Delete any `DROP INDEX "article_chunks_embedding_hnsw"` line.
4. `npm run db:migrate`, then `npm run test:db`.

Never run `prisma migrate dev` without `--create-only`: on drift it resets the database.

The app, the seeds and the scripts open every database session in UTC (`src/shared/lib/infra/pg-adapter.mjs`), so times
are stored correctly whatever the server's own `TimeZone` is. Do not add an `options=` parameter to `DATABASE_URL`: it
would replace that setting. A development database that was used before this was added, on a server set to another
zone, holds every time written back then a few hours early (in Bangkok: 7). That is every kind of row: `updatedAt`,
`publishedAt` and `createdAt` of articles and categories show 7 hours early, sign-in sessions end that much sooner and
pending email links are void. Nothing is rewritten: sign in again, and save an article to give it a correct time.

`prisma migrate diff` always prints `DROP INDEX "article_chunks_embedding_hnsw"`: the index is hand-written and Prisma
does not know it. Never copy that line into a migration.

## Signing in

- Staff and admins: Microsoft 365, when `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` and `ENTRA_CLIENT_SECRET` are set.
  Register the redirect URI `<APP_URL>/api/auth/callback/microsoft` in Entra ID. An admin adds staff by email first.
- General users: Microsoft 365 or an email link (read it in Mailpit during development).
- The backup admin: email and password, made by `npm run admin:create`.

## Admin home and frame

Every `/admin` page sits in one frame: a floating top bar (theme, language, who is signed in, sign-out) and a side
menu. Below 1024px the menu opens from the menu button as a dialog. The language button shows the code of the other
language ("EN" / "TH"), here and in the Portal; screen readers hear the full name. "ผู้ใช้" and "ตั้งค่า" show for an admin only, "Chatbot" (`/admin/chat`, see
"Chatbot") for a supervisor or an admin. The
number beside "บทความ" counts AI translation drafts that no person has saved yet.

`/admin` is the overview. Every number is read from the database when the page loads; nothing is cached.

- **Figures:** articles (published means the Thai text is published), published translations per language, drafts,
  AI drafts, categories, total views.
- **ต้องดำเนินการ:** three groups, counted per article: Thai published with no English text, AI drafts waiting for a
  save, a published text whose index failed. The headline counts an article once even when it is in two groups.
  "ดูทั้งหมด" opens `/admin/articles?needs=any|noEnglish|aiDraft|indexFailed`; the same `needs`
  parameter works on `GET /api/v1/admin/articles`.
- **ดัชนีค้นหา:** published translations by index state. "ทำดัชนีที่ล้มเหลวใหม่" calls
  `POST /api/v1/admin/articles/reindex-failed` (staff and admins; at most 500 translations per call).
- **การใช้ AI 30 วันล่าสุด:** calls per day by feature, from the `ai_usage` table. A day is a Bangkok day (the database
  session is UTC). Embedding calls report no tokens, so token totals are those of translation and the chatbot.
- **ผู้ใช้:** counts per role and closed accounts, for an admin only. No name or email is shown.
- **Chatbot:** for a supervisor or an admin: questions today against the daily budget, the share answered and the
  number unanswered in the last 7 days (today and the six Bangkok days before); the last two open `/admin/chat`, the
  unanswered number on the list from that week's first day, so it shows the same total (see "Chatbot").

The chart is plain SVG; the project has no chart package. If the numbers cannot be read, the page says so and the
rest of the admin area keeps working.

## Users and settings

Only an admin sees these two pages; staff get "for administrators only" (HTTP 403).

- `/admin/users`: add a person by email as staff, supervisor or admin before their first Microsoft 365 sign-in,
  change a role, close or reopen an account. Closing an account signs the person out at once and voids their pending
  email links; their articles stay. The last active admin cannot be closed or lowered: the app refuses it (409
  `LAST_ADMIN`) and so does the database (trigger `ufaq_keep_one_admin`), also for changes made with psql.
- `/admin/settings`: the site name in Thai and English (empty: the built-in name), the contact email, and the privacy
  policy shown at `/th/privacy` and `/en/privacy`. English may be empty; the Thai text is then shown with a notice.
  The values are three rows of the `settings` table and take effect at once, with no restart.
- Roles: `USER` < `STAFF` < `SUPERVISOR` < `ADMIN`. Only an admin manages users and settings. A supervisor (and an
  admin) also sees every question at the desk, hands questions to staff, reviews answers and closes questions (spec 2,
  see "Questions").
- `/admin/settings`, card "ระบบคำถาม" in Thai, "Questions" in English: who will be allowed to ask (`OPEN` everyone,
  `LOGIN` signed-in people, `CLOSED` no one; the default is `CLOSED`) and whether a supervisor will review answers
  written by staff before they are sent. Two more rows of the `settings` table (`questionMode`, `answerReview`), saved
  on their own. `questionMode` is read by the Portal; `answerReview` by the desk (see "Questions").

## Questions

The question system (spec 2): a person sends a question from the Portal, staff answer it at the desk, the asker reads
the answer by email, on the question's link page or in their account, and an answer worth keeping becomes a draft FAQ
article. **Open it (`/admin/settings`) only once at least one active SUPERVISOR (or ADMIN) exists and outgoing email
works**: the desk hears of new questions by email, and the asker receives the answer by email.

- `/th/ask`, `/en/ask`: the form. Mode `OPEN` lets anyone ask; a person who is not signed in confirms the address
  through an emailed link before staff see the question. Mode `LOGIN` asks for a sign-in first. Mode `CLOSED` shows a
  notice, and the "ถามเจ้าหน้าที่" entries disappear from the home, search and article pages.
- A signed-in person who asks lands on `/th/account/questions/<id>`, and the email that confirms receipt links there
  (not to a signed link).
- `/th/account/questions`, `/en/account/questions` ("คำถามของฉัน", "My questions"; the card "คำถามของฉัน" on
  `/th/account` opens it): the questions of the signed-in account, newest first, 20 a page, with reference, subject,
  status and date. `/th/account/questions/<id>` shows one of them the way the link page does (status, the question,
  its files, the answer once it is sent, the closing note); its files download through
  `GET /api/v1/account/questions/<id>/attachments/<attachmentId>`. Only the account the question belongs to sees it:
  another account, a missing question and a malformed id all get the same 404. An answer still in "รอตรวจ" is not
  shown, as on the link page. Opening the list first claims the older questions: every question sent without signing
  in from the account's proven address is bound to the account and appears in the list. A claim does not confirm: a
  question never confirmed stays "รอยืนยันอีเมล", and staff see it only once its owner presses "ยืนยันคำถาม", on its
  page in the account or by the emailed link (the desk is then emailed about it as for any new question, and the
  asker is emailed a link to the account page). Only a proven address claims anything: that of an account that signed
  in by an email link or with Microsoft, or that an ADMIN created; a failed claim still shows the list.
- `/th/questions/<id>.<signature>`: the asker's own page of one question. The link is the only key to it, so it is
  never indexed, never sent in a `Referer`, and never logged by the app. A reverse proxy's access log does record
  request paths: exclude or mask `/th/questions/` and `/en/questions/` there. Changing `BETTER_AUTH_SECRET` voids
  every such link.
- Attachments: JPEG, PNG, WebP or PDF, 5 MB each, three per question. The type is read from the file's first bytes.
  Files are stored under `UPLOAD_DIR` with names the server makes, and are served only as downloads.
- Limits, all in `QUESTION_LIMITS` in `src/features/questions/_internal/constants.ts`. Per client address:
  `askAttempt` 20 sends of the form (valid or not) per 10 minutes; `askPerIp` 5 questions per hour; `suggest` 30
  suggestion lookups per minute (the "similar articles" list under the form); `link` 10 requests per minute to the
  question-link page (`/th/questions/…`, `/en/questions/…`) and its APIs (confirming the question, downloading its
  files). Per email address: `askPerEmail` 3 questions per hour. Without Redis, sending a question is refused (503).
  Every per-client limit counts everyone behind one shared outgoing address (a campus NAT or proxy) as one client: an
  institution that sends all its users through one address should raise them before opening the question system.
- Reverse proxy: it must allow request bodies of at least 17 MB (nginx `client_max_body_size 20m;`) and must forward
  `Content-Length` as sent (no chunked re-encoding of the upload), otherwise sending with attachments fails.
- The worker deletes a question that was not confirmed within 7 days, with its files (`sweep-unverified-questions`,
  once a day and at start).
- `/admin/questions`: the desk, with the menu entry "คำถาม" ("Questions") and a count of the work waiting. A
  supervisor or an admin sees every question, in the tabs "รอมอบหมาย", "กำลังตอบ", "รอตรวจ", "ตอบแล้ว" and "ปิดแล้ว",
  assigns questions to staff and closes them without an answer (optionally telling the asker by email). A staff member
  sees only the questions assigned to them ("งานของฉัน", "ที่ฉันตอบแล้ว"), writes the answer, saves drafts and sends it.
- `answerReview` (`/admin/settings`): when on, an answer written by staff goes to "รอตรวจ" first; a supervisor or an
  admin approves and sends it ("อนุมัติและส่ง") or returns it with a note ("ส่งกลับ"). When off, staff send answers
  straight to the asker. An answer a supervisor or admin writes is always sent at once.
- Turning `answerReview` off does not release the answers already in "รอตรวจ": a supervisor or an admin still
  approves or returns each of them.
- New-question and review emails go to every active SUPERVISOR; only while there is none do they go to the active
  ADMINs. Once one SUPERVISOR exists, admins no longer receive them.
- The question page shows the status of the answer email ("กำลังส่ง", "ส่งแล้ว", "ส่งไม่สำเร็จ"), reported by the
  worker. When it failed, or has stayed "กำลังส่ง" for more than 10 minutes, "ส่งอีเมลอีกครั้ง" queues it again. A
  worker that was running before 2C must be restarted.
- Convert to FAQ: on an answered question the panel "บทความ FAQ" offers "แปลงเป็น FAQ" to a supervisor, an admin, and
  the staff member who answered it. It opens `/admin/articles/new?fromQuestion=<id>` with a notice, the question's
  subject as the Thai title, the answer as the Thai text and the question's category when it is still active; nothing
  else is copied (not the question's text, the asker's name or address, nor the files). Check the text for personal
  data before saving: the save (`POST /api/v1/admin/questions/<id>/convert`) always makes a draft, whatever status the
  form says. A question that has an article cannot be converted again (409 `ALREADY_CONVERTED`); if that article is
  deleted, the question can be converted again. Afterwards the panel shows "แปลงเป็นบทความแล้ว" and "เปิดบทความ". Publishing is a separate,
  ordinary article save.
- The admin home (`/admin`) shows the card "คำถาม": for a supervisor or an admin the numbers in "รอมอบหมาย",
  "กำลังตอบ", "รอตรวจ" and "งานของฉัน", for a staff member "งานของฉัน" alone; each number opens its tab of the desk.
- Closing a staff account, or lowering it to `USER`, returns the questions that person was answering (not those in
  review) to "รอมอบหมาย" with their drafts, and the desk is emailed about them again. A staff member who deletes their
  own account returns their open work the same way. Answers of theirs still in "รอตรวจ" stay there: a supervisor
  approves them or assigns them to someone else. Returning an answer to its writer is refused only when that writer is
  no longer on staff (account closed, deleted or lowered to `USER`).

Before switching the mode from `CLOSED` to `OPEN` (or `LOGIN`):

- The worker must be running. Without it the answers are stored but the asker is never told: the email status stays
  "กำลังส่ง", and after 10 minutes the desk offers "ส่งอีเมลอีกครั้ง". After a long worker outage, an email sent again
  this way can reach the asker twice: the old job may still run once the worker is back.
- `APP_URL` must be the public URL of the site: every link in the emails (the asker's link, the desk's links, links
  inside an answer) is built from it.
- At least one active SUPERVISOR or ADMIN must exist: the desk hears of new questions only by email.

Operations:

- Files of a question whose saving was cut short by a crash stay in `UPLOAD_DIR`: nothing sweeps them yet.
- Rotating `BETTER_AUTH_SECRET` voids every question link already emailed; askers then sign in with the same address
  and find their questions in "คำถามของฉัน" instead.

What the question system stores about a person, for the privacy policy an admin writes in `/admin/settings`:

- The question: the name and the email address typed into the form (or those of the account), the subject and the
  text, the category chosen, the language of the site it was asked in, the files attached, and the time it was sent.
- The answer: its text, who answered it, whether the answer email was delivered, and the history of what was done to the question (assigned, returned,
  answered, converted, closed, emails), with the staff account id of whoever did it.
- The link between a question and an account: a question asked while signed in, or claimed later from the account's
  proven address, is bound to that account.
- It does not store the client's address in the database, but the rate-limit counters in Redis are keyed by it for up
  to an hour.
- Deleting an account deletes, at once, every question sent with it or from its proven address, with their files and
  their history. An article already made from one of those questions stays: it holds only the subject and the answer,
  as staff saved them.

## Chatbot

An assistant in the Portal that answers only from published articles (spec 3). A floating button opens it on every
Portal page except the sign-in page and the chat page itself; `/th/chat` and `/en/chat` show it as a full page. Each
question gets one whole answer, shown only after the server has checked that it cites a passage it was given. The
answer is plain text, with the cited articles as links under it.

Before switching it on (`/admin/settings`, card "Chatbot", ADMIN only; it is off by default):

- `AI_PROVIDER=gemini` with `GEMINI_API_KEY` set (see "AI provider"). With `fake` it answers `[fake] …`; tests and
  E2E use `fake`.
- The worker must be running (`npm run worker`): it indexes the articles the chatbot searches, and it deletes old
  conversations.
- Redis must be reachable: without it every question is refused (503 `LIMIT_UNAVAILABLE`).
- The privacy policy must say that messages are sent to the AI provider (Google Gemini), that they are kept for 90
  days, and that supervisors and admins can read conversations (never whose they are).
- Behind a proxy, set `CLIENT_IP_HEADER` or `TRUSTED_PROXIES` as in "Production: client IP and rate limits": without
  a trusted client address, every visitor who is not signed in shares one hourly counter.

Limits (`src/features/chat/_internal/constants.ts`, except the daily budget):

- 500 characters a message.
- 20 questions a conversation (a question that ended in an error does not count); then the person starts a new conversation.
- 20 questions an hour per client address for someone who is not signed in (everyone behind one campus NAT shares
  it), and 40 an hour per account.
- The daily budget of the settings card (default 2,000): every question since midnight in Bangkok, whatever came of
  it. Past it, 503 `CHAT_BUDGET_REACHED` until the next day.
- 30 seconds a question.

"20 a conversation" and "the daily budget" are checked before the answer is made, so questions sent at the same moment
can pass them by a few: they are soft caps.

What it stores:

- `chat_conversations`: the language and the times; the account for a signed-in person.
- `chat_turns`: the question, the rewritten search question, the outcome (`ANSWERED`, `NO_ANSWER`, `ERROR`), the
  answer, and the 👍/👎 mark.
- `chat_turn_sources`: the cited article and its title at that time.
- No IP address and no user agent. A conversation of someone who is not signed in is tied to a random token kept in
  the tab's `sessionStorage` (only its SHA-256 is stored): closing the tab ends it. A signed-in person's conversation
  is tied to the account and listed at `/th/chat`, `/en/chat`.

Deletion:

- 90 days after the conversation's last message, by the worker's daily job `sweep-chat-conversations` (also run when
  the worker starts).
- At once by its owner: a signed-in person deletes a conversation from their list
  (`DELETE /api/v1/account/chat/conversations/<id>`).
- With the account: deleting an account deletes its conversations.
- A deleted article takes its citations with it; the stored answer stays. An article no longer published is still
  named, without a link.

Who reads it: `/admin/chat`, the menu entry "Chatbot", for SUPERVISOR and ADMIN only (staff get HTTP 403, also for
`/admin/chat/<id>` and the admin API). Two tabs:

- "คำถามที่ตอบไม่ได้": the questions the chatbot found nothing for, newest first, 50 a page, with the searched text,
  the language and the time, filtered by date. Each row opens its conversation, and "เขียนบทความ" opens
  `/admin/articles/new?fromChat=<turnId>`: a new article with the question as its Thai title and a notice. The title
  is the asker's own words: check it for personal data before saving. The first save
  (`POST /api/v1/admin/articles?fromChat=<turnId>`, SUPERVISOR and ADMIN only; 404 for a turn that is gone or was
  answered) stores every language as a draft whatever the form says, as "แปลงเป็น FAQ" does; afterwards it is an
  ordinary draft, published the usual way. Nothing links the article to the conversation.
- "บทสนทนา": every conversation, newest first, with its first question, its size, the language, the last message and
  its flags; filter by 👎, no answer or error. A conversation opens read-only with every question, outcome, answer,
  cited article and mark.

No screen and no API says whose conversation it is. The admin home shows the card "Chatbot" (questions today against
the budget, the share answered and the number unanswered in the last 7 days) to the same roles; the AI usage card has
a `CHAT` row for everyone who sees it.

The API:

| Route | Who | Notes |
|---|---|---|
| `GET /api/v1/public/chat/status` | anyone | `{ enabled, available }`; no budget figures |
| `POST /api/v1/public/chat/messages` | anyone | `{ conversationId?, locale, message }` → `{ conversationId, token?, turn }`; `token` only when a conversation of someone not signed in is created, sent back in `X-Chat-Token` |
| `GET /api/v1/public/chat/conversations/<id>` | the owner | every turn, to reload the panel |
| `PUT /api/v1/public/chat/turns/<id>/feedback` | the owner | `{ feedback: "UP" \| "DOWN" \| null }`, on an `ANSWERED` turn only |
| `GET /api/v1/account/chat/conversations` | signed in | one's own list |
| `DELETE /api/v1/account/chat/conversations/<id>` | signed in | deletes one's own conversation |
| `GET /api/v1/admin/chat/unanswered`, `GET /api/v1/admin/chat/conversations`, `GET /api/v1/admin/chat/conversations/<id>` | SUPERVISOR, ADMIN | no owner in any answer |

A turn is `{ id, question, outcome, answer, sources: [{ title, url | null }], feedback, createdAt }`. Errors: 422
`VALIDATION_ERROR`, 404 `CHAT_DISABLED` (the chatbot is off), 404 `NOT_FOUND` (no such conversation, or not the
caller's), 409 `CONVERSATION_FULL`, 409 `NOT_ANSWERED` (a mark on a turn without an answer), 429 `RATE_LIMITED` (with
`Retry-After`), 503 `LIMIT_UNAVAILABLE` (the counter cannot be reached) and 503 `CHAT_BUDGET_REACHED`. The routes that
write check the request's origin.

Known limits:

- An answer is grounded by citation, not proven: the server checks that the model cites a passage it was given, not
  that the text follows from it. The notice "คำตอบอาจผิดได้" stays.
- The model's output length is not capped at the provider: an answer over 4,000 characters is discarded as an error
  after it was paid for.
- There is no streaming: the answer appears whole.

## Content

Staff (STAFF and ADMIN) manage content in the admin area:

- `/admin/categories`: add, rename, order, hide and delete categories. The slug is fixed once a category is created.
- `/admin/articles`: list and filter articles; `/admin/articles/new` writes one. An article has a Thai text and an optional English one, each with its own status and its own address. English can be published only while Thai is published.

Anyone reads published content on the Portal: `/th` and `/en` (home), `/<locale>/c/<category slug>`, `/<locale>/a/<article slug>`. Without a published English text, the English pages show the Thai one.

Article HTML is sanitized when saved and again when shown (`src/features/articles/_internal/html.ts` holds the one allow-list).

## AI provider

Search embeddings, translation drafts and the chatbot's answers go through one provider, chosen by `AI_PROVIDER`:

- `fake`, the default outside production. It makes deterministic vectors from the text itself and uses no network. Development, tests and E2E use it.
- `gemini`. It uses Google's `gemini-embedding-001` (768 dimensions) and the text model in `GEMINI_TEXT_MODEL` (default `gemini-4-hydrogen`). It needs `GEMINI_API_KEY`.

Production refuses to start without `AI_PROVIDER`, and refuses `fake`. Every call is counted in the `ai_usage` table. Vectors from different providers cannot be compared, so after changing `AI_PROVIDER`, run `npm run index:rebuild` (see "Search index").

## AI translation drafts

On the English tab of the article form, "ร่างคำแปลด้วย AI" queues a `translate-draft` job for the saved article. The worker (`npm run worker`) runs it:

1. It reads the saved Thai title, excerpt and HTML.
2. It asks the model for the title, the excerpt, and the HTML in segments of at most 6,000 characters, cut at top-level blocks.
3. Each answer is sanitized, and must keep the block tags and the link targets of its segment.
4. It saves the result as the English `DRAFT`, marked as an AI draft.

Rules:

- The button works for a saved article whose Thai text has content and whose English is not published. It asks before overwriting an English text.
- A failure writes nothing: the existing English stays as it was, and the form shows "ลองใหม่". A job makes 3 attempts.
- An AI draft cannot be published until a person has saved it once. It is not searchable until it is published.
- There is one job per article at a time. The form reads its state from `GET /api/v1/admin/articles/<id>/translation-draft`.
- If Redis is down, the form says to try again.
- Article text is never written to logs or to Redis.

With `AI_PROVIDER=fake` a draft is `[fake] ` followed by the Thai text, and a Thai text that contains `[[fail]]` makes the draft fail.

## Search index

Publishing a translation, editing a published one, moving an article to another category, or renaming or deleting a category marks the affected translations `PENDING` and queues `index-translation` jobs. The worker (`npm run worker`) runs them:

1. It splits the text at `h2`/`h3` into chunks of at most 2,000 characters.
2. It embeds only the chunks whose text changed.
3. It sets the translation `READY`.

A job that still fails after its 3 attempts sets the translation `FAILED`; its old chunks stay searchable. Every 10 minutes, and when the worker starts, `sweep-pending-index` queues anything that has stayed `PENDING` for over 5 minutes, for example after Redis was down. Staff can re-index one article from the article list.

`npm run index:rebuild` deletes every chunk and queues every published translation again. Run it after changing `AI_PROVIDER`.

**Sample content.** `npm run sample:internal-audit` adds the category "การตรวจสอบภายใน" (Internal Audit, slug `internal-audit`) with nine published Thai and English FAQ articles and indexes them in the same process, so search works without the worker. It needs one active ADMIN, who is recorded as the author, and is safe to run again. The text is generic sample text, not a Chulalongkorn University regulation: delete the category and its articles in `/admin` before real use.

Database locale: search by exact words uses pg_trgm, which builds trigrams from Thai only when the database `LC_CTYPE` treats Thai letters as alphanumeric. The database must not use `LC_CTYPE=C` (or `POSIX`); `en_US.UTF-8`, `C.UTF-8` and `th_TH.UTF-8` work. The pgvector image in compose defaults to `en_US.utf8`. To check:

```sql
SELECT datctype FROM pg_database WHERE datname = current_database();
```

## Running in containers

```bash
docker compose --profile app up -d --build --wait
```

To send real mail from the containers, set `CONTAINER_SMTP_HOST`, `CONTAINER_SMTP_PORT`, `CONTAINER_SMTP_USER` and `CONTAINER_SMTP_PASS`.

The containers run in production mode, so `.env` must set:

- `AI_PROVIDER=gemini` and `GEMINI_API_KEY` (see "AI provider");
- a `BETTER_AUTH_SECRET` of your own (`openssl rand -base64 32`).

Compose itself no longer checks these two, so `docker compose up -d` for the database alone works without them. The app
checks them at boot: with `AI_PROVIDER` missing, or a `BETTER_AUTH_SECRET` that is missing, shorter than 32 characters
or the value from `.env.example`, the web container refuses to serve or sign in and the worker exits; the reason is in
`docker compose logs web worker`.

Every port is published on `127.0.0.1` only. To reach a service from another machine, set `BIND_ADDRESS` (for example
`BIND_ADDRESS=0.0.0.0`) for that command; do this for the web port only when no reverse proxy runs on the same host,
and never for the database or Redis.

Create the backup admin (or reset its password) inside the running web container:

```bash
docker compose --profile app exec -e ADMIN_PASSWORD='…' web npm run admin:create -- --email you@example.com
```

`npm run mail:test` runs the same way.

## Production: client IP and rate limits

Sign-in, email-link and password endpoints are rate-limited per client IP. The app only sees request headers, and Next.js
keeps an `X-Forwarded-For` header the client sent itself, so **the app must not be reachable directly from the internet**:
put it behind a reverse proxy that is the only way in (publish port 3000 on 127.0.0.1 or an internal network only), and
tell the app where that proxy writes the client address. Pick one:

- **The proxy overwrites one header (recommended).** nginx: `proxy_set_header X-Real-IP $remote_addr;`, then set
  `CLIENT_IP_HEADER=x-real-ip`. The header must be one the proxy always sets, replacing whatever the client sent.
- **The proxy appends to `X-Forwarded-For`** (nginx `$proxy_add_x_forwarded_for`, most load balancers and CDNs). Set
  `TRUSTED_PROXIES` to the addresses or CIDR ranges of your own proxies, e.g. `TRUSTED_PROXIES=172.18.0.0/16,203.0.113.10`.
  The rate limiter then walks the chain from the right, skips those proxies and uses the first other address, so a
  value the client put at the left is ignored. List only your proxies, not a range that also holds clients.

With neither set, only a single-value `X-Forwarded-For` is used (a multi-value chain falls back to one shared bucket per
endpoint, which is stricter, not looser). That is correct only behind a proxy that replaces `X-Forwarded-For` with the
client address (`proxy_set_header X-Forwarded-For $remote_addr;`). An invalid `CLIENT_IP_HEADER` or `TRUSTED_PROXIES`
stops the app at start.

The Portal search (`/[locale]/search` and `GET /api/v1/public/search`) allows 30 searches a minute per client IP. It counts them in Redis and reads the client IP from the same `CLIENT_IP_HEADER` / `TRUSTED_PROXIES` settings. When no trustworthy address can be read in production, all such searches share one limit (stricter, not looser, like sign-in). When Redis is unavailable, searches are not limited, and a warning is logged.

## Production checklist

1. `BETTER_AUTH_SECRET`: a value made for this deployment (`openssl rand -base64 32`), never the one from `.env.example`.
2. `APP_URL`: the public `https://` address. The language cookie is marked `Secure` when it starts with `https://`.
3. A reverse proxy in front of the web port, which stays on `127.0.0.1`; set `CLIENT_IP_HEADER` or `TRUSTED_PROXIES`
   ("Production: client IP and rate limits").
4. `ENTRA_TENANT_ID` (the tenant GUID), `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, and the redirect URI registered in Entra ID.
5. `AI_PROVIDER=gemini` and `GEMINI_API_KEY`; real `SMTP_*` values and `MAIL_FROM`.
6. `npm run admin:create` for the backup admin, then sign in and add the real admins in `/admin/users`.
7. In `/admin/settings`: the site name, the contact email and the privacy policy. Until a policy is saved,
   `/th/privacy` says that none is published.
8. Run the worker (`npm run worker`, or the `worker` container): email links, the search index and translation drafts
   need it, and its daily jobs `sweep-unverified-questions` and `sweep-chat-conversations` delete expired questions and
   conversations.
9. `UPLOAD_DIR`: required. The app refuses to start in production without it. The compose file mounts the volume
   `uploads` at `/data/uploads` in `web` and `worker`; include it in backups.

## Ports in development

PostgreSQL 5432 (the machine's own server), Redis 6380 and Mailpit SMTP 1026 / UI 8026 (both started by
`npm run services:local`; Redis gets its own instance so queues never share the default 6379 with other projects), web
3010, E2E 3011.

Docker is optional in development. `npm run db:up` starts the same services in Docker instead, with PostgreSQL on 5433:
then set `DATABASE_URL` to port 5433, and `UFAQ_TEST_DATABASE_URL` (read by both `npm run test:db` and
`npm run test:e2e`) to the `ufaq_test` database on port 5433.
