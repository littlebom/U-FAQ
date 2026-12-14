"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BTN_PRIMARY } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";

/**
 * "ยืนยันคำถาม" of the question-link page and of the account page of a claimed question: a click, never the page load,
 * confirms (spec 2 §6). Then the page is read again and shows the question as received.
 */
export function VerifyButton({ questionRef }: { /** the decoded `<id>.<signature>`: encoded here for the URL */ questionRef: string }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<"idle" | "working">("idle");
  const [failed, setFailed] = useState(false);

  const verify = async () => {
    setState("working");
    setFailed(false);
    try {
      const response = await fetch(`/api/v1/public/questions/${encodeURIComponent(questionRef)}/verify`, { method: "POST" });
      if (!response.ok) throw new Error("verify failed");
      router.refresh();
    } catch {
      setFailed(true);
      setState("idle");
    }
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <button type="button" onClick={() => void verify()} disabled={state === "working"} className={BTN_PRIMARY} data-testid="verify-question">
        {state === "working" ? t("qtrack.verify.working") : t("qtrack.verify.action")}
      </button>
      {failed ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]">
          {t("qtrack.verify.error")}
        </p>
      ) : null}
    </div>
  );
}
