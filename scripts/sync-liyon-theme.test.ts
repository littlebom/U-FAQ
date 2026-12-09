import { describe, it, expect } from "vitest";
import {
  stripImports,
  stripPrefersDark,
  rewriteFontLiterals,
  collectClassNames,
  findCollisions,
  transform,
} from "./sync-liyon-theme";

describe("stripImports", () => {
  it("ตัดบรรทัด @import url(...) หัวไฟล์ รวมที่มีคอมเมนต์ท้ายบรรทัด", () => {
    const css = `@import url("liyon-course.css");      /* ผัง 3 แถว */\n@import url("liyon-paths.css");\n.a{color:red}\n`;
    expect(stripImports(css)).toBe(".a{color:red}\n");
  });
  it("ไม่แตะคำว่า @import ที่อยู่ในคอมเมนต์กลางบรรทัด", () => {
    const css = `/* ไฟล์ของแต่ละหน้าจะ @import ไฟล์นี้เอง */\n.a{}`;
    expect(stripImports(css)).toBe(css);
  });
});

describe("stripPrefersDark", () => {
  it("ตัดบล็อก @media (prefers-color-scheme:dark) ทั้งบล็อกรวมกฎซ้อนข้างใน", () => {
    const css = `.a{color:red}\n@media (prefers-color-scheme:dark){\n  :root:not([data-theme="light"]){ --x:1; --y:{} }\n  .b{color:blue}\n}\n.c{color:green}`;
    expect(stripPrefersDark(css)).toBe(".a{color:red}\n.c{color:green}");
  });
  it("ไม่แตะ @media อื่น", () => {
    const css = `@media (max-width:900px){.a{display:none}}`;
    expect(stripPrefersDark(css)).toBe(css);
  });
});

describe("rewriteFontLiterals", () => {
  it('แปลง "Sarabun"/"Inter" เป็น var() ของ next/font พร้อม fallback ชื่อเดิม', () => {
    expect(rewriteFontLiterals('font-family:"Sarabun","Inter",system-ui')).toBe(
      'font-family:var(--font-sarabun,"Sarabun"),var(--font-inter,"Inter"),system-ui',
    );
    expect(rewriteFontLiterals('.num{font-family:"Inter"}')).toBe('.num{font-family:var(--font-inter,"Inter")}');
  });
  it("ไม่ห่อซ้ำ literal ที่อยู่ใน var(--font-*) อยู่แล้ว (idempotent)", () => {
    const once = 'var(--font-sarabun,"Sarabun"), var(--font-inter,"Inter")';
    expect(rewriteFontLiterals(once)).toBe(once);
    expect(rewriteFontLiterals(rewriteFontLiterals('"Sarabun"'))).toBe('var(--font-sarabun,"Sarabun")');
  });
});

describe("collectClassNames", () => {
  it("เก็บเฉพาะชื่อคลาสจาก selector ไม่เก็บจากค่าใน declaration หรือคอมเมนต์", () => {
    const css = `/* .ghost */ .nav .brand i{background:url(a.png)} .glass::before{content:".x"} @media (x){ .sub{} } .a,.b:hover{}`;
    expect([...collectClassNames(css)].sort()).toEqual(["a", "b", "brand", "glass", "nav", "sub"]);
  });
});

describe("findCollisions", () => {
  it("รายงานชื่อที่ตรงกับ utility ของ Tailwind ยกเว้น dark", () => {
    expect(findCollisions(["nav", "grid", "prose", "dark", "ring", "ly-grid"])).toEqual(["grid", "prose", "ring"]);
  });
});

describe("transform", () => {
  it("ต่อสามขั้นเข้าด้วยกัน", () => {
    const css = `@import url("liyon-shell.css");\nbody{font-family:"Sarabun"}\n@media (prefers-color-scheme:dark){.a{}}\n`;
    expect(transform(css)).toBe('body{font-family:var(--font-sarabun,"Sarabun")}\n');
  });
});
