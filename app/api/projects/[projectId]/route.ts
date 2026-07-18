import { errorResponse, jsonResponse } from "../../../../lib/history-http";
import { getProject } from "../../../../lib/project-store";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    return jsonResponse(await getProject(projectId));
  } catch (error) {
    return errorResponse(error);
  }
}
