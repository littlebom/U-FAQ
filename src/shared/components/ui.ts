/** Class strings shared by pages. Liyon classes are used directly in markup; these are the ones Liyon does not have. */

/** A visible keyboard focus outline in the brand colour. */
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** The primary button: on-brand text on the deep brand colour (Liyon's .btn-pri puts white on --brand, 3.5:1). */
export const BTN_PRIMARY = `inline-flex h-10 items-center justify-center gap-2 rounded-[12px] bg-brand-deep px-5 text-[14.5px] font-bold text-on-brand hover:brightness-110 disabled:opacity-60 ${FOCUS_RING}`;
