import {existsSync, readdirSync, readFileSync, statSync} from "node:fs";
import path from "node:path";
import {describe, expect, it} from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const APP_DIR = path.join(REPO_ROOT, "app");

function collectTsxFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      collectTsxFiles(full, acc);
    } else if (
      entry.endsWith(".tsx") &&
      !entry.endsWith(".test.tsx") &&
      !entry.endsWith(".spec.tsx")
    ) {
      acc.push(full);
    }
  }
  return acc;
}

const RELOAD_ALLOWLIST = new Set([
  "app/components/ErrorBoundary.tsx",
  "app/client.tsx",
]);

describe("design system & UX drift guardrails", () => {
  const tsxFiles = collectTsxFiles(APP_DIR);

  it("keeps the retired legacy src/ directory removed", () => {
    expect(existsSync(path.join(REPO_ROOT, "src"))).toBe(false);
  });

  it("forbids bare monospace/sans-serif or legacy apparat fontFamily overrides", () => {
    const violations: string[] = [];
    const bareFontRe =
      /fontFamily\s*:\s*(?:["'](?:monospace|sans-serif)["']|["'][^"']*apparat[^"']*["'])/i;

    for (const file of tsxFiles) {
      const content = readFileSync(file, "utf8");
      const lines = content.split("\n");
      lines.forEach((line, idx) => {
        if (bareFontRe.test(line)) {
          violations.push(
            `${path.relative(REPO_ROOT, file)}:${idx + 1}: ${line.trim()}`,
          );
        }
      });
    }

    expect(
      violations,
      `Use fontFamilyMono or theme.typography.fontFamily instead of bare/legacy fonts:\n${violations.join("\n")}`,
    ).toEqual([]);
  });

  it("forbids window.location.reload() outside fatal crash/bootstrap recovery", () => {
    const violations: string[] = [];

    for (const file of tsxFiles) {
      const rel = path.relative(REPO_ROOT, file);
      if (RELOAD_ALLOWLIST.has(rel)) continue;
      const content = readFileSync(file, "utf8");
      if (content.includes("window.location.reload")) {
        violations.push(rel);
      }
    }

    expect(
      violations,
      `Use React Query refetch() / invalidateQueries() instead of window.location.reload():\n${violations.join("\n")}`,
    ).toEqual([]);
  });

  it("forbids nesting <Button> inside <Link>", () => {
    const violations: string[] = [];
    const nestedRe = /<Link\b[^>]*>\s*<Button\b/s;

    for (const file of tsxFiles) {
      const content = readFileSync(file, "utf8");
      if (nestedRe.test(content)) {
        violations.push(path.relative(REPO_ROOT, file));
      }
    }

    expect(
      violations,
      `Use <Button component={Link} to={...}> instead of nesting <Button> inside <Link>:\n${violations.join("\n")}`,
    ).toEqual([]);
  });
});
