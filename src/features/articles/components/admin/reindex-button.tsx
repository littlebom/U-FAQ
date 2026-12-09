"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { adminFetch, errorKey } from "./api";

/** "ทำดัชนีใหม่" for one article (spec §8): queues its published translations, then reloads the table. */
export function ReindexButton({ articleId, title, disabled = false }: { articleId: string; title: string; disabled?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reindex() {
    setBusy(true);
    setError(null);
    try {
      await adminFetch("POST", `/api/v1/admin/articles/${articleId}/reindex`);
      router.refresh();
    } catch (err) {
      setError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className={`btn-sm ${FOCUS_RING}`} onClick={reindex} disabled={disabled || busy} aria-label={t("art.reindex.of", { title })}>
        {t("art.reindex")}
      </button>
      {error ? (
        <span role="alert" className="text-[13px] font-semibold text-[var(--tone-red-ink)]">
          {error}
        </span>
      ) : null}
    </span>
  );
}
