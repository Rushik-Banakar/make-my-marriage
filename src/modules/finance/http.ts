import { ZodError } from "zod";
import { readAuthEnvironment } from "@/lib/auth/config";
import { getSession } from "@/lib/auth/server";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { withRequestLog } from "@/lib/http/request-log";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { expenseCsv } from "@/modules/finance/csv";
import { addCategory, addPayer, createExpense, FinanceError, readBudget, readCategories, readExpense, readExpenses, readFinanceSummary,
  readExpenseExport, readPayers, removeExpense, setBudget, updateExpense } from "@/modules/finance/finance";
import { expenseExportFilter, ledgerFilter } from "@/modules/finance/schema";

export type FinanceContext = { params: Promise<{ weddingId: string; expenseId?: string }> };
type Target = "budget" | "expense-summary" | "expense-export" | "expenses" | "expense" | "expense-categories" | "expense-payers";

export function financeRequest(request: Request, { params }: FinanceContext, target: Target) {
  return withRequestLog(request, "finance." + target, async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to view wedding finances.");
      const { weddingId, expenseId = "" } = await params;
      const actor = session.user.id;
      if (request.method === "GET") {
        switch (target) {
          case "budget": return apiSuccess(await readBudget(weddingId, actor));
          case "expense-summary": return apiSuccess(await readFinanceSummary(weddingId, actor));
          case "expense-categories": return apiSuccess(await readCategories(weddingId, actor));
          case "expense-payers": return apiSuccess(await readPayers(weddingId, actor));
          case "expense": return apiSuccess(await readExpense(weddingId, actor, expenseId));
          case "expense-export": {
            const params = new URL(request.url).searchParams;
            const query = Object.fromEntries(params);
            if (params.size !== Object.keys(query).length)
              return apiError(422, "VALIDATION_FAILED", "Use each export filter only once.");
            const filter = expenseExportFilter.parse(query);
            const report = await readExpenseExport(weddingId, actor, filter);
            return new Response(expenseCsv(report.rows, report.totalPaise), { headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="wedding-expenses.csv"',
              "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
            } });
          }
          case "expenses": return apiSuccess(await readExpenses(weddingId, actor,
            ledgerFilter.parse(Object.fromEntries(new URL(request.url).searchParams))));
        }
      }
      const config = readAuthEnvironment();
      if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
        return apiError(403, "INVALID_ORIGIN", "Open this form from the wedding workspace.");
      const body = await readJsonBody(request);
      switch (target) {
        case "budget": return apiSuccess(await setBudget(weddingId, actor, body));
        case "expense-categories": return apiSuccess(await addCategory(weddingId, actor, body));
        case "expense-payers": return apiSuccess(await addPayer(weddingId, actor, body));
        case "expense": return apiSuccess(await (request.method === "DELETE"
          ? removeExpense(weddingId, actor, expenseId, body)
          : updateExpense(weddingId, actor, expenseId, body)));
        case "expenses": {
          const result = await createExpense(weddingId, actor, body, request.headers.get("Idempotency-Key"));
          return apiSuccess(result, undefined, { status: result.alreadyCreated ? 200 : 201 });
        }
        default: return apiError(405, "METHOD_NOT_ALLOWED", "This resource is read-only.");
      }
    } catch (error) {
      if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
      if (error instanceof RequestBodyError || error instanceof FinanceError) return apiError(error.status, error.code, error.message);
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "Wedding finances are temporarily unavailable.");
    }
  });
}
