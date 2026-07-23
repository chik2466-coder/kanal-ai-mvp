import { errorResponse, jsonResponse } from "../../../lib/history-http";
import { getProjectSummaries } from "../../../lib/project-list";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return jsonResponse({ projects: await getProjectSummaries() });
  } catch (error) {
    return errorResponse(error);
  }
}
