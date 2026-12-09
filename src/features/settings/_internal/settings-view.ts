export const SETTINGS_API = "/api/v1/admin/settings";

const ERROR_KEYS: Record<string, string> = {
  VALIDATION_ERROR: "settings.error.validation",
  POLICY_TH_REQUIRED: "settings.error.policyThRequired",
  UNAUTHORIZED: "settings.error.forbidden",
  FORBIDDEN: "settings.error.forbidden",
  NETWORK: "settings.error.network",
};

/** The message key to show for a failed save. */
export function settingsErrorKey(code: string): string {
  return ERROR_KEYS[code] ?? "settings.error.generic";
}
