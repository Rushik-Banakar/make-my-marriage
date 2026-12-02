import { inputInr, type ExpenseReportRow } from "@/modules/finance/schema";

function csvText(text: string) {
  const normalized = text.normalize("NFKC");
  const formula = /^[\p{White_Space}\p{Cf}]*[=+\-@]/u.test(normalized)
    || /^[\p{Z}\p{Cf}]*[\t\r\n]/u.test(normalized);
  const safe = formula ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function* csvLines(rows: readonly ExpenseReportRow[], totalPaise: number) {
  yield "\uFEFFDate,Event,Category,Payer,Title,AmountINR\r\n";
  for (const { date, ceremony, category, payer, title, amountPaise } of rows) {
    yield [date, ceremony, category, payer, title].map(csvText).concat(inputInr(amountPaise)).join(",") + "\r\n";
  }
  yield ",,,,Total," + inputInr(totalPaise) + "\r\n";
}

export function expenseCsv(rows: readonly ExpenseReportRow[], totalPaise: number) {
  const encoder = new TextEncoder();
  const lines = csvLines(rows, totalPaise);
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = lines.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
  });
}
