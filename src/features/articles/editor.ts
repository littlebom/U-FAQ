/**
 * The rich-text editor alone, for other features (the privacy policy in /admin/settings, the answer to a question at
 * the desk). A small public module, not part of index.ts: the editor is heavy, and every user loads it with
 * next/dynamic so pages that import the barrel do not ship it.
 */
export { RichTextEditor } from "./components/admin/rich-text-editor";
