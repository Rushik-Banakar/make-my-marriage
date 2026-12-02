import { financeRequest, type FinanceContext } from "@/modules/finance/http";

export function GET(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "expense-categories");
}

export function POST(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "expense-categories");
}
