import { z } from "zod";

export const financeId = z.string().regex(/^[a-f0-9]{24}$/i, "Choose a valid record.").transform(value => value.toLowerCase());
const maxPaise = 1_000_000_000_000;
const paise = z.number().int().min(0).max(maxPaise, "Enter a smaller amount.");
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const label = z.string().trim().min(1, "Enter a name.").max(100).regex(/^[^\p{Cc}]+$/u, "Enter a single-line name.");
export const budgetInput = z.strictObject({ budgetPaise: paise, expectedVersion: version });
export const categoryInput = z.strictObject({ name: label });
export const payerInput = z.union([
  z.strictObject({ displayName: label }),
  z.strictObject({ linkedMemberId: financeId }),
]);
export const expenseInput = z.strictObject({
  title: label, amountPaise: paise.min(1, "Enter a positive amount."), categoryId: financeId, payerId: financeId,
  eventId: financeId.nullable().optional(), expenseDate: z.iso.datetime({ offset: true }),
  notes: z.string().trim().max(2000).default(""),
});
export const expensePatch = expenseInput.partial().extend({ expectedVersion: version });
export const expenseDelete = z.strictObject({ expectedVersion: version });
export const ledgerFilter = z.strictObject({
  event: z.union([financeId, z.literal("none")]).optional(),
  payer: financeId.optional(),
  search: z.string().trim().max(100).regex(/^[^\p{Cc}]*$/u).optional(),
  page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
});
export type LedgerFilter = z.output<typeof ledgerFilter>;
export const expensePageSize = 25;
const reportFields = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  eventId: z.union([financeId, z.literal("none")]).optional(),
};
const orderedRange = ({ from, to }: { from?: string; to?: string }) => !from || !to || from <= to;
const dateRangeError = { path: ["to"], message: "End date must be on or after the start date." };
export const reportFilter = z.strictObject(reportFields).refine(orderedRange, dateRangeError);
export const reportPageFilter = z.strictObject({ ...reportFields, page: ledgerFilter.shape.page }).refine(orderedRange, dateRangeError);
export const expenseExportFilter = z.strictObject({
  ...reportFields, format: z.literal("csv").default("csv"),
}).refine(orderedRange, dateRangeError);
export type ReportFilter = z.infer<typeof reportFilter>;
export type ExpenseReportRow = { date: string; ceremony: string; category: string; payer: string; title: string; amountPaise: number };
export const expenseExportLimit = 5000;

// Read decimal text into integer paise before touching binary floating point.
export function parseInr(value: string) {
  const text = value.trim();
  const amount = /^(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
  if (text.length > 24 || !amount.test(text)) return null;
  const [rupees, fraction = ""] = text.replaceAll(",", "").split(".");
  const result = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return paise.safeParse(result).success ? result : null;
}

const rupeesFormat = new Intl.NumberFormat("en-IN");
export function formatInr(paise: number) {
  const absolute = Math.abs(paise);
  return `${paise < 0 ? "−" : ""}₹${rupeesFormat.format(Math.floor(absolute / 100))}.${String(absolute % 100).padStart(2, "0")}`;
}
export function inputInr(paise: number) {
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}
