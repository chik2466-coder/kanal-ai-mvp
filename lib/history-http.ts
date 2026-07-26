import { HistoryApiError } from "./history-store";
import { AiProviderError } from "./ai/deepseek";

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
    const details =
      error.details && typeof error.details === "object" && !Array.isArray(error.details)
        ? (error.details as Record<string, unknown>)
        : null;
    const field =
      details && (details.field === "url" || details.field === "name")
        ? details.field
        : null;
    return jsonResponse(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(field ? { field } : {}),
          details: error.details ?? null,
        },
      },
      error.status,
    );
  }
  if (error instanceof AiProviderError) {
    const statusByCode: Partial<Record<AiProviderError["code"], number>> = {
      configuration: 503,
      timeout: 504,
      aborted: 499,
      network: 503,
      authentication: 502,
      insufficient_credit: 402,
      rate_limit: 429,
      provider_error: 502,
      invalid_response: 502,
      invalid_json: 502,
      schema_validation: 502,
    };
    return jsonResponse(
      {
        ok: false,
        error: {
          code: `ai_${error.code}`,
          message: error.message,
          retryable: error.retryable,
          provider: error.provider,
        },
      },
      statusByCode[error.code] ?? 502,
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

export async function readJsonObject(
  request: Request,
  options: { maxBytes?: number } = {},
) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLocaleLowerCase("en-US").includes("application/json")) {
    throw new HistoryApiError("Content-Type must be application/json.", 415, "unsupported_media_type");
  }
  const maxBytes = options.maxBytes ?? 6_000_000;
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new HistoryApiError(
      `Request body exceeds ${formatByteLimit(maxBytes)}.`,
      413,
      "payload_too_large",
    );
  }
  const text = await readBodyTextWithLimit(request.body, maxBytes);
  if (text === null) {
    throw new HistoryApiError(
      `Request body exceeds ${formatByteLimit(maxBytes)}.`,
      413,
      "payload_too_large",
    );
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

function formatByteLimit(bytes: number) {
  if (bytes % 1_000_000 === 0) return `${bytes / 1_000_000} MB`;
  if (bytes % 1_000 === 0) return `${bytes / 1_000} KB`;
  return `${bytes} bytes`;
}

async function readBodyTextWithLimit(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
) {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let byteLength = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > limit) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}
