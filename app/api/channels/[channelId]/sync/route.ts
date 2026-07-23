import { synchronizeChannel } from "../../../../../lib/channel-store";
import { errorResponse, jsonResponse } from "../../../../../lib/history-http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ channelId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { channelId } = await context.params;
    return jsonResponse(await synchronizeChannel(channelId, "manual"));
  } catch (error) {
    return errorResponse(error);
  }
}
