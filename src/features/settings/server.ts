import "server-only";

/**
 * The server-only face of the settings feature. It carries no component and nothing from next/navigation or
 * next/link: the worker loads it for the sign-in email.
 */
export { policyFor, SETTING_KEYS, siteNameOf, type SettingKey, type SiteSettings } from "./_internal/settings";
export { fromRows, settingsInput, type SettingsInput } from "./_internal/validation";
export { getSettings, preparePolicy, readSettings, saveSettings } from "./_internal/settings.service";
