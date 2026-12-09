"use client";

import { useId, type ReactNode } from "react";

type Common = { label: string; hint?: string; lang?: string; disabled?: boolean };

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function TextField(props: Common & { value: string; onChange: (value: string) => void; maxLength?: number }) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint}>
      <input
        id={id}
        className="input"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        maxLength={props.maxLength}
        lang={props.lang}
        disabled={props.disabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
    </Field>
  );
}

export function TextAreaField(props: Common & { value: string; onChange: (value: string) => void; maxLength?: number; rows?: number }) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint}>
      <textarea
        id={id}
        className="textarea"
        rows={props.rows ?? 2}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        maxLength={props.maxLength}
        lang={props.lang}
        disabled={props.disabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
    </Field>
  );
}

export function SelectField(
  props: Common & {
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string; disabled?: boolean }>;
  },
) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint}>
      <select
        id={id}
        className="select"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        disabled={props.disabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      >
        {props.options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
