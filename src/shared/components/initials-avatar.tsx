import { initialsOf } from "@/shared/lib/utils/initials";

const SIZE = { sm: "size-7 text-[11px]", md: "size-9 text-[13px]" } as const;

/** A circle with a person's initials. Decoration only: the name is always written beside it. */
export function InitialsAvatar({ name, size = "md" }: { name: string; size?: keyof typeof SIZE }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-[var(--rose)] font-bold text-brand-ink ${SIZE[size]}`}>
      {initialsOf(name)}
    </span>
  );
}
