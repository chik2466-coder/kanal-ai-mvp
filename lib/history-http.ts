import { HistoryApiError } from "./history-store";

export function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
}

export function errorResponse(error: unknown) {
  if (error instanceof HistoryApiError) {
    return jsonResponse(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? null,
        },
      },
      error.status,
    );
  }
  console.error("History API failed", error);
  return jsonResponse(
    {
      ok: false,
      error: {
        code: "internal_error",
        message: "History API request failed.",
      },
    },
    500,
  );
}

export async function readJsonObject(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLocaleLowerCase("en-US").includes("application/json")) {
    throw new HistoryApiError("Content-Type must be application/json.", 415, "unsupported_media_type");
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > 6_000_000) {
    throw new HistoryApiError("Request body exceeds 6 MB.", 413, "payload_too_large");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HistoryApiError("Request body is not valid JSON.", 400, "invalid_json");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HistoryApiError("Request body must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}
