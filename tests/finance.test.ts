import { expect, it } from "vitest";
import { budgetInput, formatInr, parseInr } from "@/modules/finance/schema";

it("round-trips Indian INR amounts in exact paise and rejects malformed amounts", () => {
  expect(parseInr(" 12,34,567.09 ")).toBe(123456709);
  expect(parseInr("12.1")).toBe(1210);
  expect(parseInr("0.01")).toBe(1);
  expect(formatInr(-123456709)).toBe("−₹12,34,567.09");
  for (const value of ["", "-1", "1.001", "1e2", "1,,000", "1,2,3", "10,000,000,000.01"])
    expect(parseInr(value)).toBeNull();
  expect(budgetInput.safeParse({ budgetPaise: 1.2, expectedVersion: 1 }).success).toBe(false);
});
