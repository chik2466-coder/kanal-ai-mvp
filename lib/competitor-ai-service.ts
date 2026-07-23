import { env } from "cloudflare:workers";

import { getD1 } from "../db";
import {
  type DeepSeekModel,
  type StructuredModelProvider,
  analyzeCompetitors,
  createDeepSeekProvider,
  isDeepSeekModel,
  toCostEvent,
} from "./ai/deepseek";
import { HistoryApiError } from "./history-store";

type ProjectSnapshotRow = {
  niche: string;
  filter_min_views: number;
  analysis_weighting: string;
  snapshot_id: string;
};

type ChannelRow = {
  id: string;
  name: string;
  url: string;
  subscriber_count: number | null;
  views_30d: number | null;
};

type ArticleRow = {
  channel_id: string;
  title: string;
  views: number;
  published_at: string | null;
};

export type AnalyzeProjectCompetitorsOptions = {
  model?: DeepSeekModel;
  provider?: StructuredModelProvider;
  timeoutMs?: number;
};

export async function analyzeProjectCompetitors(
  projectId: string,
  options: AnalyzeProjectCompetitorsOptions = {},
) {
  const database = getD1();
  const project = await database
    .prepare(
      `SELECT p.niche, p.filter_min_views, p.analysis_weighting,
              cs.id AS snapshot_id
       FROM projects p
       JOIN competitor_snapshots cs ON cs.id = (
         SELECT active.id
         FROM competitor_snapshots active
         WHERE active.project_id = p.id
           AND active.is_successful = 1
           AND active.article_count > 0
         ORDER BY active.version DESC
         LIMIT 1
       )
       WHERE p.id = ?
       LIMIT 1`,
    )
    .bind(projectId)
    .first<ProjectSnapshotRow>();

  if (!project) {
    throw new HistoryApiError(
      "A successful competitor snapshot is required before AI analysis.",
      409,
      "competitor_snapshot_required",
    );
  }

  const channelResult = await database
    .prepare(
      `SELECT c.id, c.name, c.url,
              COALESCE(sc.subscriber_count, c.subscriber_count) AS subscriber_count,
              COALESCE(sc.views_30d, c.views_30d) AS views_30d
       FROM snapshot_channels sc
       JOIN channels c ON c.id = sc.channel_id
       WHERE sc.snapshot_id = ? AND sc.status = 'success'
       ORDER BY sc.average_views DESC, c.name ASC
       LIMIT 100`,
    )
    .bind(project.snapshot_id)
    .all<ChannelRow>();

  if (!channelResult.results.length) {
    throw new HistoryApiError(
      "The active snapshot has no analyzed competitor channels.",
      409,
      "competitor_channels_required",
    );
  }

  // Keep the prompt compact and balanced: at most 40 strongest qualifying
  // articles per channel, instead of repeatedly sending the whole raw corpus.
  const articleResult = await database
    .prepare(
      `WITH ranked_articles AS (
         SELECT a.channel_id, a.title, a.views, a.published_at,
                ROW_NUMBER() OVER (
                  PARTITION BY a.channel_id
                  ORDER BY a.views DESC, a.title ASC
                ) AS channel_rank
         FROM articles a
         WHERE a.snapshot_id = ? AND a.views >= ?
       )
       SELECT channel_id, title, views, published_at
       FROM ranked_articles
       WHERE channel_rank <= 40
       ORDER BY channel_id ASC, views DESC`,
    )
    .bind(project.snapshot_id, project.filter_min_views)
    .all<ArticleRow>();

  const articlesByChannel = new Map<string, ArticleRow[]>();
  for (const article of articleResult.results) {
    const current = articlesByChannel.get(article.channel_id) ?? [];
    current.push(article);
    articlesByChannel.set(article.channel_id, current);
  }

  const channels = channelResult.results
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      url: channel.url,
      subscriberCount: channel.subscriber_count,
      views30d: channel.views_30d,
      articles: (articlesByChannel.get(channel.id) ?? []).map((article) => ({
        title: article.title,
        views: article.views,
        publishedAt: article.published_at,
      })),
    }))
    .filter((channel) => channel.articles.length > 0);

  if (!channels.length) {
    throw new HistoryApiError(
      "The active snapshot has no articles above the current view threshold.",
      409,
      "qualified_competitor_articles_required",
    );
  }

  const model = options.model ?? "deepseek-v4-pro";
  if (!isDeepSeekModel(model)) {
    throw new HistoryApiError(
      "Unsupported DeepSeek model.",
      400,
      "unsupported_ai_model",
    );
  }

  const provider =
    options.provider ??
    createDeepSeekProvider({
      env: {
        DEEPSEEK_API_KEY: env.DEEPSEEK_API_KEY,
      },
    });
  const result = await analyzeCompetitors(
    provider,
    {
      niche: project.niche,
      snapshotId: project.snapshot_id,
      minimumViews: project.filter_min_views,
      weighting:
        project.analysis_weighting === "equal_channel"
          ? "equal_channel"
          : "raw",
      channels,
    },
    {
      model,
      timeoutMs: options.timeoutMs,
    },
  );

  const now = new Date().toISOString();
  const costEvent = toCostEvent(
    {
      projectId,
      action: "competitor_analysis",
      role: "analysis",
      createdAt: now,
    },
    result,
  );
  const artifactContent = JSON.stringify(
    {
      schemaVersion: 1,
      snapshotId: project.snapshot_id,
      generatedAt: now,
      provider: result.provider,
      model: result.model,
      analysis: result.data,
    },
    null,
    2,
  );
  const checksum = await sha256Hex(artifactContent);

  await database.batch([
    database
      .prepare(
        `INSERT INTO project_artifacts (
          id, project_id, snapshot_id, kind, file_name, mime_type,
          content_text, checksum, source_label, created_at
        ) VALUES (?, ?, ?, 'competitor_ai_analysis_v1', ?, 'application/json; charset=utf-8',
                  ?, ?, 'DeepSeek API', ?)
        ON CONFLICT(snapshot_id, kind) DO UPDATE SET
          file_name = excluded.file_name,
          mime_type = excluded.mime_type,
          content_text = excluded.content_text,
          checksum = excluded.checksum,
          source_label = excluded.source_label,
          created_at = excluded.created_at`,
      )
      .bind(
        `${project.snapshot_id}:competitor-ai-analysis`,
        projectId,
        project.snapshot_id,
        `${projectId}-competitor-ai-analysis.json`,
        artifactContent,
        checksum,
        now,
      ),
    database
      .prepare(
        `INSERT INTO cost_events (
          id, project_id, action, role, provider, model, input_tokens,
          output_tokens, cost_microunits, currency, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        costEvent.id,
        costEvent.projectId,
        costEvent.action,
        costEvent.role,
        costEvent.provider,
        costEvent.model,
        costEvent.inputTokens,
        costEvent.outputTokens,
        costEvent.costMicrounits,
        costEvent.currency,
        costEvent.metadataJson,
        costEvent.createdAt,
      ),
  ]);

  return {
    snapshotId: project.snapshot_id,
    corpus: {
      channelCount: channels.length,
      articleCount: channels.reduce(
        (total, channel) => total + channel.articles.length,
        0,
      ),
      minimumViews: project.filter_min_views,
      weighting:
        project.analysis_weighting === "equal_channel"
          ? "equal_channel"
          : "raw",
    },
    analysis: result.data,
    provider: result.provider,
    model: result.model,
    usage: result.usage,
    cost: result.cost,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
