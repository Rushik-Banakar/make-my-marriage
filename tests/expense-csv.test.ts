import { expect, it, vi } from "vitest";
import { expenseCsv } from "@/modules/finance/csv";
import { financeRequest } from "@/modules/finance/http";
import { expenseExportFilter, reportPageFilter } from "@/modules/finance/schema";

const { readExpenseExport } = vi.hoisted(() => ({ readExpenseExport: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ getSession: async () => ({ user: { id: "owner" } }) }));
vi.mock("@/modules/finance/finance", () => ({ readExpenseExport }));

it("writes an exact INR total and quotes names, punctuation, and formula-like text", async () => {
  const response = new Response(expenseCsv([{
    date: "2026-12-02",
    ceremony: 'Mehendi, "Evening"',
    category: "  =1+1",
    payer: "\u200B＋91",
    title: "\tCatering",
    amountPaise: 100_009,
  }], 100_009));
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(new TextDecoder().decode(bytes)).toBe(
    "Date,Event,Category,Payer,Title,AmountINR\r\n" +
    '"2026-12-02","Mehendi, ""Evening""","\'  =1+1","\'\u200B＋91","\'\tCatering",1000.09\r\n' +
    ",,,,Total,1000.09\r\n",
  );
});

it("validates calendar dates and shared filters before report queries", () => {
  expect(reportPageFilter.parse({ from: "2026-12-02", to: "2026-12-02", page: "2" }).page).toBe(2);
  expect(expenseExportFilter.safeParse({ from: "2026-12-03", to: "2026-12-02" }).success).toBe(false);
  expect(expenseExportFilter.safeParse({ from: "2026-02-29" }).success).toBe(false);
  expect(expenseExportFilter.safeParse({ format: "xlsx" }).success).toBe(false);
});

it("rejects repeated CSV filters before looking up expenses", async () => {
  const weddingId = "64fa00000000000000000031";
  const eventId = "64fa00000000000000000032";
  const request = new Request("http://localhost/api/v1/weddings/" + weddingId +
    "/expenses/export?eventId=" + eventId + "&eventId=none");

  const response = await financeRequest(request, { params: Promise.resolve({ weddingId }) }, "expense-export");

  expect(response.status).toBe(422);
  expect(readExpenseExport).not.toHaveBeenCalled();
});
