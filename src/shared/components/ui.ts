/** Class strings shared by pages. Liyon classes are used directly in markup; these are the ones Liyon does not have. */

/** A visible keyboard focus outline in the brand colour. */
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** The primary button: on-brand text on the deep brand colour (Liyon's .btn-pri puts white on --brand, 3.5:1). */
export const BTN_PRIMARY = `inline-flex h-10 items-center justify-center gap-2 rounded-[12px] bg-brand-deep px-5 text-body font-bold text-on-brand hover:brightness-110 disabled:opacity-60 ${FOCUS_RING}`;

/** The secondary button: brand text on the surface, with a hairline border. */
export const BTN_SECONDARY = `inline-flex h-10 items-center justify-center gap-2 rounded-[12px] border border-[color-mix(in_srgb,var(--brand)_45%,var(--isl-line))] bg-surface px-5 text-body font-bold text-brand-ink hover:bg-soft ${FOCUS_RING}`;

/** A Portal card: white with a hairline border. Add the padding where it is used. */
export const PORTAL_CARD = "rounded-[16px] border border-line bg-surface shadow-[var(--shadow-float)]";

/** A Portal text field: white, with a border that reaches 3:1. */
export const PORTAL_FIELD =
  "h-11 w-full rounded-[10px] border border-field-line bg-surface px-3.5 text-field text-ink outline-none placeholder:text-ink-muted focus:border-brand focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand)_18%,transparent)]";

/** A text link in the brand colour. */
export const LINK = `rounded-[6px] font-semibold text-brand-ink hover:underline ${FOCUS_RING}`;
