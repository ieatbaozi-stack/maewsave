import { describe, expect, it, vi } from "vitest";
import { runLocaleChange, runSignOut } from "../preferences-controls";

describe("src/components/settings/preferences-controls", () => {
  describe("runLocaleChange", () => {
    it("refreshes the router cache when locale update succeeds", async () => {
      const setLocale = vi.fn(async () => ({ ok: true }));
      const refreshRouter = vi.fn();

      const ok = await runLocaleChange("en", setLocale, refreshRouter);

      expect(ok).toBe(true);
      expect(setLocale).toHaveBeenCalledWith("en");
      expect(refreshRouter).toHaveBeenCalledTimes(1);
    });

    it("does not refresh the router when locale action returns ok=false or throws", async () => {
      const refreshRouter = vi.fn();

      const failed = await runLocaleChange(
        "th",
        async () => ({ ok: false }),
        refreshRouter,
      );
      expect(failed).toBe(false);
      expect(refreshRouter).not.toHaveBeenCalled();

      const threw = await runLocaleChange(
        "th",
        async () => {
          throw new Error("network");
        },
        refreshRouter,
      );
      expect(threw).toBe(false);
      expect(refreshRouter).not.toHaveBeenCalled();
    });
  });

  describe("runSignOut", () => {
    it("performs a hard navigation replace to /sign-in on success so dynamic router cache and memory are wiped", async () => {
      const signOut = vi.fn(async () => ({}));
      const replaceLocation = vi.fn();

      const ok = await runSignOut(signOut, replaceLocation);

      expect(ok).toBe(true);
      expect(signOut).toHaveBeenCalledTimes(1);
      expect(replaceLocation).toHaveBeenCalledWith("/sign-in");
    });

    it("aborts navigation and returns false when signOut returns an error or throws", async () => {
      const replaceLocation = vi.fn();

      const withError = await runSignOut(
        async () => ({ error: { message: "failed" } }),
        replaceLocation,
      );
      expect(withError).toBe(false);
      expect(replaceLocation).not.toHaveBeenCalled();

      const threw = await runSignOut(
        async () => {
          throw new Error("network");
        },
        replaceLocation,
      );
      expect(threw).toBe(false);
      expect(replaceLocation).not.toHaveBeenCalled();
    });
  });
});
