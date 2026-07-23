import {
  HistoryApiError,
  confirmHistoryFeedback,
  getHistoryEnvelope,
  importHistorySnapshot,
  interpretHistoryFeedback,
  saveHistoryBrand,
  saveHistoryCalendarItem,
  saveHistoryRule,
  saveProteusBinding,
  setHistoryFilter,
  setHistoryWeighting,
  toggleHistoryRule,
} from "./history-store";
import {
  importHistoryCatalog,
  importProjectCatalog,
  refreshHistoryPublicPages,
} from "./history-refresh";
import {
  confirmMedievalFeedback,
  ensureMedievalInitialized,
  getMedievalEnvelope,
  getMedievalRefreshStatus,
  interpretMedievalFeedback,
  saveMedievalBrand,
  saveMedievalCalendarItem,
  saveMedievalProteusBinding,
  saveMedievalRule,
  setMedievalFilter,
  setMedievalWeighting,
  toggleMedievalRule,
} from "./medieval-store";
import { MEDIEVAL_PROJECT_ID } from "./medieval-seed";
import { analyzeProjectCompetitors } from "./competitor-ai-service";

export const PROJECT_IDS = ["history", MEDIEVAL_PROJECT_ID] as const;
export type ProjectId = (typeof PROJECT_IDS)[number];

export function requireProjectId(value: unknown): ProjectId {
  if (value === "history" || value === MEDIEVAL_PROJECT_ID) return value;
  throw new HistoryApiError("Project not found.", 404, "project_not_found");
}

export async function initializeProjects() {
  await ensureMedievalInitialized();
}

export async function getProject(projectIdInput: unknown) {
  const projectId = requireProjectId(projectIdInput);
  return projectId === "history" ? getHistoryEnvelope() : getMedievalEnvelope();
}

export async function runProjectAction(
  projectIdInput: unknown,
  body: Record<string, unknown>,
) {
  const projectId = requireProjectId(projectIdInput);
  const action = body.action;
  if (typeof action !== "string") throw new HistoryApiError("action is required.");

  if (action === "analyze_competitors_ai") {
    const requestedModel =
      body.model === "deepseek-v4-flash" || body.model === "deepseek-v4-pro"
        ? body.model
        : undefined;
    if (body.model !== undefined && requestedModel === undefined) {
      throw new HistoryApiError(
        "Unsupported DeepSeek model.",
        400,
        "unsupported_ai_model",
      );
    }
    return {
      action,
      projectId,
      result: await analyzeProjectCompetitors(projectId, {
        model: requestedModel,
      }),
    };
  }

  if (projectId === "history") {
    let result: unknown;
    switch (action) {
      case "refresh": {
        const refresh = await refreshHistoryPublicPages(body);
        const failedClosed =
          refresh.skipped !== true && refresh.comparableMetricsExtracted !== true;
        if (failedClosed) {
          throw new HistoryApiError(
            "Public refresh did not produce a complete comparable snapshot; the last successful snapshot remains active.",
            502,
            "refresh_incomplete",
            { activeSnapshotPreserved: true, result: refresh },
          );
        }
        result = refresh;
        break;
      }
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
        throw new HistoryApiError(
          `Unsupported action for ${projectId}: ${action}.`,
          400,
          "unsupported_action",
        );
    }
    return { action, projectId, result };
  }

  let result: unknown;
  switch (action) {
    case "refresh":
      result = await getMedievalRefreshStatus();
      break;
    case "set_filter":
      result = await setMedievalFilter(
        body.minimumViews ?? body.minViews,
        body.equalWeight ?? body.mode === "equal_channel",
      );
      break;
    case "set_corpus_weighting":
      result = await setMedievalWeighting(body.mode);
      break;
    case "save_brand":
      result = await saveMedievalBrand(nestedObject(body, "brand"));
      break;
    case "save_rule":
      result = await saveMedievalRule(nestedObject(body, "rule"));
      break;
    case "toggle_rule":
      result = await toggleMedievalRule(body);
      break;
    case "interpret_feedback":
      result = await interpretMedievalFeedback(body);
      break;
    case "confirm_feedback":
      result = await confirmMedievalFeedback({
        ...body,
        proposalId: body.proposalId ?? body.interpretationId,
      });
      break;
    case "schedule":
    case "save_calendar_item": {
      const item = nestedObject(body, "item");
      result = await saveMedievalCalendarItem({
        ...item,
        scheduledAt: item.scheduledAt ?? item.publishAt ?? body.scheduledAt ?? body.publishAt,
      });
      break;
    }
    case "save_proteus_binding":
      result = await saveMedievalProteusBinding(nestedObject(body, "binding"));
      break;
    case "import_snapshot":
      if (Array.isArray(body.channels)) {
        await ensureMedievalInitialized();
        result = await importProjectCatalog(body, MEDIEVAL_PROJECT_ID);
      } else {
        throw new HistoryApiError(
          "Для Средневековья разрешён только проверенный JSON-каталог каналов. CSV статей не заменяет тематический корпус без редакторской проверки.",
          409,
          "medieval_article_import_requires_review",
        );
      }
      break;
    default:
      throw new HistoryApiError(
        `Unsupported action for ${projectId}: ${action}.`,
        400,
        "unsupported_action",
      );
  }
  return { action, projectId, result };
}

function nestedObject(body: Record<string, unknown>, key: string) {
  const nested = body[key];
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return { ...body, ...(nested as Record<string, unknown>) };
  }
  return body;
}
