import { describe, expect, it } from "vitest";
import {
  advanceRecurringRunDate,
  classifyManualBillStatus,
  computeInitialNextRunDate,
  diffIsoDays,
  shouldSendManualReminder,
  summarizeUpcomingManualBills,
} from "../recurring";

describe("src/domain/recurring", () => {
  describe("diffIsoDays", () => {
    it("computes exact calendar day deltas across month and leap-year boundaries", () => {
      expect(diffIsoDays("2026-12-06", "2026-12-06")).toBe(0);
      expect(diffIsoDays("2026-12-06", "2026-12-09")).toBe(3);
      expect(diffIsoDays("2026-12-06", "2026-12-05")).toBe(-1);
      expect(diffIsoDays("2024-02-28", "2024-03-01")).toBe(2);
      expect(diffIsoDays("2025-02-28", "2025-03-01")).toBe(1);
      expect(diffIsoDays("2026-12-30", "2027-01-02")).toBe(3);
    });

    it("throws RangeError on invalid ISO dates", () => {
      expect(() => diffIsoDays("2026-02-29", "2026-03-01")).toThrow(RangeError);
      expect(() => diffIsoDays("2026-03-01", "not-a-date")).toThrow(RangeError);
    });
  });

  describe("computeInitialNextRunDate", () => {
    it("computes MONTHLY initial run date before, on, and after billingDay", () => {
      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 15, billingMonth: null },
          "2026-11-10",
        ),
      ).toBe("2026-11-15");

      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 15, billingMonth: null },
          "2026-11-15",
        ),
      ).toBe("2026-11-15");

      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 15, billingMonth: null },
          "2026-11-16",
        ),
      ).toBe("2026-12-15");

      // Year rollover from Dec to Jan
      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 5, billingMonth: null },
          "2026-12-20",
        ),
      ).toBe("2027-01-05");
    });

    it("clamps MONTHLY billingDay 29/30/31 for short and leap-year Feb months", () => {
      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 31, billingMonth: null },
          "2026-02-01",
        ),
      ).toBe("2026-02-28");

      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 31, billingMonth: null },
          "2024-02-01",
        ),
      ).toBe("2024-02-29");

      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 31, billingMonth: null },
          "2026-04-30",
        ),
      ).toBe("2026-04-30");

      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 31, billingMonth: null },
          "2026-01-31",
        ),
      ).toBe("2026-01-31");

      expect(
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 31, billingMonth: null },
          "2026-02-28",
        ),
      ).toBe("2026-02-28");
    });

    it("computes YEARLY initial run date including Feb 29 leap clamping and year rollover", () => {
      expect(
        computeInitialNextRunDate(
          { frequency: "YEARLY", billingDay: 29, billingMonth: 2 },
          "2024-01-15",
        ),
      ).toBe("2024-02-29");

      expect(
        computeInitialNextRunDate(
          { frequency: "YEARLY", billingDay: 29, billingMonth: 2 },
          "2024-02-29",
        ),
      ).toBe("2024-02-29");

      expect(
        computeInitialNextRunDate(
          { frequency: "YEARLY", billingDay: 29, billingMonth: 2 },
          "2024-03-01",
        ),
      ).toBe("2025-02-28");

      expect(
        computeInitialNextRunDate(
          { frequency: "YEARLY", billingDay: 10, billingMonth: 12 },
          "2026-12-15",
        ),
      ).toBe("2027-12-10");
    });

    it("throws RangeError on invalid schedule inputs", () => {
      expect(() =>
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 0, billingMonth: null },
          "2026-12-06",
        ),
      ).toThrow(RangeError);
      expect(() =>
        computeInitialNextRunDate(
          { frequency: "YEARLY", billingDay: 15, billingMonth: null },
          "2026-12-06",
        ),
      ).toThrow(RangeError);
      expect(() =>
        computeInitialNextRunDate(
          { frequency: "MONTHLY", billingDay: 15, billingMonth: 3 },
          "2026-12-06",
        ),
      ).toThrow(RangeError);
    });
  });

  describe("advanceRecurringRunDate", () => {
    it("recovers billingDay 31 after short months and handles leap Feb", () => {
      const rule31 = { frequency: "MONTHLY", billingDay: 31, billingMonth: null } as const;
      const feb2026 = advanceRecurringRunDate("2026-01-31", rule31);
      expect(feb2026).toBe("2026-02-28");
      const mar2026 = advanceRecurringRunDate(feb2026, rule31);
      expect(mar2026).toBe("2026-03-31");
      const apr2026 = advanceRecurringRunDate(mar2026, rule31);
      expect(apr2026).toBe("2026-04-30");
      const may2026 = advanceRecurringRunDate(apr2026, rule31);
      expect(may2026).toBe("2026-05-31");

      // Leap year Feb 29 -> Mar 31 recovery
      const feb2024 = advanceRecurringRunDate("2024-01-31", rule31);
      expect(feb2024).toBe("2024-02-29");
      expect(advanceRecurringRunDate(feb2024, rule31)).toBe("2024-03-31");
    });

    it("handles MONTHLY Dec -> Jan rollover", () => {
      expect(
        advanceRecurringRunDate("2026-12-31", {
          frequency: "MONTHLY",
          billingDay: 31,
          billingMonth: null,
        }),
      ).toBe("2027-01-31");
    });

    it("advances YEARLY rules and recovers Feb 29 on next leap year", () => {
      const leapRule = { frequency: "YEARLY", billingDay: 29, billingMonth: 2 } as const;
      const y2025 = advanceRecurringRunDate("2024-02-29", leapRule);
      expect(y2025).toBe("2025-02-28");
      const y2026 = advanceRecurringRunDate(y2025, leapRule);
      expect(y2026).toBe("2026-02-28");
      const y2027 = advanceRecurringRunDate(y2026, leapRule);
      expect(y2027).toBe("2027-02-28");
      const y2028 = advanceRecurringRunDate(y2027, leapRule);
      expect(y2028).toBe("2028-02-29");
    });

    it("throws RangeError on invalid run date", () => {
      expect(() =>
        advanceRecurringRunDate("2026-02-29", {
          frequency: "MONTHLY",
          billingDay: 28,
          billingMonth: null,
        }),
      ).toThrow(RangeError);
    });
  });

  describe("classifyManualBillStatus", () => {
    it("classifies OVERDUE, DUE_TODAY, UPCOMING, and SCHEDULED accurately", () => {
      expect(classifyManualBillStatus("2026-12-05", "2026-12-06")).toEqual({
        status: "OVERDUE",
        daysUntilDue: -1,
      });
      expect(classifyManualBillStatus("2026-12-06", "2026-12-06")).toEqual({
        status: "DUE_TODAY",
        daysUntilDue: 0,
      });
      expect(classifyManualBillStatus("2026-12-07", "2026-12-06")).toEqual({
        status: "UPCOMING",
        daysUntilDue: 1,
      });
      expect(classifyManualBillStatus("2026-12-13", "2026-12-06")).toEqual({
        status: "UPCOMING",
        daysUntilDue: 7,
      });
      expect(classifyManualBillStatus("2026-12-14", "2026-12-06")).toEqual({
        status: "SCHEDULED",
        daysUntilDue: 8,
      });
    });

    it("supports custom upcoming window and rejects negative window", () => {
      expect(classifyManualBillStatus("2026-12-09", "2026-12-06", 3).status).toBe(
        "UPCOMING",
      );
      expect(classifyManualBillStatus("2026-12-10", "2026-12-06", 3).status).toBe(
        "SCHEDULED",
      );
      expect(() => classifyManualBillStatus("2026-12-06", "2026-12-06", -1)).toThrow(
        RangeError,
      );
    });
  });

  describe("shouldSendManualReminder", () => {
    it("triggers only for active MANUAL_PAY at 3, 1, and 0 days before due date with same-day dedup", () => {
      const base = {
        isActive: true,
        actionType: "MANUAL_PAY" as const,
        nextRunDate: "2026-12-10",
        lastRemindedDate: null,
      };

      expect(shouldSendManualReminder(base, "2026-12-06")).toBe(false); // 4 days before
      expect(shouldSendManualReminder(base, "2026-12-07")).toBe(true); // 3 days before
      expect(shouldSendManualReminder(base, "2026-12-08")).toBe(false); // 2 days before
      expect(shouldSendManualReminder(base, "2026-12-09")).toBe(true); // 1 day before
      expect(shouldSendManualReminder(base, "2026-12-10")).toBe(true); // due today
      expect(shouldSendManualReminder(base, "2026-12-11")).toBe(false); // overdue

      // Dedup on same day
      expect(
        shouldSendManualReminder(
          { ...base, lastRemindedDate: "2026-12-07" },
          "2026-12-07",
        ),
      ).toBe(false);

      // Allows subsequent milestone (reminded at -3d, now at -1d)
      expect(
        shouldSendManualReminder(
          { ...base, lastRemindedDate: "2026-12-07" },
          "2026-12-09",
        ),
      ).toBe(true);

      // Ignores AUTO_CHARGE and paused rules
      expect(
        shouldSendManualReminder(
          { ...base, actionType: "AUTO_CHARGE" },
          "2026-12-10",
        ),
      ).toBe(false);
      expect(
        shouldSendManualReminder({ ...base, isActive: false }, "2026-12-10"),
      ).toBe(false);
    });
  });

  describe("summarizeUpcomingManualBills", () => {
    it("filters active MANUAL_PAY due within window and sorts overdue/earliest first", () => {
      const items = summarizeUpcomingManualBills(
        [
          {
            id: "r-auto",
            title: "Streaming Sub",
            amountSatang: 39_900,
            walletId: "w-1",
            categoryId: null,
            actionType: "AUTO_CHARGE",
            isActive: true,
            nextRunDate: "2026-12-06",
          },
          {
            id: "r-paused",
            title: "Paused Rent",
            amountSatang: 1_000_000,
            walletId: "w-1",
            categoryId: null,
            actionType: "MANUAL_PAY",
            isActive: false,
            nextRunDate: "2026-12-06",
          },
          {
            id: "r-far",
            title: "Far Tax",
            amountSatang: 500_000,
            walletId: "w-1",
            categoryId: null,
            actionType: "MANUAL_PAY",
            isActive: true,
            nextRunDate: "2026-12-20",
          },
          {
            id: "r-upcoming",
            title: "Phone Plan",
            amountSatang: 69_900,
            walletId: "w-1",
            categoryId: "c-1",
            actionType: "MANUAL_PAY",
            isActive: true,
            nextRunDate: "2026-12-09",
          },
          {
            id: "r-overdue",
            title: "Monthly Rent",
            amountSatang: 1_200_000,
            walletId: "w-1",
            categoryId: null,
            actionType: "MANUAL_PAY",
            isActive: true,
            nextRunDate: "2026-12-05",
          },
          {
            id: "r-today",
            title: "Water Bill",
            amountSatang: 25_000,
            walletId: "w-1",
            categoryId: null,
            actionType: "MANUAL_PAY",
            isActive: true,
            nextRunDate: "2026-12-06",
          },
        ],
        "2026-12-06",
      );

      expect(items).toEqual([
        {
          id: "r-overdue",
          title: "Monthly Rent",
          amountSatang: 1_200_000,
          walletId: "w-1",
          categoryId: null,
          nextRunDate: "2026-12-05",
          daysUntilDue: -1,
          status: "OVERDUE",
        },
        {
          id: "r-today",
          title: "Water Bill",
          amountSatang: 25_000,
          walletId: "w-1",
          categoryId: null,
          nextRunDate: "2026-12-06",
          daysUntilDue: 0,
          status: "DUE_TODAY",
        },
        {
          id: "r-upcoming",
          title: "Phone Plan",
          amountSatang: 69_900,
          walletId: "w-1",
          categoryId: "c-1",
          nextRunDate: "2026-12-09",
          daysUntilDue: 3,
          status: "UPCOMING",
        },
      ]);
    });
  });
});
