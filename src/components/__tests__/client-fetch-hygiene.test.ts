import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const COMPONENTS_DIR = resolve(ROOT, "src/components");

function collectComponentSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "__tests__") {
      continue;
    }
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      results.push(...collectComponentSourceFiles(fullPath));
    } else if (entry.endsWith(".ts") || entry.endsWith(".tsx")) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("P4_9 client fetch URL hygiene & input bounds guards", () => {
  it("wraps every dynamic ${...} interpolation inside /api/... template literals across src/components/** with encodeURIComponent(...)", () => {
    const files = collectComponentSourceFiles(COMPONENTS_DIR);
    expect(files.length).toBeGreaterThan(0);

    const apiTemplateRegex = /`\/api\/[^`]*`/g;
    const interpolationRegex = /\$\{([^}]+)\}/g;

    const violations: string[] = [];
    let inspectedInterpolations = 0;

    for (const filePath of files) {
      const source = readFileSync(filePath, "utf8");
      const relPath = relative(ROOT, filePath).replaceAll("\\", "/");
      for (const match of source.matchAll(apiTemplateRegex)) {
        const templateLiteral = match[0];
        for (const interp of templateLiteral.matchAll(interpolationRegex)) {
          inspectedInterpolations += 1;
          const expr = interp[1]?.trim() ?? "";
          if (!/^encodeURIComponent\(.+\)$/.test(expr)) {
            violations.push(`${relPath}: ${templateLiteral}`);
          }
        }
      }
    }

    // Sanity check: ensure our scanner actually inspected the dynamic API URLs
    expect(inspectedInterpolations).toBeGreaterThanOrEqual(13);
    expect(violations).toEqual([]);
  });

  it("enforces maxLength={120} on #ledger-search in ledger-view.tsx", () => {
    const ledgerView = readFileSync(
      resolve(COMPONENTS_DIR, "ledger/ledger-view.tsx"),
      "utf8",
    );
    expect(ledgerView).toMatch(
      /id="ledger-search"[\s\S]*?maxLength=\{120\}/,
    );
  });

  it("validates billingMonth with Number.isInteger in recurring-rule-sheet.tsx", () => {
    const recurringSheet = readFileSync(
      resolve(COMPONENTS_DIR, "bills/recurring-rule-sheet.tsx"),
      "utf8",
    );
    expect(recurringSheet).toMatch(
      /!Number\.isInteger\(billingMonth\)\s*\|\|\s*billingMonth\s*<\s*1\s*\|\|\s*billingMonth\s*>\s*12/,
    );
  });
});
