"use client";

import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useT } from "@/shared/lib/i18n/client";
import type { Role } from "../../_internal/policies";
import type { AdminUser, AdminUserList, UserRoleFilter } from "../../_internal/user-types";
import { USERS_API, userErrorKey, userListPath } from "../../_internal/user-view";

const ROLES: readonly Role[] = ["USER", "STAFF", "SUPERVISOR", "ADMIN"];
/** The roles a person can be added with: adding never makes a USER. */
type StaffRole = Exclude<Role, "USER">;
const STAFF_ROLE_OPTIONS: readonly StaffRole[] = ["STAFF", "SUPERVISOR", "ADMIN"];
const FILTERS: readonly UserRoleFilter[] = ["staff", "user", "all"];

type View = { filter: UserRoleFilter; q: string };
type Change = { role?: Role; isActive?: boolean };

/** The whole /admin/users page below its heading: the form that adds a staff member, the filter and the table. */
export function UserManager({ initial, meId }: { initial: AdminUserList; meId: string }) {
  const t = useT();
  const emailId = useId();
  const nameId = useId();
  const roleId = useId();
  const filterId = useId();
  const qId = useId();

  const [list, setList] = useState(initial);
  const [filter, setFilter] = useState<UserRoleFilter>("staff");
  const [q, setQ] = useState("");
  /** the filter and search text of the rows on screen (the fields above may have been edited since) */
  const [shown, setShown] = useState<View>({ filter: "staff", q: "" });
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("STAFF");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** Runs one call, then reads the list again. Returns whether it worked. */
  const run = async (action: () => Promise<unknown>, view: View = shown): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await action();
      setList(await adminFetch<AdminUserList>("GET", userListPath(view.filter, view.q)));
      return true;
    } catch (error) {
      setProblem(userErrorKey(apiErrorCode(error)));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const added = email.trim();
    const typedName = name.trim();
    const worked = await run(() => adminFetch("POST", USERS_API, { email: added, role, ...(typedName ? { name: typedName } : {}) }));
    if (!worked) return;
    setNotice(t("users.added", { email: added.toLowerCase() }));
    setEmail("");
    setName("");
    setRole("STAFF");
  };

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const view: View = { filter, q };
    if (await run(async () => undefined, view)) setShown(view);
  };

  const change = async (user: AdminUser, patch: Change, question: string | null) => {
    if (question && !window.confirm(question)) return;
    const path = `${USERS_API}/${user.id}`;
    const losesAdmin = user.id === meId && ((patch.role !== undefined && patch.role !== "ADMIN") || patch.isActive === false);
    if (!losesAdmin) {
      await run(() => adminFetch("PATCH", path, patch));
      return;
    }
    // The ADMIN took their own access away: the list would now answer 403, so leave the page instead of reading it.
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await adminFetch("PATCH", path, patch);
      window.location.assign("/admin");
    } catch (error) {
      setProblem(userErrorKey(apiErrorCode(error)));
      setBusy(false);
    }
  };

  const roleQuestion = (user: AdminUser, next: Role) =>
    user.id === meId && next !== "ADMIN"
      ? t("users.confirm.selfRole")
      : t("users.confirm.role", { email: user.email, role: t(`account.role.${next}`) });

  const closeQuestion = (user: AdminUser) => (user.id === meId ? t("users.confirm.selfClose") : t("users.confirm.close", { email: user.email }));

  const signInLabel = (user: AdminUser) =>
    user.signInMethods.length > 0
      ? user.signInMethods.map((method) => t(`users.signIn.${method}`)).join(" · ")
      : t(user.role === "USER" ? "users.signIn.emailLink" : "users.signIn.notLinked");

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={(event) => void add(event)} className="flex flex-col gap-4 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <div>
          <h2 className="text-card font-bold">{t("users.add.title")}</h2>
          <p className="text-body text-ink-2">{t("users.add.hint")}</p>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={emailId}>{t("users.field.email")}</label>
            <input
              id={emailId}
              type="email"
              required
              maxLength={320}
              autoComplete="off"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={nameId}>{t("users.field.name")}</label>
            <input id={nameId} maxLength={100} autoComplete="off" className="input" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={roleId}>{t("users.field.role")}</label>
            <select id={roleId} className="select" value={role} onChange={(event) => setRole(event.target.value as StaffRole)}>
              {STAFF_ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t(`account.role.${option}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>
            {t("users.add.submit")}
          </button>
          {/* Always in the page, so a screen reader announces the text when it is filled in */}
          <span role="status" className="text-body text-ink-2" data-testid="users-notice">
            {notice ?? ""}
          </span>
        </div>
      </form>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="users-problem">
          {t(problem)}
        </p>
      ) : null}

      <form onSubmit={(event) => void search(event)} aria-label={t("users.filter.label")} className="dt-tools">
        <div className="field">
          <label htmlFor={filterId}>{t("users.filter.role")}</label>
          <select id={filterId} className="select" value={filter} onChange={(event) => setFilter(event.target.value as UserRoleFilter)}>
            {FILTERS.map((option) => (
              <option key={option} value={option}>
                {t(`users.filter.${option}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={qId}>{t("users.filter.q")}</label>
          <input
            id={qId}
            type="search"
            maxLength={100}
            className="input"
            placeholder={t("users.filter.qPlaceholder")}
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        <button type="submit" disabled={busy} className={`btn-sm self-end ${FOCUS_RING}`}>
          {t("users.filter.apply")}
        </button>
      </form>

      <div className="dt-wrap">
        <div className="scroll">
          <table className="dt">
            <thead>
              <tr>
                <th scope="col">{t("users.col.user")}</th>
                <th scope="col">{t("users.col.role")}</th>
                <th scope="col">{t("users.col.status")}</th>
                <th scope="col">{t("users.col.signIn")}</th>
                <th scope="col">{t("users.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {list.users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    {t("users.empty")}
                  </td>
                </tr>
              ) : null}
              {list.users.map((user) => (
                <tr key={user.id} data-testid={`user-row-${user.email}`}>
                  <td>
                    <span className="font-semibold">{user.name}</span>
                    {user.id === meId ? <span className="muted"> {t("users.you")}</span> : null}
                    <br />
                    <span className="muted break-all">{user.email}</span>
                  </td>
                  <td>
                    <select
                      className="select"
                      aria-label={t("users.roleOf", { email: user.email })}
                      value={user.role}
                      disabled={busy}
                      onChange={(event) => {
                        const next = event.target.value as Role;
                        void change(user, { role: next }, roleQuestion(user, next));
                      }}
                    >
                      {ROLES.map((option) => (
                        <option key={option} value={option}>
                          {t(`account.role.${option}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <span className={`st ${user.isActive ? "ok" : "off"}`}>{t(user.isActive ? "users.status.active" : "users.status.closed")}</span>
                  </td>
                  <td className="muted">{signInLabel(user)}</td>
                  <td className="acts nowrap">
                    {user.isActive ? (
                      <button
                        type="button"
                        className={`btn-sm btn-danger ${FOCUS_RING}`}
                        aria-label={t("users.action.of", { action: t("users.action.close"), email: user.email })}
                        disabled={busy}
                        onClick={() => void change(user, { isActive: false }, closeQuestion(user))}
                      >
                        {t("users.action.close")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`btn-sm ${FOCUS_RING}`}
                        aria-label={t("users.action.of", { action: t("users.action.open"), email: user.email })}
                        disabled={busy}
                        onClick={() => void change(user, { isActive: true }, null)}
                      >
                        {t("users.action.open")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {list.total > list.users.length ? (
        <p className="text-body text-ink-2" data-testid="users-more">
          {t("users.more", { shown: list.users.length, total: list.total })}
        </p>
      ) : null}
    </div>
  );
}
