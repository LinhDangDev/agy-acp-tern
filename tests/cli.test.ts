import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolveCliMode } from "../src/cli.ts";
import { AGY_OMP_VERSION } from "../src/version.ts";

describe("release binary CLI dispatch", () => {
  test("defaults to the standalone app", () => {
    expect(resolveCliMode("/usr/local/bin/agy-omp", [], {})).toBe("app");
    expect(resolveCliMode("C:\\Users\\dev\\agy-omp.exe", [], {})).toBe("app");
  });

  test("selects the ACP proxy by executable basename", () => {
    expect(resolveCliMode("/usr/local/bin/agy-acp-omp", [], {})).toBe("proxy");
    expect(resolveCliMode("C:\\Users\\dev\\agy-acp-omp.exe", [], {})).toBe("proxy");
  });

  test("selects the ACP proxy from AGY_OMP_MODE or --acp-proxy", () => {
    expect(resolveCliMode("/bin/agy-omp", [], { AGY_OMP_MODE: "proxy" })).toBe("proxy");
    expect(resolveCliMode("/bin/agy-omp", [], { AGY_OMP_MODE: "APP" })).toBe("app");
    expect(resolveCliMode("/bin/agy-omp", ["--acp-proxy"], {})).toBe("proxy");
    expect(resolveCliMode("/bin/agy-acp-omp", ["--acp-proxy"], { AGY_OMP_MODE: "app" })).toBe("app");
  });

  test("version constant matches package.json", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(AGY_OMP_VERSION).toBe(pkg.version);
  });
});
