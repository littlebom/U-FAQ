"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useLocale } from "@/shared/lib/i18n/client";
import type { ConversationView } from "../_internal/types";
import { ChatThread } from "./chat-thread";

/**
 * The thread on /[locale]/chat above a signed-in person's list of conversations: after each answer the server-rendered
 * list is refreshed (a new conversation, its count and its place), while the thread keeps its state.
 */
export function ChatPageThread({ askAllowed }: { askAllowed: boolean }) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  return <ChatThread askAllowed={askAllowed} variant="page" onTurn={refresh} />;
}

/**
 * The thread on /[locale]/chat/<id>, the page of one conversation: a new conversation is not started under this one's
 * address and heading. "Start a new conversation" goes to /[locale]/chat (back returns here); a conversation the
 * server no longer knows (deleted in another tab) is replaced by /[locale]/chat in the history.
 */
export function ChatConversationThread({ askAllowed, initial }: { askAllowed: boolean; initial: ConversationView }) {
  const router = useRouter();
  const locale = useLocale();
  const leave = useCallback(
    (why: "new" | "gone") => {
      if (why === "new") router.push(`/${locale}/chat`);
      else router.replace(`/${locale}/chat`);
    },
    [router, locale],
  );
  return <ChatThread askAllowed={askAllowed} variant="page" initial={initial} onLeave={leave} />;
}
