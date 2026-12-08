import { describe, expect, it } from "vitest";
import {
  calculateDueDate,
  calculateFineFromSnapshot,
  hasOverlappingFineSlabs,
  isValidRegisterNumber,
  renderTemplate,
  type FineSlab,
  type FineSnapshot,
} from "./loan-rules";

const standardSlabs: FineSlab[] = [
  { from_day: 1, to_day: 7, rate_per_day: 1 },
  { from_day: 8, to_day: 14, rate_per_day: 2 },
  { from_day: 15, to_day: 30, rate_per_day: 5 },
  { from_day: 31, to_day: null, rate_per_day: 10 },
];

function snapshot(dueDate: string, updates: Partial<FineSnapshot> = {}): FineSnapshot {
  return {
    dueDate,
    graceDays: 0,
    finesEnabled: true,
    countHolidays: true,
    slabs: standardSlabs,
    fineCapType: "none",
    fineCapValue: 0,
    bookPrice: 1000,
    ...updates,
  };
}

describe("fine calculation mirror", () => {
  it("matches the 20-day worked example at ₹51", () => {
    expect(calculateFineFromSnapshot(snapshot("2026-01-01"), "2026-01-21")).toBe(51);
  });

  it("matches the 35-day worked example at ₹151", () => {
    expect(calculateFineFromSnapshot(snapshot("2026-01-01"), "2026-02-05")).toBe(151);
  });

  it("does not charge on the due date and respects grace days", () => {
    expect(calculateFineFromSnapshot(snapshot("2026-01-01"), "2026-01-01")).toBe(0);
    expect(calculateFineFromSnapshot(snapshot("2026-01-01", { graceDays: 3 }), "2026-01-04")).toBe(0);
  });

  it("excludes holidays and Sundays when the snapshot excludes holidays", () => {
    const holidays = new Set(["2026-01-05"]);
    const result = calculateFineFromSnapshot(snapshot("2026-01-02", { countHolidays: false, slabs: [{ from_day: 1, to_day: null, rate_per_day: 1 }] }), "2026-01-06", holidays, true);
    expect(result).toBe(2);
  });

  it("applies the snapshot cap and does not consult live rules", () => {
    expect(calculateFineFromSnapshot(snapshot("2026-01-01", { fineCapType: "flat", fineCapValue: 25 }), "2026-01-21")).toBe(25);
    expect(calculateFineFromSnapshot(snapshot("2026-01-01", { fineCapType: "book_price", bookPrice: 10 }), "2026-01-21")).toBe(10);
  });
});

describe("due date calculation", () => {
  it("extends Sunday and configured holidays to the next working day", () => {
    expect(calculateDueDate("2026-01-02", 2, { extendToWorkingDay: true, sundayClosed: true, holidayDates: new Set(["2026-01-05"]) })).toBe("2026-01-06");
  });

  it("leaves due dates unchanged when extension is disabled", () => {
    expect(calculateDueDate("2026-01-02", 2, { extendToWorkingDay: false })).toBe("2026-01-04");
  });
});

describe("template and validation helpers", () => {
  it("renders known placeholders and leaves unknown placeholders visible", () => {
    expect(renderTemplate("Hi {{student_name}}, fine {{fine_amount}} {{other}}", { student_name: "Asha", fine_amount: "₹5" })).toEqual({
      rendered: "Hi Asha, fine ₹5 {{other}}",
      unknown: ["other"],
    });
  });

  it("validates register numbers with the configured expression", () => {
    expect(isValidRegisterNumber("RA1234567890123", "^[A-Z]{2}[0-9]{13}$")).toBe(true);
    expect(isValidRegisterNumber("wrong", "^[A-Z]{2}[0-9]{13}$")).toBe(false);
    expect(isValidRegisterNumber("anything", "[invalid")).toBe(false);
  });

  it("detects overlapping active slabs only for matching roles", () => {
    expect(hasOverlappingFineSlabs([
      { from_day: 1, to_day: 7, rate_per_day: 1 },
      { from_day: 7, to_day: 14, rate_per_day: 2 },
    ])).toBe(true);
    expect(hasOverlappingFineSlabs([
      { role: "student", from_day: 1, to_day: 7, rate_per_day: 1 },
      { role: "faculty", from_day: 1, to_day: 7, rate_per_day: 2 },
    ])).toBe(false);
  });
});
