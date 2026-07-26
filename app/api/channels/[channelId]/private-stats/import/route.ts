import {
  authorizePrivateStatsRequest,
  getPrivateStatsPayloadLimit,
  importPrivateStatsSnapshot,
} from "../../../../../../lib/channel-store";
import {
  errorResponse,
  jsonResponse,
  readJsonObject,
} from "../../../../../../lib/history-http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ channelId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const idempotencyKey = await authorizePrivateStatsRequest(request);
    const body = await readJsonObject(request, {
      maxBytes: getPrivateStatsPayloadLimit(),
    });
    const { channelId } = await context.params;
    return jsonResponse(
      await importPrivateStatsSnapshot(channelId, body, idempotencyKey),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
