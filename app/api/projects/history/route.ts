import { errorResponse, jsonResponse } from "../../../../lib/history-http";
import { getHistoryEnvelope } from "../../../../lib/history-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return jsonResponse(await getHistoryEnvelope());
  } catch (error) {
    return errorResponse(error);
  }
}
