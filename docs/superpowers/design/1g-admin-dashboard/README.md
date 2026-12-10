# Admin dashboard design (plan 1G)

The user approved this design on 2026-12-10 in Lunagraph: project "FAQ", Canvas 1, the frames "Admin dashboard: proposal (desktop)", "(mobile)" and "(mobile, menu open)". The PNGs in this folder are screenshots of those frames. The numbers, names and article titles in them are sample data.

## Frame: navbar and sidebar ("island frame")

The look comes from the admin area of the sister project U-Course-Builder (`/Users/jira/SoftwareDev/U-Course-Builder`, read-only): `src/components/layout/studio-shell.tsx` (`StudioIslandFrame`) and `src/components/layout/admin-side-nav.tsx` (`AdminSideNav`). The navbar's shape comes from https://coursebuilder.thaimooc.org/. U-FAQ keeps its own Chula pink accent (`data-palette="chula-pink"`, #DA5F8E; the design's primary buttons and active row use the darker #BF2C64).

**Page:** the tinted, pale-pink page background. Content area to the right of the sidebar, about 1012px wide inside a 1296px frame (72px side margins at 1440).

**Navbar:** a floating rounded card, not a full-width bar.
- Desktop: 16px from the top, spanning from the sidebar's left edge to the content's right edge; 72px high; radius 16px; white at 90% with a light backdrop blur; hairline border all round; soft drop shadow; sticky at 16px from the top; 24px gap above the sidebar and the content.
- Left: a 28px rounded-square "U" mark in white on the accent, then "U-FAQ" in bold dark text (the site name from settings may follow in muted text if it fits).
- Right: a sun/moon icon button (light/dark theme), a plain "EN"/"ไทย" language button, a hairline divider, an avatar circle with the user's initials, the name and a small role badge (ADMIN or STAFF), then a solid accent button with an exit icon "ออกจากระบบ" (40px high, radius 10px, bold white text, accent gradient and a soft accent shadow).
- No navigation links in the navbar.
- Mobile: inset 12px, radius 14px, 64px high, sticky at 12px. Left: the mark and "U-FAQ". Right: theme button, language button and a menu (hamburger) button.

**Sidebar (desktop):** a floating card 260px wide, white surface, radius 12px, padding 22px top/bottom and 18px sides, same shadow and hairline as the navbar; sticky; ends after its last item.
- Rows: height 46px, radius 12px, padding 0 18px, gap 12px, icon 19px (lucide style, stroke 1.75, 2 when active), label 15px dark text; hover: a pale tint.
- Active row: solid accent fill, white semibold text and white icon.
- Group labels: 13.5px muted text, padding top 16px, bottom 6px; the first group has no label.
- Count badges at the row's right end: height 20px, min width 22px, radius 6px, 11px semibold numbers. Warning counts in the amber tone; others a pale tint; on the active row white at 20% with white text.
- No sign-out row (sign-out is in the navbar).
- Items:
  - (no label) ภาพรวม → /admin (icon layout-dashboard)
  - เนื้อหา: บทความ → /admin/articles (icon file-text; amber badge = AI drafts waiting for a review save), หมวดหมู่ → /admin/categories (icon folder)
  - ผู้ดูแลระบบ (ADMIN only): ผู้ใช้ → /admin/users (icon users), ตั้งค่า → /admin/settings (icon settings)
  - ทั่วไป: ดูหน้าเว็บไซต์ → the public Portal home (icon external-link)

**Mobile menu (open):** the page dimmed and slightly blurred; a floating panel 300px wide, inset 12px, radius 14px, full height. Top: the mark, "U-FAQ" and a close (×) button. Then the same rows as the sidebar. Bottom: avatar, name, role badge and a full-width ออกจากระบบ button.

## Dashboard content (/admin home)

Top: today's date in Thai (Buddhist year), "สวัสดี {name}", a one-line summary ("วันนี้มี N รายการที่ต้องดำเนินการ และ AI ร่างคำแปลไว้ M บทความรอคุณตรวจ"). Quick actions on the right: เพิ่มหมวดหมู่ (outline) and เขียนบทความใหม่ (primary). On mobile they share one row under the greeting.

KPI cards (3×2 on desktop, 2 per row on mobile), each with an icon, a label, a big number and a muted line:
- บทความทั้งหมด (เผยแพร่ N · ร่าง N)
- เผยแพร่แล้ว (ไทย N · English N)
- ฉบับร่าง (ยังไม่เผยแพร่)
- ร่างคำแปล AI รอตรวจ (ต้องบันทึกก่อนเผยแพร่)
- หมวดหมู่ (เฉลี่ย N บทความต่อหมวด)
- ยอดเข้าชมรวม (รวมทุกบทความ)

Then, desktop order:
1. **ต้องดำเนินการ N** (full width): filter pills ทั้งหมด / ยังไม่มี English / ร่าง AI รอตรวจ / ดัชนีล้มเหลว with counts; rows with title, "category · detail" line, a status chip and an action link (ตรวจและบันทึก / ดูรายละเอียด / เพิ่มคำแปล ›) to the article's edit page; "ดูทั้งหมด" link.
2. Left: **ดัชนีค้นหา**: published translations by index state as a segmented bar (READY green, PENDING amber, FAILED red, NONE grey) with a legend and counts, and a button "ทำดัชนีที่ล้มเหลวใหม่ (N)". Below it **ผู้ใช้** (ADMIN only, "เฉพาะ ADMIN" tag): counts per role and "บัญชีที่ปิดแล้ว N", link จัดการผู้ใช้. Right: **บทความยอดนิยม**: top 8 by view count (rank, title, category, views).
3. **แก้ไขล่าสุด** (full width): 5 rows: title, "category · languages", editor avatar and name, relative time (เมื่อ 2 ชั่วโมงที่แล้ว / เมื่อวานนี้ 16:42 / เมื่อ 3 วันที่แล้ว); link บทความทั้งหมด.
4. **การใช้ AI 30 วันล่าสุด** (full width): date range, total calls and total tokens, a daily stacked bar chart by feature: ทำดัชนีเอกสาร (#BF2C64), ค้นหา (#E883A9), ร่างคำแปล (#6D3F78); a legend with calls and tokens per feature.

Mobile: one column in the order greeting, actions, KPIs, ต้องดำเนินการ, ดัชนีค้นหา, ผู้ใช้, บทความยอดนิยม (top 5), แก้ไขล่าสุด, การใช้ AI. List rows move their chip and link to a second line.

## Differences from the real data (the plan decides)

- The design's user card shows ADMIN / EDITOR / USER; the schema's roles are `USER`, `STAFF`, `ADMIN`. Use the real roles.
- There is no daily view history, only `articles.view_count`: no views-over-time chart.
- The design shows a theme (light/dark) button; check whether the app already supports a dark theme before building it.
