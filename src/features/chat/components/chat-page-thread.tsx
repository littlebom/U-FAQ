"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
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
