import { errorResponse } from "../../../../../lib/history-http";
import {
  HistoryApiError,
  getArtifactForExport,
  getArticlesForExport,
  getBrandForExport,
  getCatalogForExport,
} from "../../../../../lib/history-store";
import { serializeArticlesCsv } from "../../../../../lib/history-seed";
import { ensureMedievalInitialized } from "../../../../../lib/medieval-store";
import { requireProjectId } from "../../../../../lib/project-store";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const { projectId: rawProjectId } = await context.params;
    const projectId = requireProjectId(rawProjectId);
    if (projectId === "medieval") await ensureMedievalInitialized();
    const url = new URL(request.url);
    const requested = url.searchParams.get("kind") ?? url.searchParams.get("type") ?? "";
    const kind = requested === "competitors" ? "raw" : requested === "dictionary" ? "dictionary_md" : requested === "plan" ? "content_plan" : requested;

    if (["dictionary_pdf", "brand_avatar", "bundle"].includes(kind)) {
      throw new HistoryApiError(
        "Этот проект не содержит бинарных материалов или сгенерированных изображений.",
        404,
        "binary_export_unavailable",
      );
    }
    if (kind === "brand") {
      const brand = await getBrandForExport(projectId);
      return attachment(
        JSON.stringify(
          {
            projectId,
            name: brand.name,
            description: brand.description,
            selectedAvatarKey: brand.selected_avatar_key,
            avatarPrompt: brand.avatar_prompt,
            avatarOptions: safeJson(brand.avatar_options_json, []),
            sourceLabel: brand.source_label,
            updatedAt: brand.updated_at,
          },
          null,
          2,
        ),
        "application/json; charset=utf-8",
        `${projectId}-channel-brand.json`,
      );
    }
    if (kind === "catalog") {
      const channels = await getCatalogForExport(projectId);
      return attachment(
        JSON.stringify({ projectId, count: channels.length, exportedAt: new Date().toISOString(), channels }, null, 2),
        "application/json; charset=utf-8",
        `${projectId}-channel-catalog.json`,
      );
    }
    if (kind === "raw" || kind === "filtered") {
      const articles = await getArticlesForExport(kind === "filtered", projectId);
      return attachment(
        serializeArticlesCsv(articles),
        "text/csv; charset=utf-8",
        `${projectId}-competitor-articles${kind === "filtered" ? "-filtered" : ""}.csv`,
      );
    }
    if (kind === "titles" || kind === "title_views") {
      const articles = await getArticlesForExport(false, projectId);
      const text = articles
        .map((article) => (kind === "titles" ? article.title : `${article.title} = ${article.views}`))
        .join("\r\n");
      return attachment(
        `\uFEFF${text}\r\n`,
        "text/plain; charset=utf-8",
        `${projectId}-${kind === "titles" ? "headlines" : "headlines-views"}.txt`,
      );
    }
    if (kind === "dictionary_md" || kind === "dictionary_txt" || kind === "content_plan") {
      const artifact = await getArtifactForExport(kind, projectId);
      return attachment(artifact.content_text ?? "", artifact.mime_type, artifact.file_name);
    }
    throw new HistoryApiError("Unsupported export kind.", 400, "unsupported_export");
  } catch (error) {
    return errorResponse(error);
  }
}

function attachment(body: BodyInit, contentType: string, fileName: string) {
  return new Response(body, {
    headers: {
      "content-type": contentType,
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "cache-control": "private, no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
}

function safeJson(value: unknown, fallback: unknown) {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return fallback;
  }
}
