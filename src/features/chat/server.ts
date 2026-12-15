import "server-only";

/** The server-only face of the chat feature. Other code imports from here, never from _internal. */
export { CHAT_TOKEN_HEADER, MY_CONVERSATIONS_PAGE_SIZE } from "./_internal/constants";
export { chatErrors, ChatLimitError } from "./_internal/errors";
export { checkChatLimit, turnsToday } from "./_internal/limits";
export { noStore } from "./_internal/no-store";
export { feedbackInput, messageInput, pageInput, type MessageInput } from "./_internal/validation";
export { openChat, sendMessage, type Caller } from "./_internal/answer.service";
export { deleteMyConversation, getChatStatus, getConversation, listMyConversations, setFeedback } from "./_internal/conversation.service";
export type { ChatFeedback, ChatOutcome, ConversationView, MyConversation, MyConversationPage, SendResult, TurnSourceView, TurnView } from "./_internal/types";
