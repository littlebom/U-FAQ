export interface AdminCreateArgs {
  email: string;
  name?: string;
  password?: string;
}

const OPTIONS = ["email", "name", "password"] as const;
type Option = (typeof OPTIONS)[number];

const isOption = (name: string): name is Option => (OPTIONS as readonly string[]).includes(name);

/**
 * The arguments of `npm run admin:create`, as `--option value` pairs. Throws on anything else. An error message names
 * the option, or the position of a stray word, and never a value: a value may be a password that was typed in the
 * wrong place, and the message goes to the terminal and to logs.
 */
export function parseAdminCreateArgs(argv: readonly string[]): AdminCreateArgs {
  const found: Partial<Record<Option, string>> = {};
  for (let at = 0; at < argv.length; at += 2) {
    const word = argv[at];
    if (!word.startsWith("--")) throw new Error(`unexpected word at position ${at + 1}`);
    const equals = word.indexOf("=");
    const name = word.slice(2, equals === -1 ? undefined : equals);
    if (!isOption(name)) throw new Error(`unknown option --${/^[a-z-]{1,20}$/.test(name) ? name : "…"}`);
    if (equals !== -1) throw new Error(`write --${name} <value>, not --${name}=<value>`);
    if (found[name] !== undefined) throw new Error(`--${name} was given twice`);
    const value = argv[at + 1];
    if (value === undefined || value === "" || value.startsWith("--")) throw new Error(`--${name} needs a value`);
    found[name] = value;
  }
  if (found.email === undefined) throw new Error("--email is required");
  return {
    email: found.email,
    ...(found.name !== undefined ? { name: found.name } : {}),
    ...(found.password !== undefined ? { password: found.password } : {}),
  };
}
