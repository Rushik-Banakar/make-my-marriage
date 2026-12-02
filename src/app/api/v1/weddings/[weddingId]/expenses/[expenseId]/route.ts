import { financeRequest, type FinanceContext } from "@/modules/finance/http";

export function GET(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "expense");
}

export function PATCH(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "expense");
}

export function DELETE(request: Request, context: FinanceContext) {
  return financeRequest(request, context, "expense");
}
