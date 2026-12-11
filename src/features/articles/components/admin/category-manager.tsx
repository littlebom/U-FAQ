"use client";

import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import type { AdminCategory } from "../../_internal/types";
import { slugifyLatin } from "../../_internal/category-slug";
import { adminFetch, errorKey } from "./api";
import { TextAreaField, TextField } from "./fields";

const API = "/api/v1/admin/categories";

interface Draft {
  id: string | null;
  slug: string;
  /** false until staff type in the slug field: until then the slug follows the English name */
  slugTyped: boolean;
  icon: string;
  isActive: boolean;
  thName: string;
  thDescription: string;
  enName: string;
  enDescription: string;
}

const EMPTY: Draft = {
  id: null,
  slug: "",
  slugTyped: false,
  icon: "",
  isActive: true,
  thName: "",
  thDescription: "",
  enName: "",
  enDescription: "",
};

function toDraft(category: AdminCategory): Draft {
  return {
    id: category.id,
    slug: category.slug,
    slugTyped: true,
    icon: category.icon ?? "",
    isActive: category.isActive,
    thName: category.th.name,
    thDescription: category.th.description ?? "",
    enName: category.en?.name ?? "",
    enDescription: category.en?.description ?? "",
  };
}

/** The whole /admin/categories page below its heading: the form to add or edit one category, and the ordered table. */
export function CategoryManager({ initial }: { initial: AdminCategory[] }) {
  const t = useT();
  const [categories, setCategories] = useState(initial);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

  /** Runs one change, then reads the list again. Returns whether it worked. */
  const run = async (change: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      await change();
      setCategories(await adminFetch<AdminCategory[]>("GET", API));
      return true;
    } catch (error) {
      setProblem(errorKey(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const th = { name: draft.thName, description: draft.thDescription };
    const en = draft.enName.trim() ? { name: draft.enName, description: draft.enDescription } : null;
    const body = { icon: draft.icon, isActive: draft.isActive, th, en };
    const worked = await run(() =>
      draft.id ? adminFetch("PATCH", `${API}/${draft.id}`, body) : adminFetch("POST", API, { slug: draft.slug, ...body }),
    );
    if (worked) setDraft(EMPTY);
  };

  const move = (index: number, delta: -1 | 1) => {
    const ids = categories.map((category) => category.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    void run(() => adminFetch("POST", `${API}/reorder`, { ids }));
  };

  const remove = (category: AdminCategory) => {
    if (!window.confirm(t("cat.deleteConfirm", { name: category.th.name }))) return;
    if (draft.id === category.id) setDraft(EMPTY);
    void run(() => adminFetch("DELETE", `${API}/${category.id}`));
  };

  const editing = draft.id ? categories.find((category) => category.id === draft.id) : undefined;
  const actionLabel = (action: string, category: AdminCategory) => t("cat.action.of", { action, name: category.th.name });

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <h2 className="text-card font-bold">{editing ? t("cat.edit", { name: editing.th.name }) : t("cat.new")}</h2>
        <div className="form-grid">
          <TextField label={t("cat.field.thName")} value={draft.thName} onChange={(thName) => set({ thName })} maxLength={255} lang="th" />
          <TextField
            label={t("cat.field.enName")}
            hint={t("cat.field.enHint")}
            value={draft.enName}
            onChange={(enName) => set(draft.id || draft.slugTyped ? { enName } : { enName, slug: slugifyLatin(enName) })}
            maxLength={255}
            lang="en"
          />
          <TextAreaField
            label={t("cat.field.thDescription")}
            value={draft.thDescription}
            onChange={(thDescription) => set({ thDescription })}
            maxLength={2000}
            lang="th"
          />
          <TextAreaField
            label={t("cat.field.enDescription")}
            value={draft.enDescription}
            onChange={(enDescription) => set({ enDescription })}
            maxLength={2000}
            lang="en"
          />
          <TextField
            label={t("cat.field.slug")}
            hint={t("cat.field.slugHint")}
            value={draft.slug}
            onChange={(slug) => set({ slug, slugTyped: true })}
            maxLength={100}
            lang="en"
            disabled={draft.id !== null}
          />
          <TextField label={t("cat.field.icon")} hint={t("cat.field.iconHint")} value={draft.icon} onChange={(icon) => set({ icon })} maxLength={50} />
        </div>
        <label className="flex items-center gap-2 text-body font-semibold">
          <input type="checkbox" checked={draft.isActive} onChange={(event) => set({ isActive: event.target.checked })} className="size-4" />
          {t("cat.field.active")}
        </label>
        {problem ? (
          <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="category-problem">
            {t(problem)}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>
            {draft.id ? t("cat.save") : t("cat.create")}
          </button>
          {draft.id ? (
            <button type="button" className={`btn-sm ${FOCUS_RING}`} onClick={() => setDraft(EMPTY)}>
              {t("cat.cancel")}
            </button>
          ) : null}
        </div>
      </form>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("cat.col.order")}</th>
                <th scope="col">{t("cat.col.name")}</th>
                <th scope="col">{t("cat.col.slug")}</th>
                <th scope="col" className="num">
                  {t("cat.col.articles")}
                </th>
                <th scope="col">{t("cat.col.status")}</th>
                <th scope="col">{t("cat.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    {t("cat.empty")}
                  </td>
                </tr>
              ) : null}
              {categories.map((category, index) => (
                <tr key={category.id} data-testid={`category-row-${category.slug}`}>
                  <td className="nowrap">
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={t("cat.action.up", { name: category.th.name })}
                      disabled={busy || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden />
                    </button>{" "}
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={t("cat.action.down", { name: category.th.name })}
                      disabled={busy || index === categories.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </button>
                  </td>
                  <td>
                    <span lang="th">
                      {category.icon ? `${category.icon} ` : ""}
                      {category.th.name}
                    </span>
                    <br />
                    <span className="muted" lang="en">
                      {category.en?.name ?? "—"}
                    </span>
                  </td>
                  <td className="muted">{category.slug}</td>
                  <td className="num">{category.articleCount}</td>
                  <td>
                    <span className={`st ${category.isActive ? "ok" : "off"}`}>
                      {category.isActive ? t("cat.status.active") : t("cat.status.hidden")}
                    </span>
                  </td>
                  <td className="acts nowrap">
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={actionLabel(t("cat.action.edit"), category)}
                      disabled={busy}
                      onClick={() => {
                        setProblem(null);
                        setDraft(toDraft(category));
                      }}
                    >
                      {t("cat.action.edit")}
                    </button>{" "}
                    <button
                      type="button"
                      className={`btn-sm ${FOCUS_RING}`}
                      aria-label={actionLabel(category.isActive ? t("cat.action.hide") : t("cat.action.show"), category)}
                      disabled={busy}
                      onClick={() => void run(() => adminFetch("PATCH", `${API}/${category.id}`, { isActive: !category.isActive }))}
                    >
                      {category.isActive ? t("cat.action.hide") : t("cat.action.show")}
                    </button>{" "}
                    <button
                      type="button"
                      className={`btn-sm btn-danger ${FOCUS_RING}`}
                      aria-label={actionLabel(t("cat.action.delete"), category)}
                      disabled={busy}
                      onClick={() => remove(category)}
                    >
                      {t("cat.action.delete")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
