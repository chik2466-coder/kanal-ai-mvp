import { errorResponse, jsonResponse, readJsonObject } from "../../../../../lib/history-http";
import { importHistoryCatalog, refreshHistoryPublicPages } from "../../../../../lib/history-refresh";
import {
  HistoryApiError,
  confirmHistoryFeedback,
  importHistorySnapshot,
  interpretHistoryFeedback,
  saveHistoryBrand,
  saveHistoryCalendarItem,
  saveHistoryRule,
  saveProteusBinding,
  setHistoryFilter,
  setHistoryWeighting,
  toggleHistoryRule,
} from "../../../../../lib/history-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const action = body.action;
    if (typeof action !== "string") {
      throw new HistoryApiError("action is required.");
    }

    if (action === "refresh") {
      const result = await refreshHistoryPublicPages(body);
      const failedClosed =
        result.skipped !== true && result.comparableMetricsExtracted !== true;
      return jsonResponse(
        {
          ok: !failedClosed,
          action,
          result,
          activeSnapshotPreserved: true,
          ...(failedClosed
            ? {
                error: {
                  code: "refresh_incomplete",
                  message: "Public refresh did not produce a complete comparable snapshot; the last successful snapshot remains active.",
                },
              }
            : {}),
        },
        failedClosed ? 502 : 200,
      );
    }

    let result: unknown;
    switch (action) {
      case "set_filter":
        result = await setHistoryFilter(
          body.minimumViews ?? body.minViews,
          body.equalWeight ?? body.mode === "equal_channel",
        );
        break;
      case "set_corpus_weighting":
        result = await setHistoryWeighting(body.mode);
        break;
      case "save_brand":
        result = await saveHistoryBrand(nestedObject(body, "brand"));
        break;
      case "save_rule":
        result = await saveHistoryRule(nestedObject(body, "rule"));
        break;
      case "toggle_rule":
        result = await toggleHistoryRule(body);
        break;
      case "interpret_feedback":
        result = await interpretHistoryFeedback(body);
        break;
      case "confirm_feedback":
        result = await confirmHistoryFeedback({
          ...body,
          proposalId: body.proposalId ?? body.interpretationId,
        });
        break;
      case "schedule":
      case "save_calendar_item": {
        const item = nestedObject(body, "item");
        result = await saveHistoryCalendarItem({
          ...item,
          scheduledAt: item.scheduledAt ?? item.publishAt ?? body.scheduledAt ?? body.publishAt,
        });
        break;
      }
      case "save_proteus_binding":
        result = await saveProteusBinding(nestedObject(body, "binding"));
        break;
      case "import_snapshot":
        if (typeof body.csv === "string" || typeof body.csvText === "string") {
          result = await importHistorySnapshot(
            String(body.csv ?? body.csvText),
            body.sourceLabel ?? body.source,
          );
        } else if (Array.isArray(body.channels)) {
          result = await importHistoryCatalog(body);
        } else {
          throw new HistoryApiError(
            "import_snapshot requires csv/csvText or a channels array.",
          );
        }
        break;
      default:
        throw new HistoryApiError(`Unsupported action: ${action}.`, 400, "unsupported_action");
    }
    return jsonResponse({
      ok: true,
      action,
      result,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

function nestedObject(body: Record<string, unknown>, key: string) {
  const nested = body[key];
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return { ...body, ...(nested as Record<string, unknown>) };
  }
  return body;
}
