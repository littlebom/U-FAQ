/**
 * `npm run sample:internal-audit` — sample content for development and demos: the category "การตรวจสอบภายใน"
 * (Internal Audit) with published bilingual FAQ articles, indexed for search.
 *
 * The text is generic sample text about internal audit in a university. It is not Chulalongkorn University's
 * regulation or procedure; replace or delete it before real use.
 *
 * Safe to run again: the category is found by its slug, an article whose Thai title already exists in the category is
 * left alone, and every published translation of the category that is not indexed yet is indexed in this process
 * (with the AI provider of `.env`, `fake` by default), so search works without the worker running.
 * Needs one active ADMIN (`npm run admin:create`), who is recorded as the author.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const CATEGORY = {
  slug: "internal-audit",
  icon: "ตส",
  th: {
    name: "การตรวจสอบภายใน",
    description: "บทบาทของหน่วยตรวจสอบภายใน ขั้นตอนการตรวจ การเตรียมเอกสาร และการติดตามข้อเสนอแนะ (ข้อมูลตัวอย่าง)",
  },
  en: {
    name: "Internal Audit",
    description: "The internal audit unit's role, the audit process, preparing documents and following up recommendations (sample content).",
  },
};

type Lang = { title: string; excerpt: string; content: string };
type Sample = { type: "FAQ" | "GUIDE"; th: Lang; en: Lang };

const p = (...lines: string[]) => lines.map((line) => `<p>${line}</p>`).join("");
const ul = (...items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const ol = (...items: string[]) => `<ol>${items.map((item) => `<li>${item}</li>`).join("")}</ol>`;

const SAMPLES: Sample[] = [
  {
    type: "FAQ",
    th: {
      title: "หน่วยตรวจสอบภายในทำหน้าที่อะไร",
      excerpt: "หน่วยตรวจสอบภายในให้ความเชื่อมั่นและคำปรึกษาอย่างอิสระ เพื่อช่วยให้ส่วนงานบรรลุเป้าหมาย",
      content:
        p("หน่วยตรวจสอบภายในให้บริการ<strong>ความเชื่อมั่น</strong>และ<strong>คำปรึกษา</strong>อย่างอิสระและเที่ยงธรรม เพื่อเพิ่มคุณค่าและปรับปรุงการดำเนินงานของมหาวิทยาลัย") +
        p("งานหลักของหน่วยตรวจสอบภายในมีดังนี้") +
        ul(
          "ประเมินความเพียงพอและประสิทธิผลของการควบคุมภายใน",
          "ตรวจสอบความถูกต้องของการเงิน การบัญชี และการพัสดุ",
          "ตรวจสอบการปฏิบัติตามกฎหมาย ระเบียบ และข้อบังคับ",
          "ให้คำปรึกษาเพื่อปรับปรุงกระบวนการทำงานและการบริหารความเสี่ยง",
        ) +
        p("หน่วยตรวจสอบภายในรายงานผลต่อคณะกรรมการตรวจสอบโดยตรง เพื่อรักษาความเป็นอิสระ"),
    },
    en: {
      title: "What does the internal audit unit do?",
      excerpt: "The internal audit unit gives independent assurance and advice that help units reach their goals.",
      content:
        p("The internal audit unit provides independent, objective <strong>assurance</strong> and <strong>consulting</strong> services that add value and improve the university's operations.") +
        p("Its main work is to:") +
        ul(
          "assess whether internal controls are adequate and effective;",
          "check the accuracy of finance, accounting and procurement;",
          "check compliance with laws, regulations and rules;",
          "advise on improving work processes and risk management.",
        ) +
        p("To keep its independence, the unit reports directly to the audit committee."),
    },
  },
  {
    type: "GUIDE",
    th: {
      title: "ขั้นตอนการตรวจสอบภายในมีอะไรบ้าง",
      excerpt: "การตรวจสอบหนึ่งครั้งมีตั้งแต่การวางแผน การปฏิบัติงานตรวจ การรายงาน ไปจนถึงการติดตามผล",
      content:
        p("การตรวจสอบแต่ละเรื่องโดยทั่วไปมี 5 ขั้นตอน") +
        ol(
          "<strong>วางแผน</strong>: กำหนดวัตถุประสงค์ ขอบเขต และประเมินความเสี่ยงของเรื่องที่ตรวจ",
          "<strong>เปิดการตรวจ</strong>: ประชุมกับส่วนงานเพื่อชี้แจงวัตถุประสงค์ ระยะเวลา และเอกสารที่ต้องใช้",
          "<strong>ปฏิบัติงานตรวจ</strong>: ทดสอบการควบคุม สุ่มตรวจเอกสาร และสัมภาษณ์ผู้เกี่ยวข้อง",
          "<strong>รายงานผล</strong>: หารือข้อตรวจพบกับส่วนงานก่อน แล้วจึงออกรายงานพร้อมข้อเสนอแนะ",
          "<strong>ติดตามผล</strong>: ติดตามว่าส่วนงานดำเนินการตามข้อเสนอแนะครบถ้วนหรือไม่",
        ) +
        p("ระยะเวลาขึ้นอยู่กับขอบเขตของเรื่องที่ตรวจ โดยมากใช้เวลา 4–8 สัปดาห์"),
    },
    en: {
      title: "What are the steps of an internal audit?",
      excerpt: "An audit runs from planning and fieldwork to reporting and follow-up.",
      content:
        p("Each audit usually has five steps:") +
        ol(
          "<strong>Planning</strong>: set the objectives and scope, and assess the risks of the area under audit.",
          "<strong>Opening meeting</strong>: explain the objectives, the timeline and the documents needed to the unit.",
          "<strong>Fieldwork</strong>: test controls, sample documents and interview the people involved.",
          "<strong>Reporting</strong>: discuss the findings with the unit first, then issue a report with recommendations.",
          "<strong>Follow-up</strong>: check that the unit has carried out the recommendations.",
        ) +
        p("How long it takes depends on the scope; most audits take four to eight weeks."),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "ต้องเตรียมเอกสารอะไรบ้างเมื่อได้รับการตรวจสอบ",
      excerpt: "เตรียมคำสั่งมอบหมายงาน คู่มือการปฏิบัติงาน หลักฐานทางการเงินและพัสดุ และรายงานผลการดำเนินงาน",
      content:
        p("หน่วยตรวจสอบภายในจะแจ้งรายการเอกสารที่ต้องใช้ล่วงหน้า เอกสารที่มักขอ ได้แก่") +
        ul(
          "คำสั่งแต่งตั้งและมอบหมายหน้าที่ผู้รับผิดชอบ",
          "คู่มือหรือขั้นตอนการปฏิบัติงานของเรื่องที่ตรวจ",
          "หลักฐานการเบิกจ่าย ใบเสร็จ และเอกสารการจัดซื้อจัดจ้าง",
          "ทะเบียนครุภัณฑ์และรายงานการตรวจนับพัสดุประจำปี",
          "รายงานผลการดำเนินงานและการประเมินความเสี่ยงของส่วนงาน",
        ) +
        p("ควรจัดเอกสารเป็นหมวดหมู่และกำหนดผู้ประสานงานหนึ่งคน จะช่วยให้การตรวจรวดเร็วขึ้น"),
    },
    en: {
      title: "What documents should we prepare for an audit?",
      excerpt: "Prepare duty assignments, work manuals, financial and procurement evidence, and performance reports.",
      content:
        p("The internal audit unit sends the list of documents in advance. It usually asks for:") +
        ul(
          "orders appointing the people responsible and assigning their duties;",
          "the manual or procedure for the work under audit;",
          "payment evidence, receipts and procurement documents;",
          "the asset register and the yearly stock count report;",
          "the unit's performance reports and risk assessment.",
        ) +
        p("Sorting the documents by topic and naming one contact person makes the audit faster."),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "เมื่อได้รับข้อเสนอแนะจากผู้ตรวจสอบ ต้องทำอย่างไร",
      excerpt: "จัดทำแผนการดำเนินการตามข้อเสนอแนะ กำหนดผู้รับผิดชอบและกำหนดเสร็จ แล้วรายงานความคืบหน้า",
      content:
        p("หลังได้รับรายงานผลการตรวจสอบ ส่วนงานควรดำเนินการดังนี้") +
        ol(
          "จัดทำ<strong>แผนการดำเนินการตามข้อเสนอแนะ</strong> ระบุสิ่งที่จะทำ ผู้รับผิดชอบ และวันที่คาดว่าจะเสร็จ",
          "ส่งแผนให้หน่วยตรวจสอบภายในภายในระยะเวลาที่กำหนดในรายงาน",
          "ดำเนินการตามแผนและเก็บหลักฐานการแก้ไข",
          "รายงานความคืบหน้าเมื่อหน่วยตรวจสอบภายในติดตามผล",
        ) +
        p("หากไม่เห็นด้วยกับข้อเสนอแนะใด ให้ชี้แจงเหตุผลและมาตรการทดแทนเป็นลายลักษณ์อักษร"),
    },
    en: {
      title: "What do we do after receiving audit recommendations?",
      excerpt: "Write an action plan with owners and due dates, then report progress.",
      content:
        p("After the audit report arrives, the unit should:") +
        ol(
          "write an <strong>action plan</strong> that states what will be done, who is responsible and the expected completion date;",
          "send the plan to the internal audit unit within the time the report gives;",
          "carry out the plan and keep evidence of the changes;",
          "report progress when the internal audit unit follows up.",
        ) +
        p("If the unit disagrees with a recommendation, it explains why in writing and describes what it will do instead."),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "การตรวจสอบภายในต่างจากการตรวจสอบภายนอกอย่างไร",
      excerpt: "ผู้ตรวจสอบภายในเป็นส่วนหนึ่งขององค์กรและช่วยปรับปรุงงาน ส่วนผู้ตรวจสอบภายนอกแสดงความเห็นต่องบการเงิน",
      content:
        p("ทั้งสองแบบช่วยให้เกิดความโปร่งใส แต่มีจุดประสงค์ต่างกัน") +
        ul(
          "<strong>การตรวจสอบภายใน</strong>: ดำเนินการโดยหน่วยงานภายในมหาวิทยาลัย ครอบคลุมทุกด้านของการดำเนินงาน และเน้นการปรับปรุงการควบคุมและการบริหารความเสี่ยงอย่างต่อเนื่อง",
          "<strong>การตรวจสอบภายนอก</strong>: ดำเนินการโดยผู้สอบบัญชีที่เป็นอิสระจากองค์กร เน้นการแสดงความเห็นว่างบการเงินถูกต้องตามที่ควรหรือไม่ โดยมากปีละครั้ง",
        ) +
        p("ผู้ตรวจสอบภายนอกอาจใช้ผลงานของผู้ตรวจสอบภายในประกอบการพิจารณาได้"),
    },
    en: {
      title: "How is internal audit different from external audit?",
      excerpt: "Internal auditors belong to the organisation and help improve its work; external auditors give an opinion on the financial statements.",
      content:
        p("Both support transparency, but their purposes differ:") +
        ul(
          "<strong>Internal audit</strong> is done by a unit inside the university, covers every part of its operations, and focuses on continuously improving controls and risk management.",
          "<strong>External audit</strong> is done by auditors independent of the organisation and focuses on an opinion on whether the financial statements are fairly presented, usually once a year.",
        ) +
        p("External auditors may take the internal auditors' work into account."),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "การควบคุมภายในคืออะไร",
      excerpt: "การควบคุมภายในคือกระบวนการที่ทุกคนในองค์กรร่วมกันทำ เพื่อให้มั่นใจว่างานบรรลุวัตถุประสงค์",
      content:
        p("การควบคุมภายในคือกระบวนการที่ผู้บริหารและบุคลากรทุกระดับร่วมกันจัดให้มี เพื่อให้มั่นใจอย่างสมเหตุสมผลว่างานจะบรรลุวัตถุประสงค์ด้านการดำเนินงาน การรายงาน และการปฏิบัติตามกฎระเบียบ") +
        p("องค์ประกอบของการควบคุมภายในมี 5 ด้าน") +
        ol(
          "สภาพแวดล้อมการควบคุม",
          "การประเมินความเสี่ยง",
          "กิจกรรมการควบคุม",
          "สารสนเทศและการสื่อสาร",
          "กิจกรรมการติดตามผล",
        ) +
        p("ตัวอย่างกิจกรรมการควบคุม เช่น การแบ่งแยกหน้าที่ระหว่างผู้อนุมัติกับผู้จ่ายเงิน และการกระทบยอดบัญชีเป็นประจำ"),
    },
    en: {
      title: "What is internal control?",
      excerpt: "Internal control is a process everyone in the organisation shares, to give reasonable assurance that objectives are met.",
      content:
        p("Internal control is a process carried out by management and staff at every level to give reasonable assurance that the organisation meets its objectives for operations, reporting and compliance.") +
        p("It has five components:") +
        ol("the control environment;", "risk assessment;", "control activities;", "information and communication;", "monitoring activities.") +
        p("Examples of control activities are separating the person who approves a payment from the person who pays it, and reconciling accounts regularly."),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "การบริหารความเสี่ยงเกี่ยวข้องกับการตรวจสอบภายในอย่างไร",
      excerpt: "ส่วนงานเป็นเจ้าของความเสี่ยง ส่วนหน่วยตรวจสอบภายในประเมินว่าการบริหารความเสี่ยงได้ผลหรือไม่",
      content:
        p("ส่วนงานแต่ละแห่งเป็น<strong>เจ้าของความเสี่ยง</strong> มีหน้าที่ระบุ ประเมิน และจัดการความเสี่ยงของงานตนเอง") +
        p("หน่วยตรวจสอบภายในไม่ได้บริหารความเสี่ยงแทนส่วนงาน แต่") +
        ul(
          "ใช้ผลการประเมินความเสี่ยงในการวางแผนการตรวจประจำปี โดยตรวจเรื่องที่มีความเสี่ยงสูงก่อน",
          "ประเมินว่ากระบวนการบริหารความเสี่ยงของส่วนงานเพียงพอและได้ผลหรือไม่",
          "ให้คำปรึกษาในการออกแบบมาตรการควบคุมเพื่อลดความเสี่ยง",
        ),
    },
    en: {
      title: "How does risk management relate to internal audit?",
      excerpt: "Units own their risks; internal audit assesses whether risk management works.",
      content:
        p("Each unit is the <strong>risk owner</strong>: it identifies, assesses and manages the risks of its own work.") +
        p("The internal audit unit does not manage risks for the unit. Instead it:") +
        ul(
          "uses the risk assessment to plan the yearly audits, auditing high-risk areas first;",
          "assesses whether the unit's risk management process is adequate and effective;",
          "advises on designing controls that reduce risk.",
        ),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "ขอคำปรึกษาจากหน่วยตรวจสอบภายในได้หรือไม่",
      excerpt: "ได้ ส่วนงานขอคำปรึกษาเรื่องการควบคุมภายใน ความเสี่ยง และขั้นตอนการทำงานได้ โดยไม่ต้องรอให้ถูกตรวจ",
      content:
        p("ได้ งานให้คำปรึกษาเป็นหนึ่งในบริการของหน่วยตรวจสอบภายใน ตัวอย่างเรื่องที่ขอคำปรึกษาได้") +
        ul(
          "การออกแบบขั้นตอนการทำงานใหม่ให้มีการควบคุมที่เหมาะสม",
          "การประเมินความเสี่ยงของโครงการก่อนเริ่มดำเนินการ",
          "การทำความเข้าใจระเบียบด้านการเงินและพัสดุ",
        ) +
        p("การให้คำปรึกษาไม่ใช่การตรวจสอบ และผู้ตรวจสอบจะไม่รับผิดชอบการตัดสินใจแทนผู้บริหารของส่วนงาน"),
    },
    en: {
      title: "Can we ask the internal audit unit for advice?",
      excerpt: "Yes. Units can ask about internal control, risks and work processes without waiting for an audit.",
      content:
        p("Yes. Consulting is one of the internal audit unit's services. You can ask about, for example:") +
        ul(
          "designing a new work process with suitable controls;",
          "assessing the risks of a project before it starts;",
          "understanding finance and procurement regulations.",
        ) +
        p("Consulting is not an audit, and the auditors do not take decisions on behalf of the unit's management."),
    },
  },
  {
    type: "FAQ",
    th: {
      title: "ผลการตรวจสอบเป็นความลับหรือไม่ และใครเห็นรายงานได้บ้าง",
      excerpt: "รายงานผลการตรวจสอบส่งให้ผู้บริหารที่เกี่ยวข้องและคณะกรรมการตรวจสอบ ข้อมูลระหว่างการตรวจถือเป็นความลับ",
      content:
        p("ผู้ตรวจสอบภายในต้องรักษาความลับของข้อมูลที่ได้รับระหว่างการตรวจ และใช้ข้อมูลเพื่อการตรวจสอบเท่านั้น") +
        p("รายงานผลการตรวจสอบโดยทั่วไปส่งให้") +
        ul("หัวหน้าส่วนงานที่ได้รับการตรวจ", "ผู้บริหารที่กำกับดูแลส่วนงานนั้น", "คณะกรรมการตรวจสอบ") +
        p("การเปิดเผยรายงานต่อบุคคลอื่นต้องเป็นไปตามระเบียบของมหาวิทยาลัยและกฎหมายว่าด้วยข้อมูลข่าวสารและข้อมูลส่วนบุคคล"),
    },
    en: {
      title: "Are audit results confidential, and who sees the report?",
      excerpt: "The report goes to the managers concerned and the audit committee; information gathered during the audit is confidential.",
      content:
        p("Internal auditors keep the information they receive during an audit confidential and use it only for the audit.") +
        p("The audit report usually goes to:") +
        ul("the head of the audited unit;", "the executive who oversees that unit;", "the audit committee.") +
        p("Sharing the report with anyone else follows the university's rules and the laws on official information and personal data."),
    },
  },
];

async function main() {
  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();
  const { prisma } = await import("@/shared/lib/infra/prisma");
  const { createArticle, createCategory } = await import("@/features/articles/script");
  const { runIndexJob } = await import("@/features/search/worker");

  const admin = await prisma.user.findFirst({ where: { role: "ADMIN", isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!admin) throw new Error("no active ADMIN: run `npm run admin:create` first");

  const existing = await prisma.category.findUnique({ where: { slug: CATEGORY.slug }, select: { id: true } });
  const categoryId = existing?.id ?? (await createCategory({ slug: CATEGORY.slug, icon: CATEGORY.icon, isActive: true, th: CATEGORY.th, en: CATEGORY.en })).id;
  console.log(existing ? "category exists: internal-audit" : "created category: internal-audit");

  const titles = new Set(
    (
      await prisma.articleTranslation.findMany({ where: { locale: "th", article: { categoryId } }, select: { title: true } })
    ).map((row) => row.title),
  );

  let created = 0;
  for (const [index, sample] of SAMPLES.entries()) {
    if (titles.has(sample.th.title)) continue;
    await createArticle(admin.id, {
      type: sample.type,
      categoryId,
      sortOrder: index,
      th: { ...sample.th, status: "PUBLISHED" },
      en: { ...sample.en, status: "PUBLISHED" },
    });
    created++;
  }
  console.log(`created ${created} articles, ${SAMPLES.length - created} already there`);

  const toIndex = await prisma.articleTranslation.findMany({
    where: { status: "PUBLISHED", indexStatus: { not: "READY" }, article: { categoryId } },
    select: { id: true },
  });
  let indexed = 0;
  for (const { id } of toIndex) {
    const outcome = await runIndexJob(id);
    if (outcome.status === "indexed") indexed++;
  }
  console.log(`indexed ${indexed} of ${toIndex.length} translations that were not indexed`);
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("sample:internal-audit failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
