import { errorResponse } from "../../../../../lib/history-http";
import {
  HistoryApiError,
  getArtifactForExport,
  getArticlesForExport,
  getBrandForExport,
  getCatalogForExport,
} from "../../../../../lib/history-store";
import { serializeArticlesCsv } from "../../../../../lib/history-seed";

export const dynamic = "force-dynamic";

const BINARY_EXPORT_PATHS: Record<string, string> = {
  dictionary_pdf: "/downloads/history/history-success-dictionary.pdf",
};

const AVATAR_EXPORT_PATHS: Record<string, string> = {
  "avatar-selected": "/downloads/history/avatar-1-selected.jpg",
  "avatar-2": "/downloads/history/avatar-2.jpg",
  "avatar-3": "/downloads/history/avatar-3.jpg",
  "avatar-4": "/downloads/history/avatar-4.jpg",
};

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const requested = url.searchParams.get("kind") ?? url.searchParams.get("type") ?? "";
    const kind = normalizeExportKind(requested);

    if (kind in BINARY_EXPORT_PATHS) {
      const manifest = await getArtifactForExport("manifest");
      if (!manifest.isSeed) {
        throw new HistoryApiError(
          `${kind} is only available for the original Dzen Guru seed snapshot.`,
          409,
          "binary_export_stale",
        );
      }
      const target = new URL(BINARY_EXPORT_PATHS[kind], request.url);
      return Response.redirect(target, 307);
    }
    if (kind === "brand_avatar") {
      const brand = await getBrandForExport();
      const selected = String(brand.selected_avatar_key);
      const path = AVATAR_EXPORT_PATHS[selected];
      if (!path) {
        throw new HistoryApiError(
          "The selected avatar is not available as a local export.",
          409,
          "avatar_export_unavailable",
        );
      }
      return Response.redirect(new URL(path, request.url), 307);
    }
    if (kind === "brand") {
      const brand = await getBrandForExport();
      return attachment(
        JSON.stringify(
          {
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
        "history-channel-brand.json",
      );
    }
    if (kind === "catalog") {
      const channels = await getCatalogForExport();
      return attachment(
        JSON.stringify(
          {
            projectId: "history",
            count: channels.length,
            exportedAt: new Date().toISOString(),
            channels,
          },
          null,
          2,
        ),
        "application/json; charset=utf-8",
        "history-channel-catalog.json",
      );
    }
    if (kind === "raw" || kind === "filtered") {
      const articles = await getArticlesForExport(kind === "filtered");
      return attachment(
        serializeArticlesCsv(articles),
        "text/csv; charset=utf-8",
        kind === "raw" ? "history-competitor-articles.csv" : "history-competitor-articles-filtered.csv",
      );
    }
    if (kind === "titles" || kind === "title_views") {
      const articles = await getArticlesForExport(false);
      const text = articles
        .map((article) =>
          kind === "titles" ? article.title : `${article.title} = ${article.views}`,
        )
        .join("\r\n");
      return attachment(
        `\uFEFF${text}\r\n`,
        "text/plain; charset=utf-8",
        kind === "titles" ? "history-headlines.txt" : "history-headlines-views.txt",
      );
    }
    if (kind === "dictionary_md" || kind === "dictionary_txt" || kind === "content_plan") {
      const artifact = await getArtifactForExport(kind);
      return attachment(
        artifact.content_text ?? "",
        artifact.mime_type,
        artifact.file_name,
      );
    }
    throw new HistoryApiError("Unsupported export kind.", 400, "unsupported_export");
  } catch (error) {
    return errorResponse(error);
  }
}

function normalizeExportKind(value: string) {
  const aliases: Record<string, string> = {
    competitors: "raw",
    dictionary: "dictionary_md",
    plan: "content_plan",
  };
  return aliases[value] ?? value;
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
