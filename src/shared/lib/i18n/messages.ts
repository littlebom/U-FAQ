import type { Locale } from "./config";
import { MESSAGES as core } from "./messages/core";
import { MESSAGES as email } from "./messages/email";
import { MESSAGES as auth } from "./messages/auth";
import { MESSAGES as account } from "./messages/account";
import { MESSAGES as admin } from "./messages/admin";
import { MESSAGES as content } from "./messages/content";
import { MESSAGES as portal } from "./messages/portal";
import { MESSAGES as search } from "./messages/search";
import { MESSAGES as users } from "./messages/users";
import { MESSAGES as settings } from "./messages/settings";
import { MESSAGES as dashboard } from "./messages/dashboard";
import { MESSAGES as questions } from "./messages/questions";
import { MESSAGES as chat } from "./messages/chat";

/**
 * UI message dictionary (Thai / English): the one source of system UI strings. Not for content (articles, categories),
 * which lives in the database per language.
 *
 * One slice per area under ./messages/. Keys are globally unique: prefix every key with its area, because a duplicate
 * key across slices would silently last-win here.
 */
export type Message = Record<Locale, string>;

export const UI_MESSAGES: Record<string, Message> = {
  ...core,
  ...email,
  ...auth,
  ...account,
  ...admin,
  ...content,
  ...portal,
  ...search,
  ...users,
  ...settings,
  ...dashboard,
  ...questions,
  ...chat,
};
