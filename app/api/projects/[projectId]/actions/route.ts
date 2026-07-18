import { errorResponse, jsonResponse, readJsonObject } from "../../../../../lib/history-http";
import { runProjectAction } from "../../../../../lib/project-store";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await readJsonObject(request);
    const action = await runProjectAction(projectId, body);
    return jsonResponse({ ok: true, ...action });
  } catch (error) {
    return errorResponse(error);
  }
}
