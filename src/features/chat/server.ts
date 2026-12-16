import "server-only";

/** The server-only face of the chat feature. Other code imports from here, never from _internal. */
export { CHAT_TOKEN_HEADER, MY_CONVERSATIONS_PAGE_SIZE } from "./_internal/constants";
export { chatErrors, ChatLimitError } from "./_internal/errors";
export { checkChatLimit, turnsToday } from "./_internal/limits";
export { noStore } from "./_internal/no-store";
export { feedbackInput, messageInput, pageInput, type MessageInput } from "./_internal/validation";
export { openChat, sendMessage, type Caller } from "./_internal/answer.service";
export { deleteMyConversation, getChatStatus, getConversation, listMyConversations, setFeedback } from "./_internal/conversation.service";
export type {
  ChatFeedback,
  ChatOutcome,
  ChatOverview,
  ConversationView,
  MyConversation,
  MyConversationPage,
  SendResult,
  StaffConversationRow,
  StaffConversationView,
  StaffTurnView,
  TurnSourceView,
  TurnView,
  UnansweredRow,
} from "./_internal/types";
export { ADMIN_CHAT_PAGE_SIZE, CHAT_FLAGS, conversationsQuery, dayRange, pageBeyondLast, unansweredQuery, type ChatFlag } from "./_internal/admin-query";
export { getChatDraftSource, getChatOverview, getConversationForStaff, listConversations, listUnanswered } from "./_internal/admin.service";
export { ChatOverviewCard } from "./components/admin/chat-overview-card";
export { StaffTurn } from "./components/admin/staff-turn";
export { RecentConversations } from "./components/recent-conversations";
