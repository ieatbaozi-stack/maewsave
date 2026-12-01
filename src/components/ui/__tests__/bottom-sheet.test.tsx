import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  BottomSheet,
  getClientHydratedSnapshot,
  getServerHydratedSnapshot,
} from "../bottom-sheet";

describe("src/components/ui/bottom-sheet", () => {
  it("uses hydration-safe snapshots (false on server, true on client)", () => {
    expect(getServerHydratedSnapshot()).toBe(false);
    expect(getClientHydratedSnapshot()).toBe(true);
  });

  it("returns empty SSR markup even when initially open (e.g. /?compose=1) so body portal never causes hydration mismatch", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={{ common: { close: "Close" } }}
      >
        <BottomSheet open={true} onClose={() => {}} title="New transaction">
          <p>Sheet body</p>
        </BottomSheet>
      </NextIntlClientProvider>,
    );

    expect(html).toBe("");
  });
});
