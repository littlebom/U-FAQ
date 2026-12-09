"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo,
  Strikethrough,
  Underline,
  Undo,
  type LucideIcon,
} from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { normalizeLinkHref } from "./link-href";

interface Tool {
  key: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
}

/**
 * The article editor: TipTap 3 StarterKit (which already contains Link and Underline), headings 2 and 3 only, no images.
 * `value` is the initial HTML; the editor owns the text afterwards and reports every change through `onChange`.
 * The server sanitizes what is saved, so this component does not need to.
 */
export function RichTextEditor({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  label: string;
  placeholder: string;
}) {
  const t = useT();
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    // The page is server-rendered: create the editor after hydration.
    immediatelyRender: false,
    // Re-render on every transaction so the toolbar's pressed states follow the cursor.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        class: "ly-prose article-content px-4 py-3",
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  if (!editor) return <div className="min-h-[320px] rounded-[12px] bg-soft" aria-hidden />;

  const setLink = () => {
    const current = (editor.getAttributes("link").href as string | undefined) ?? "";
    const href = window.prompt(t("editor.linkPrompt"), current);
    if (href === null) return;
    const normalized = normalizeLinkHref(href);
    if (normalized === null) {
      window.alert(t("editor.linkInvalid"));
      return;
    }
    const chain = editor.chain().focus().extendMarkRange("link");
    if (normalized === "") chain.unsetLink().run();
    else chain.setLink({ href: normalized }).run();
  };

  const tools: Tool[] = [
    { key: "bold", icon: Bold, active: editor.isActive("bold"), run: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", icon: Italic, active: editor.isActive("italic"), run: () => editor.chain().focus().toggleItalic().run() },
    { key: "underline", icon: Underline, active: editor.isActive("underline"), run: () => editor.chain().focus().toggleUnderline().run() },
    { key: "strike", icon: Strikethrough, active: editor.isActive("strike"), run: () => editor.chain().focus().toggleStrike().run() },
    {
      key: "h2",
      icon: Heading2,
      active: editor.isActive("heading", { level: 2 }),
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      key: "h3",
      icon: Heading3,
      active: editor.isActive("heading", { level: 3 }),
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    { key: "bullet", icon: List, active: editor.isActive("bulletList"), run: () => editor.chain().focus().toggleBulletList().run() },
    { key: "ordered", icon: ListOrdered, active: editor.isActive("orderedList"), run: () => editor.chain().focus().toggleOrderedList().run() },
    { key: "quote", icon: Quote, active: editor.isActive("blockquote"), run: () => editor.chain().focus().toggleBlockquote().run() },
    { key: "link", icon: Link2, active: editor.isActive("link"), run: setLink },
    { key: "undo", icon: Undo, disabled: !editor.can().undo(), run: () => editor.chain().focus().undo().run() },
    { key: "redo", icon: Redo, disabled: !editor.can().redo(), run: () => editor.chain().focus().redo().run() },
  ];

  return (
    <div className="overflow-hidden rounded-[12px] border border-line bg-surface">
      <div role="toolbar" aria-label={t("editor.toolbar")} className="flex flex-wrap gap-1 border-b border-line bg-soft px-2 py-2">
        {tools.map(({ key, icon: Icon, active, disabled, run }) => (
          <button
            key={key}
            type="button"
            aria-label={t(`editor.${key}`)}
            title={t(`editor.${key}`)}
            aria-pressed={active === undefined ? undefined : active}
            disabled={disabled}
            onClick={run}
            className={`grid size-9 place-items-center rounded-[9px] text-ink-2 hover:text-ink disabled:opacity-40 ${
              active ? "bg-surface text-ink" : ""
            } ${FOCUS_RING}`}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
