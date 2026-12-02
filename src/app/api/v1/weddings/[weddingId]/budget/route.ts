import { financeRequest, type FinanceContext } from "@/modules/finance/http";

export function GET(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "budget");
}

export function PUT(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "budget");
}
