import { describe, expect, it } from "vitest";
import { parseAdminCreateArgs } from "./admin-create-args";

describe("parseAdminCreateArgs", () => {
  it("reads --email, --name and --password in any order", () => {
    expect(parseAdminCreateArgs(["--email", "admin@chula.ac.th"])).toEqual({ email: "admin@chula.ac.th" });
    expect(parseAdminCreateArgs(["--name", "Backup Admin", "--password", "s3cret-value", "--email", "a@chula.ac.th"])).toEqual({
      email: "a@chula.ac.th",
      name: "Backup Admin",
      password: "s3cret-value",
    });
  });

  it("refuses a missing --email", () => {
    expect(() => parseAdminCreateArgs([])).toThrow("--email is required");
    expect(() => parseAdminCreateArgs(["--name", "X"])).toThrow("--email is required");
  });

  it("refuses an option without a value, also when the next word is another option", () => {
    expect(() => parseAdminCreateArgs(["--email"])).toThrow("--email needs a value");
    expect(() => parseAdminCreateArgs(["--email", "--name", "X"])).toThrow("--email needs a value");
    expect(() => parseAdminCreateArgs(["--email", ""])).toThrow("--email needs a value");
  });

  it("refuses an option given twice and an unknown option", () => {
    expect(() => parseAdminCreateArgs(["--email", "a@x.com", "--email", "b@x.com"])).toThrow("--email was given twice");
    expect(() => parseAdminCreateArgs(["--email", "a@x.com", "--role", "ADMIN"])).toThrow("unknown option --role");
  });

  it("refuses the --option=value form and a word that belongs to no option, without repeating the value", () => {
    const cases: string[][] = [
      ["--email", "a@x.com", "--password=hunter2-secret"],
      ["--email", "a@x.com", "--pasword=hunter2-secret"],
      ["--email", "a@x.com", "hunter2-secret"],
      ["--email", "a@x.com", "--pasword", "hunter2-secret"],
    ];
    for (const argv of cases) {
      let message = "";
      try {
        parseAdminCreateArgs(argv);
      } catch (error) {
        message = String(error);
      }
      expect(message, argv.join(" ")).not.toBe("");
      expect(message, argv.join(" ")).not.toContain("hunter2");
      expect(message, argv.join(" ")).not.toContain("a@x.com");
    }
    expect(() => parseAdminCreateArgs(cases[0])).toThrow("write --password <value>, not --password=<value>");
    expect(() => parseAdminCreateArgs(cases[2])).toThrow("unexpected word at position 3");
  });
});
