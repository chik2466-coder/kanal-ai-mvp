import {
  importExistingChannel,
  listChannels,
} from "../../../lib/channel-store";
import {
  errorResponse,
  jsonResponse,
  readJsonObject,
} from "../../../lib/history-http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return jsonResponse({ channels: await listChannels() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    return jsonResponse(await importExistingChannel(body), 201);
  } catch (error) {
    return errorResponse(error);
  }
}
