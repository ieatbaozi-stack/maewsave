import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Wallet } from "lucide-react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateField, SelectField } from "../form-fields";

const ROOT = resolve(__dirname, "../../../..");

describe("iOS-polished Form Field Primitives & globals.css rules", () => {
  it("renders SelectField in default elevated and surface variants with ChevronDown and optional leadingIcon", () => {
    const defaultHtml = renderToString(
      <SelectField id="test-select" defaultValue="a" aria-label="Test select">
        <option value="a">Option A</option>
      </SelectField>,
    );

    expect(defaultHtml).toContain("relative min-w-0 w-full");
    expect(defaultHtml).toContain("h-12 min-h-12 w-full min-w-0 appearance-none");
    expect(defaultHtml).toContain("pl-4 pr-11");
    expect(defaultHtml).toContain("text-base font-medium leading-normal");
    expect(defaultHtml).toContain("border-border-subtle bg-elevated");
    expect(defaultHtml).toContain("lucide-chevron-down");
    expect(defaultHtml).not.toContain("backdrop-blur");

    const withIconHtml = renderToString(
      <SelectField
        id="wallet-select"
        surface="surface"
        leadingIcon={<Wallet className="h-4 w-4" />}
        defaultValue="all"
        aria-label="Wallet filter"
      >
        <option value="all">All wallets</option>
      </SelectField>,
    );

    expect(withIconHtml).toContain("pl-11 pr-11");
    expect(withIconHtml).toContain("border-border-subtle bg-surface");
    expect(withIconHtml).toContain("lucide-wallet");
    expect(withIconHtml).toContain("lucide-chevron-down");
    expect(withIconHtml).not.toContain("backdrop-blur");
  });

  it("renders SelectField in warning tone with solid semantic warning border & surface tokens", () => {
    const html = renderToString(
      <SelectField
        id="cat-select"
        tone="warning"
        defaultValue=""
        aria-label="Category"
      >
        <option value="">Uncategorized</option>
      </SelectField>,
    );

    expect(html).toContain("border-status-warning-border bg-status-warning-surface");
    expect(html).toContain("text-status-warning");
    expect(html).toContain("appearance-none");
    expect(html).not.toContain("backdrop-blur");
  });

  it("renders DateField with Calendar icon, vertical alignment classes, horizontal containment, and tabular-nums", () => {
    const html = renderToString(
      <DateField
        id="tx-date"
        defaultValue="2026-12-19"
        aria-label="Transaction date"
      />,
    );

    expect(html).toContain("relative min-w-0 w-full");
    expect(html).toContain("lucide-calendar");
    expect(html).toContain('type="date"');
    expect(html).toContain("h-12 min-h-12 w-full min-w-0 max-w-full appearance-none");
    expect(html).toContain("py-2.5 pl-11 pr-4");
    expect(html).toContain("text-base tabular-nums font-medium leading-normal");
    expect(html).not.toContain("backdrop-blur");
  });

  it("defines solid warning tokens, select normalization, and centered iOS date alignment in globals.css", () => {
    const css = readFileSync(resolve(ROOT, "src/app/globals.css"), "utf8");

    expect(css).toContain("--status-warning-surface: #FFFBEB;");
    expect(css).toContain("--status-warning-border: #F59E0B;");
    expect(css).toContain("--status-warning-surface: #241D11;");
    expect(css).toContain("--status-warning-border: #D97706;");
    expect(css).toContain("--color-status-warning-surface: var(--status-warning-surface);");
    expect(css).toContain("--color-status-warning-border: var(--status-warning-border);");

    expect(css).toMatch(
      /select\s*\{[\s\S]*?-webkit-appearance:\s*none;[\s\S]*?appearance:\s*none;[\s\S]*?line-height:\s*1\.5;[\s\S]*?background-image:\s*none;/,
    );
    expect(css).toMatch(
      /input\[type="date"\]\s*\{[\s\S]*?display:\s*flex;[\s\S]*?align-items:\s*center;[\s\S]*?min-width:\s*0;[\s\S]*?max-width:\s*100%;[\s\S]*?line-height:\s*1\.5;/,
    );
    expect(css).toMatch(
      /input\[type="date"\]::-webkit-date-and-time-value\s*\{[\s\S]*?text-align:\s*left;[\s\S]*?margin:\s*0;[\s\S]*?line-height:\s*1\.5;[\s\S]*?min-height:\s*1\.5em;/,
    );
    expect(css).toMatch(
      /input\[type="date"\]::-webkit-datetime-edit\s*\{[\s\S]*?display:\s*inline-flex;[\s\S]*?align-items:\s*center;[\s\S]*?padding:\s*0;[\s\S]*?line-height:\s*1\.5;/,
    );
  });
});
