import { expect, it } from "vitest";
import { templateDeadline } from "@/modules/planning/task-template-schema";

it("uses local calendar days across daylight saving changes", () => {
  const zone = "America/New_York";
  expect(templateDeadline(new Date("2027-03-15T04:30:00Z"), -10, zone)?.toISOString()).toBe("2027-03-05T05:30:00.000Z");
  expect(templateDeadline(new Date("2027-11-08T05:30:14.500Z"), -2, zone)?.toISOString()).toBe("2027-11-06T04:30:14.500Z");
});

it("shifts skipped wall times forward and keeps exact zero-day deadlines", () => {
  const zone = "America/New_York";
  expect(templateDeadline(new Date("2027-03-15T06:30:00Z"), -1, zone)?.toISOString()).toBe("2027-03-14T07:30:00.000Z");
  const repeated = new Date("2027-11-07T06:30:00Z");
  expect(templateDeadline(repeated, 0, zone)).toEqual(repeated);
});
