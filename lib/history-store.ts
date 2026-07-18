import schemaMigration from "../drizzle/0000_redundant_star_brand.sql?raw";
import { getD1 } from "../db";
import {
  HISTORY_PROJECT_ID,
  HISTORY_SEED_SNAPSHOT_ID,
  WEEK_MS,
  buildDerivedPlan,
  buildDictionarySummary,
  channelId,
  dictionarySummaryMarkdown,
  getSeedMaterial,
  materializeArticles,
  parseCompetitorCsv,
  serializeContentPlan,
  sha256Hex,
  summarizeChannels,
  summarizeTopics,
  type ChannelSeed,
  type ClassifiedArticle,
  type PlanItem,
  type TopicSummary,
} from "./history-seed";

const API_SCHEMA_VERSION = "2026-07-16.1";
const DEFAULT_PROJECT_RULES = [
  {
    id: "history:rule:no-clickbait",
    title: "Не использовать пустой кликбейт",
    detail: "Обещание заголовка должно быть выполнено в первых трёх абзацах.",
    scope: "project",
  },
  {
    id: "history:rule:fact-vs-version",
    title: "Отделять факт от версии",
    detail: "Спорные трактовки явно маркируются и сопровождаются источниками.",
    scope: "project",
  },
  {
    id: "history:rule:chronology",
    title: "Проверять хронологию",
    detail: "Возраст, даты и возможность личного свидетельства проверяются до генерации статьи.",
    scope: "project",
  },
  {
    id: "history:rule:source",
    title: "Указывать источники",
    detail: "Для спорных цифр и исторических утверждений нужен проверяемый источник.",
    scope: "project",
  },
];

let initializationPromise: Promise<void> | null = null;

export class HistoryApiError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = "invalid_request",
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HistoryApiError";
  }
}

export async function ensureHistoryInitialized() {
  if (!initializationPromise) {
    initializationPromise = initialize().catch((error) => {
      initializationPromise = null;
      throw error;
    });
  }
  await initializationPromise;
}

async function initialize() {
  const database = getD1();
  const idempotentMigration = schemaMigration
    .split("--> statement-breakpoint")
    .map((statement) =>
      statement
        .trim()
        .replace(/^CREATE TABLE `/u, "CREATE TABLE IF NOT EXISTS `")
        .replace(/^CREATE UNIQUE INDEX `/u, "CREATE UNIQUE INDEX IF NOT EXISTS `")
        .replace(/^CREATE INDEX `/u, "CREATE INDEX IF NOT EXISTS `")
        .replace(/\s+/gu, " "),
    )
    .filter(Boolean)
    .join("\n");
  // D1Database.exec treats each newline as a complete statement. Drizzle emits
  // multi-line DDL, so each migration statement must be flattened first.
  await database.exec(idempotentMigration);
  const brandColumns = await database
    .prepare("PRAGMA table_info(channel_brands)")
    .all<{ name: string }>();
  if (!brandColumns.results.some((column) => column.name === "avatar_prompt")) {
    await database.exec("ALTER TABLE channel_brands ADD COLUMN avatar_prompt text DEFAULT '' NOT NULL;");
  }
  const calendarColumns = await database
    .prepare("PRAGMA table_info(calendar_items)")
    .all<{ name: string }>();
  if (!calendarColumns.results.some((column) => column.name === "risk_flags_json")) {
    await database.exec("ALTER TABLE calendar_items ADD COLUMN risk_flags_json text DEFAULT '[]' NOT NULL;");
  }
  await database
    .prepare(
      `UPDATE calendar_items
       SET risk_flags_json = CASE
         WHEN risk_flags_json = '[]' THEN '["audience_mismatch"]'
         ELSE json_insert(risk_flags_json, '$[#]', 'audience_mismatch')
       END
       WHERE advice LIKE '%женщины 50+%'
         AND risk_flags_json NOT LIKE '%audience_mismatch%'`,
    )
    .run();

  const existing = await database
    .prepare("SELECT id FROM projects WHERE id = ? LIMIT 1")
    .bind(HISTORY_PROJECT_ID)
    .first<{ id: string }>();
  if (existing) return;

  const seed = await getSeedMaterial();
  const createdAt = seed.project.project.createdAt;
  const nextRefreshAt = new Date(new Date(createdAt).valueOf() + WEEK_MS).toISOString();
  const statements: D1PreparedStatement[] = [
    database
      .prepare(
        `INSERT OR IGNORE INTO projects (
          id, slug, name, niche, platform, status, filter_min_views,
          analysis_weighting, source_label, proteus_profile_id,
          expected_account, channel_url, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
      )
      .bind(
        seed.project.project.id,
        seed.project.project.slug,
        seed.project.project.name,
        seed.project.project.niche,
        seed.project.project.platform,
        seed.project.project.status,
        seed.project.filter.minimumViews,
        "raw",
        seed.project.source.label,
        createdAt,
        createdAt,
      ),
  ];

  statements.push(...channelInsertStatements(database, seed.catalogChannels, createdAt));
  statements.push(
    ...snapshotInsertStatements(database, {
      id: HISTORY_SEED_SNAPSHOT_ID,
      version: 1,
      sourceLabel: seed.project.source.label,
      fetchedAt: seed.project.source.capturedAt,
      nextRefreshAt,
      articles: seed.articles,
      topics: seed.topics,
      channelSummaries: seed.channelSummaries,
      plan: seed.plan,
      dictionarySummary: seed.dictionarySummary,
      dictionaryMarkdown: seed.dictionaryMarkdown,
      dictionaryText: seed.dictionaryText,
      channelSeeds: seed.catalogChannels,
      metadata: {
        provider: seed.project.source.provider,
        sourceCatalogUpdatedAt: seed.project.source.catalogUpdatedAt,
        corpusWindowDays: seed.project.source.corpusWindowDays,
        publishedAtAvailable: seed.project.source.publishedAtAvailable,
        viewsCapturedAtAvailable: seed.project.source.viewsCapturedAtAvailable,
        catalogChannels: seed.project.niche.catalogChannelCount,
        analyzedChannels: seed.channelSummaries.length,
        checksums: seed.checksums,
      },
      createdAt,
    }),
  );

  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO channel_brands (
          id, project_id, name, description, selected_avatar_key, avatar_prompt,
          avatar_options_json, source_label, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        "history:brand",
        HISTORY_PROJECT_ID,
        seed.project.brand.name,
        seed.project.brand.description,
        seed.project.brand.selectedAvatarKey,
        "Научно-популярная история, выразительный исторический образ, без текста, хорошо читается в круглом аватаре",
        JSON.stringify([
          { key: "avatar-selected", label: "Портрет", url: "/downloads/history/avatar-1-selected.jpg", selected: true },
          { key: "avatar-2", label: "Акварельный образ", url: "/downloads/history/avatar-2.jpg", selected: false },
          { key: "avatar-3", label: "Сова-учёный", url: "/downloads/history/avatar-3.jpg", selected: false },
          { key: "avatar-4", label: "Исторические артефакты", url: "/downloads/history/avatar-4.jpg", selected: false, recommended: true },
        ]),
        seed.project.source.label,
        createdAt,
        createdAt,
      ),
  );

  for (const rule of DEFAULT_PROJECT_RULES) {
    statements.push(
      database
        .prepare(
          `INSERT OR IGNORE INTO project_rules (
            id, project_id, title, detail, scope, enabled, source, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        )
        .bind(
          rule.id,
          HISTORY_PROJECT_ID,
          rule.title,
          rule.detail,
          rule.scope,
          "seed",
          createdAt,
          createdAt,
        ),
    );
  }

  try {
    await database.batch(statements);
  } catch (error) {
    const wonRace = await database
      .prepare("SELECT id FROM projects WHERE id = ? LIMIT 1")
      .bind(HISTORY_PROJECT_ID)
      .first<{ id: string }>();
    if (!wonRace) throw error;
  }
}

function channelInsertStatements(database: D1Database, channels: ChannelSeed[], createdAt: string) {
  if (channels.length === 0) return [];
  const payload = channels.map((channel) => ({
    id: channel.id,
    projectId: HISTORY_PROJECT_ID,
    slug: channel.slug,
    name: channel.name,
    url: channel.url,
    catalogRank: channel.catalogRank,
    subscriberCount: channel.subscriberCount,
    views30d: channel.views30d,
    sourceLabel: channel.sourceLabel,
    sourceUpdatedAt: channel.sourceUpdatedAt,
    createdAt,
    updatedAt: createdAt,
  }));
  return [
    database
      .prepare(
        `INSERT OR IGNORE INTO channels (
          id, project_id, slug, name, url, catalog_rank, subscriber_count,
          views_30d, source_label, source_updated_at, created_at, updated_at
        )
        SELECT
          json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.slug'), json_extract(value, '$.name'),
          json_extract(value, '$.url'), json_extract(value, '$.catalogRank'),
          json_extract(value, '$.subscriberCount'), json_extract(value, '$.views30d'),
          json_extract(value, '$.sourceLabel'), json_extract(value, '$.sourceUpdatedAt'),
          json_extract(value, '$.createdAt'), json_extract(value, '$.updatedAt')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(payload)),
  ];
}

type SnapshotInput = {
  id: string;
  version: number;
  sourceLabel: string;
  fetchedAt: string;
  nextRefreshAt: string;
  articles: ClassifiedArticle[];
  topics: TopicSummary[];
  channelSummaries: ReturnType<typeof summarizeChannels>;
  plan: PlanItem[];
  dictionarySummary: ReturnType<typeof buildDictionarySummary>;
  dictionaryMarkdown: string;
  dictionaryText: string;
  channelSeeds: ChannelSeed[];
  metadata: Record<string, unknown>;
  createdAt: string;
};

function snapshotInsertStatements(database: D1Database, input: SnapshotInput) {
  const threshold = Number(input.metadata.minimumViews ?? 1000);
  const qualifiedCount = input.articles.filter((article) => article.views >= threshold).length;
  const statements: D1PreparedStatement[] = [
    database
      .prepare(
        `INSERT INTO competitor_snapshots (
          id, project_id, version, source_label, fetched_at, next_refresh_at,
          status, is_successful, article_count, qualified_count,
          analyzed_channel_count, base_snapshot_id, last_error, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'success', 1, ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .bind(
        input.id,
        HISTORY_PROJECT_ID,
        input.version,
        input.sourceLabel,
        input.fetchedAt,
        input.nextRefreshAt,
        input.articles.length,
        qualifiedCount,
        input.channelSummaries.length,
        JSON.stringify({ ...input.metadata, minimumViews: threshold }),
        input.createdAt,
      ),
  ];

  const channelById = new Map(input.channelSeeds.map((channel) => [channel.id, channel]));
  const snapshotChannelPayload = input.channelSummaries.map((summary) => {
    const channel = channelById.get(summary.channelId);
    return {
      id: `${input.id}:channel:${summary.slug}`,
      snapshotId: input.id,
      channelId: summary.channelId,
      articleCount: summary.articleCount,
      averageViews: summary.averageViews,
      medianViews: summary.medianViews,
      qualifiedCount: summary.qualifiedCount,
      maxViews: summary.maxViews,
      subscriberCount: channel?.subscriberCount ?? null,
      views30d: channel?.views30d ?? null,
      fetchedAt: input.fetchedAt,
      status: "success",
    };
  });
  statements.push(
    database
      .prepare(
        `INSERT INTO snapshot_channels (
          id, snapshot_id, channel_id, article_count, average_views, median_views,
          qualified_count, max_views, subscriber_count, views_30d, fetched_at, status, error
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.snapshotId'),
          json_extract(value, '$.channelId'), json_extract(value, '$.articleCount'),
          json_extract(value, '$.averageViews'), json_extract(value, '$.medianViews'),
          json_extract(value, '$.qualifiedCount'), json_extract(value, '$.maxViews'),
          json_extract(value, '$.subscriberCount'), json_extract(value, '$.views30d'),
          json_extract(value, '$.fetchedAt'), json_extract(value, '$.status'), NULL
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(snapshotChannelPayload)),
  );

  statements.push(...topicInsertStatements(database, input));
  statements.push(...articleInsertStatements(database, input));
  statements.push(...articleTopicInsertStatements(database, input));
  statements.push(...calendarInsertStatements(database, input));

  const summaryJson = JSON.stringify(input.dictionarySummary);
  const manifest = JSON.stringify(
    {
      schemaVersion: API_SCHEMA_VERSION,
      snapshotId: input.id,
      sourceLabel: input.sourceLabel,
      fetchedAt: input.fetchedAt,
      articleCount: input.articles.length,
      qualifiedCount,
      analyzedChannelCount: input.channelSummaries.length,
      metadata: input.metadata,
    },
    null,
    2,
  );
  const artifacts = [
    {
      kind: "dictionary_summary",
      fileName: "history-dictionary-summary.json",
      mimeType: "application/json; charset=utf-8",
      content: summaryJson,
    },
    {
      kind: "dictionary_md",
      fileName: "history-success-dictionary.md",
      mimeType: "text/markdown; charset=utf-8",
      content: input.dictionaryMarkdown,
    },
    {
      kind: "dictionary_txt",
      fileName: "history-success-dictionary.txt",
      mimeType: "text/plain; charset=utf-8",
      content: input.dictionaryText,
    },
    {
      kind: "content_plan",
      fileName: "history-content-plan-14.txt",
      mimeType: "text/plain; charset=utf-8",
      content: serializeContentPlan(input.plan),
    },
    {
      kind: "manifest",
      fileName: "history-snapshot-manifest.json",
      mimeType: "application/json; charset=utf-8",
      content: manifest,
    },
  ];
  for (const artifact of artifacts) {
    statements.push(
      database
        .prepare(
          `INSERT INTO project_artifacts (
            id, project_id, snapshot_id, kind, file_name, mime_type, content_text,
            checksum, source_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .bind(
          `${input.id}:artifact:${artifact.kind}`,
          HISTORY_PROJECT_ID,
          input.id,
          artifact.kind,
          artifact.fileName,
          artifact.mimeType,
          artifact.content,
          input.sourceLabel,
          input.createdAt,
        ),
    );
  }
  return statements;
}

function topicInsertStatements(database: D1Database, input: SnapshotInput) {
  const payload = input.topics.map((topic) => ({
    id: `${input.id}:topic:${topic.key}`,
    projectId: HISTORY_PROJECT_ID,
    snapshotId: input.id,
    key: topic.key,
    label: topic.label,
    articleCount: topic.articleCount,
    qualifiedCount: topic.qualifiedCount,
    totalViews: topic.totalViews,
    averageViews: topic.averageViews,
    maxViews: topic.maxViews,
    sortOrder: topic.sortOrder,
    keywordsJson: JSON.stringify(topic.keywords),
  }));
  return [
    database
      .prepare(
        `INSERT INTO topic_clusters (
          id, project_id, snapshot_id, key, label, article_count, qualified_count,
          total_views, average_views, max_views, sort_order, keywords_json
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.snapshotId'), json_extract(value, '$.key'),
          json_extract(value, '$.label'), json_extract(value, '$.articleCount'),
          json_extract(value, '$.qualifiedCount'), json_extract(value, '$.totalViews'),
          json_extract(value, '$.averageViews'), json_extract(value, '$.maxViews'),
          json_extract(value, '$.sortOrder'), json_extract(value, '$.keywordsJson')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(payload)),
  ];
}

function articleInsertStatements(database: D1Database, input: SnapshotInput) {
  const payload = input.articles.map((article) => ({
    id: article.id,
    projectId: HISTORY_PROJECT_ID,
    snapshotId: input.id,
    channelId: article.channelId,
    externalId: article.externalId,
    title: article.title,
    url: article.url,
    views: article.views,
    publishedAt: article.publishedAt,
    sourceLabel: input.sourceLabel,
    createdAt: input.createdAt,
  }));
  return [
    database
      .prepare(
        `INSERT INTO articles (
          id, project_id, snapshot_id, channel_id, external_id, title, url, views,
          published_at, source_label, created_at
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.snapshotId'), json_extract(value, '$.channelId'),
          json_extract(value, '$.externalId'), json_extract(value, '$.title'),
          json_extract(value, '$.url'), json_extract(value, '$.views'),
          json_extract(value, '$.publishedAt'), json_extract(value, '$.sourceLabel'),
          json_extract(value, '$.createdAt')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(payload)),
  ];
}

function articleTopicInsertStatements(database: D1Database, input: SnapshotInput) {
  const payload = input.articles.map((article) => ({
    id: `${article.id}:topic:${article.topicKey}`,
    snapshotId: input.id,
    articleId: article.id,
    clusterId: `${input.id}:topic:${article.topicKey}`,
    confidencePermille: article.confidencePermille,
    method: "deterministic-keyword-v1",
    matchedTermsJson: JSON.stringify(article.matchedTerms),
  }));
  return [
    database
      .prepare(
        `INSERT INTO article_topics (
          id, snapshot_id, article_id, cluster_id, confidence_permille, method, matched_terms_json
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.snapshotId'),
          json_extract(value, '$.articleId'), json_extract(value, '$.clusterId'),
          json_extract(value, '$.confidencePermille'), json_extract(value, '$.method'),
          json_extract(value, '$.matchedTermsJson')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(payload)),
  ];
}

function calendarInsertStatements(database: D1Database, input: SnapshotInput) {
  const payload = input.plan.map((item) => ({
    id: `${input.id}:plan:${item.order}`,
    projectId: HISTORY_PROJECT_ID,
    snapshotId: input.id,
    title: item.title,
    formula: item.formula,
    advice: item.advice,
    status: "idea",
    scheduledAt: null,
    sourceOrder: item.order,
    factCheckStatus: item.factCheckStatus,
    riskFlagsJson: JSON.stringify(riskFlagsForPlanItem(item)),
    sourceLabel: input.sourceLabel,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
  }));
  return [
    database
      .prepare(
        `INSERT INTO calendar_items (
          id, project_id, snapshot_id, title, formula, advice, status, scheduled_at,
          source_order, fact_check_status, risk_flags_json, source_label, created_at, updated_at
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.snapshotId'), json_extract(value, '$.title'),
          json_extract(value, '$.formula'), json_extract(value, '$.advice'),
          json_extract(value, '$.status'), json_extract(value, '$.scheduledAt'),
          json_extract(value, '$.sourceOrder'), json_extract(value, '$.factCheckStatus'),
          json_extract(value, '$.riskFlagsJson'), json_extract(value, '$.sourceLabel'),
          json_extract(value, '$.createdAt'), json_extract(value, '$.updatedAt')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(payload)),
  ];
}

function riskFlagsForPlanItem(item: PlanItem) {
  const flags: string[] = [];
  if (item.factCheckStatus === "blocked_chronology") {
    flags.push("chronology", "impossible_witness_age");
  }
  if (item.factCheckStatus === "required_disputed_claim") {
    flags.push("disputed_claim");
  }
  if (/женщин(?:а|ы)?\s*50\+/iu.test(item.advice)) {
    flags.push("audience_mismatch");
  }
  return flags;
}

export async function importHistorySnapshot(csv: string, sourceLabelInput: unknown) {
  await ensureHistoryInitialized();
  const sourceLabel = requiredText(sourceLabelInput, "sourceLabel", 160);
  const sourceArticles = parseCompetitorCsv(csv);
  const database = getD1();
  const project = await getProjectRow(database);
  const latestVersion = await database
    .prepare("SELECT COALESCE(MAX(version), 0) AS version FROM competitor_snapshots WHERE project_id = ?")
    .bind(HISTORY_PROJECT_ID)
    .first<{ version: number }>();
  const version = Number(latestVersion?.version ?? 0) + 1;
  const now = new Date().toISOString();
  const snapshotId = `history-import-${version}-${crypto.randomUUID()}`;
  const articles = materializeArticles(sourceArticles, snapshotId);
  const topics = summarizeTopics(articles, project.filter_min_views);
  const channelSummaries = summarizeChannels(articles, project.filter_min_views);
  const dictionarySummary = buildDictionarySummary(articles, project.filter_min_views);
  const dictionaryMarkdown = dictionarySummaryMarkdown(sourceLabel, dictionarySummary);
  const plan = buildDerivedPlan(topics);
  const distinctSlugs = [...new Set(articles.map((article) => article.channelSlug))];
  const importedChannels: ChannelSeed[] = distinctSlugs.map((slug) => ({
    id: channelId(HISTORY_PROJECT_ID, slug),
    slug,
    name: slug,
    url: `https://dzen.ru/${slug}`,
    catalogRank: null,
    subscriberCount: null,
    views30d: null,
    sourceLabel,
    sourceUpdatedAt: null,
  }));

  const statements = channelInsertStatements(database, importedChannels, now);
  statements.push(
    ...snapshotInsertStatements(database, {
      id: snapshotId,
      version,
      sourceLabel,
      fetchedAt: now,
      nextRefreshAt: new Date(Date.now() + WEEK_MS).toISOString(),
      articles,
      topics,
      channelSummaries,
      plan,
      dictionarySummary,
      dictionaryMarkdown,
      dictionaryText: dictionaryMarkdown,
      channelSeeds: importedChannels,
      metadata: {
        importMethod: "browser-assisted-csv",
        minimumViews: project.filter_min_views,
        sourceCsvSha256: await sha256Hex(csv),
        publishedAtAvailable: sourceArticles.some((article) => article.publishedAt !== null),
        viewsCapturedAtAvailable: false,
      },
      createdAt: now,
    }),
  );
  statements.push(
    database
      .prepare("UPDATE projects SET source_label = ?, updated_at = ? WHERE id = ?")
      .bind(sourceLabel, now, HISTORY_PROJECT_ID),
  );
  await database.batch(statements);
  return {
    snapshotId,
    version,
    articleCount: articles.length,
    qualifiedCount: articles.filter((article) => article.views >= project.filter_min_views).length,
    analyzedChannelCount: distinctSlugs.length,
    sourceLabel,
    fetchedAt: now,
    nextRefreshAt: new Date(Date.now() + WEEK_MS).toISOString(),
  };
}

type ProjectRow = {
  id: string;
  slug: string;
  name: string;
  niche: string;
  platform: string;
  status: string;
  filter_min_views: number;
  analysis_weighting: string;
  source_label: string;
  proteus_profile_id: string | null;
  expected_account: string | null;
  channel_url: string | null;
  created_at: string;
  updated_at: string;
};

async function getProjectRow(database = getD1(), projectId = HISTORY_PROJECT_ID) {
  const row = await database
    .prepare("SELECT * FROM projects WHERE id = ? LIMIT 1")
    .bind(projectId)
    .first<ProjectRow>();
  if (!row) throw new HistoryApiError("History project is unavailable.", 500, "project_missing");
  return row;
}

type SnapshotRow = {
  id: string;
  version: number;
  source_label: string;
  fetched_at: string;
  next_refresh_at: string;
  status: string;
  is_successful: number;
  article_count: number;
  qualified_count: number;
  analyzed_channel_count: number;
  base_snapshot_id: string | null;
  last_error: string | null;
  metadata_json: string;
};

export async function getLatestSuccessfulSnapshot(
  database = getD1(),
  projectId = HISTORY_PROJECT_ID,
) {
  const row = await database
    .prepare(
      "SELECT * FROM competitor_snapshots WHERE project_id = ? AND is_successful = 1 AND article_count > 0 ORDER BY version DESC LIMIT 1",
    )
    .bind(projectId)
    .first<SnapshotRow>();
  if (!row) throw new HistoryApiError("No successful history snapshot exists.", 500, "snapshot_missing");
  return row;
}

export async function getHistoryEnvelope() {
  return getProjectEnvelope(HISTORY_PROJECT_ID);
}

export async function getProjectEnvelope(projectId: string) {
  await ensureHistoryInitialized();
  const database = getD1();
  const project = await getProjectRow(database, projectId);
  const successful = await getLatestSuccessfulSnapshot(database, projectId);
  const latestAttempt = await database
    .prepare("SELECT * FROM competitor_snapshots WHERE project_id = ? ORDER BY version DESC LIMIT 1")
    .bind(projectId)
    .first<SnapshotRow>();
  const latestAccepted = await database
    .prepare(
      "SELECT * FROM competitor_snapshots WHERE project_id = ? AND is_successful = 1 ORDER BY version DESC LIMIT 1",
    )
    .bind(projectId)
    .first<SnapshotRow>();

  const [catalogResult, analyzedResult, articleResult, topicResult, planResult, artifactResult, ruleResult, proposalResult, brand, costResult] =
    await Promise.all([
      database
        .prepare(
          `SELECT id, slug, name, url, catalog_rank, subscriber_count, views_30d,
                  source_label, source_updated_at
           FROM channels WHERE project_id = ? AND catalog_rank IS NOT NULL
           ORDER BY catalog_rank ASC`,
        )
        .bind(projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT c.id, c.slug, c.name, c.url, sc.article_count, sc.average_views,
                  sc.median_views, sc.qualified_count, sc.max_views,
                  COALESCE(sc.subscriber_count, c.subscriber_count) AS subscriber_count,
                  COALESCE(sc.views_30d, c.views_30d) AS views_30d
           FROM snapshot_channels sc JOIN channels c ON c.id = sc.channel_id
           WHERE sc.snapshot_id = ? AND c.project_id = ?
           ORDER BY sc.average_views DESC`,
        )
        .bind(successful.id, projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT a.id, a.channel_id, c.slug AS channel_slug, a.external_id, a.title,
                  a.url, a.views, a.published_at, tc.key AS topic_key,
                  tc.label AS topic_label, at.confidence_permille,
                  at.method, at.matched_terms_json
           FROM articles a
           JOIN channels c ON c.id = a.channel_id AND c.project_id = a.project_id
           JOIN article_topics at ON at.article_id = a.id AND at.snapshot_id = a.snapshot_id
           JOIN topic_clusters tc ON tc.id = at.cluster_id
             AND tc.snapshot_id = a.snapshot_id AND tc.project_id = a.project_id
           WHERE a.snapshot_id = ? AND a.project_id = ?
           ORDER BY a.views DESC, a.id ASC`,
        )
        .bind(successful.id, projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT key, label, article_count, qualified_count, total_views,
                  average_views, max_views, sort_order, keywords_json
            FROM topic_clusters WHERE snapshot_id = ? AND project_id = ?
            ORDER BY sort_order ASC`,
        )
        .bind(successful.id, projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT id, title, formula, advice, status, scheduled_at, source_order,
                  fact_check_status, risk_flags_json, source_label, created_at, updated_at
           FROM calendar_items WHERE project_id = ? AND (snapshot_id = ? OR snapshot_id IS NULL)
           ORDER BY CASE WHEN source_order IS NULL THEN 1 ELSE 0 END, source_order ASC, created_at ASC`,
        )
        .bind(projectId, successful.id)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT kind, file_name, mime_type, content_text, checksum, source_label, created_at
            FROM project_artifacts WHERE snapshot_id = ? AND project_id = ?`,
        )
        .bind(successful.id, projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT id, title, detail, scope, enabled, source, created_at, updated_at
           FROM project_rules WHERE project_id = ? ORDER BY updated_at DESC, id ASC`,
        )
        .bind(projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT id, text, interpreted_title, interpreted_detail, scope,
                  affected_areas_json, status, created_at, confirmed_at
           FROM feedback_proposals WHERE project_id = ? ORDER BY created_at DESC LIMIT 100`,
        )
        .bind(projectId)
        .all<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT name, description, selected_avatar_key, avatar_prompt, avatar_options_json,
                  source_label, created_at, updated_at
           FROM channel_brands WHERE project_id = ? LIMIT 1`,
        )
        .bind(projectId)
        .first<Record<string, unknown>>(),
      database
        .prepare(
          `SELECT id, action, role, provider, model, input_tokens, output_tokens,
                  cost_microunits, currency, metadata_json, created_at
           FROM cost_events WHERE project_id = ? ORDER BY created_at DESC LIMIT 500`,
        )
        .bind(projectId)
        .all<Record<string, unknown>>(),
    ]);

  const articles = articleResult.results.map((row) => ({
    id: String(row.id),
    channelId: String(row.channel_id),
    channelSlug: String(row.channel_slug),
    externalId: String(row.external_id),
    title: String(row.title),
    url: String(row.url),
    views: Number(row.views),
    publishedAt: nullableString(row.published_at),
    included: Number(row.views) >= project.filter_min_views,
    topic: {
      key: String(row.topic_key),
      label: String(row.topic_label),
      confidence: Number(row.confidence_permille) / 1000,
      method: String(row.method),
      matchedTerms: parseJson(row.matched_terms_json, []),
    },
  }));
  const topicGroups = computeTopicEnvelope(
    topicResult.results,
    articles,
    project.filter_min_views,
    analyzedResult.results,
    project.analysis_weighting,
  );
  const artifacts = new Map(artifactResult.results.map((artifact) => [String(artifact.kind), artifact]));
  const dictionarySummary = parseJson(artifacts.get("dictionary_summary")?.content_text, {});
  const costs = costResult.results.map((event) => ({
    id: String(event.id),
    action: String(event.action),
    role: String(event.role),
    provider: nullableString(event.provider),
    model: nullableString(event.model),
    inputTokens: Number(event.input_tokens),
    outputTokens: Number(event.output_tokens),
    costMicrounits: Number(event.cost_microunits),
    currency: String(event.currency),
    metadata: parseJson(event.metadata_json, {}),
    createdAt: String(event.created_at),
  }));
  const costTotals = costs.reduce(
    (total, event) => ({
      inputTokens: total.inputTokens + event.inputTokens,
      outputTokens: total.outputTokens + event.outputTokens,
      costMicrounits: total.costMicrounits + event.costMicrounits,
    }),
    { inputTokens: 0, outputTokens: 0, costMicrounits: 0 },
  );
  const sourceMetadata = parseJson<Record<string, unknown>>(successful.metadata_json, {});
  const dueAt = latestAttempt?.next_refresh_at ?? successful.next_refresh_at;
  const lastError = latestAttempt?.last_error ?? null;
  const sourceChannelCounts = analyzedResult.results.map((row) => ({
    slug: String(row.slug),
    count: Number(row.article_count),
    share: articles.length === 0 ? 0 : Number(row.article_count) / articles.length,
  }));
  const dominant = [...sourceChannelCounts].sort((left, right) => right.share - left.share)[0] ?? null;
  const isSeedSnapshot = successful.id === HISTORY_SEED_SNAPSHOT_ID || successful.id.startsWith(`${projectId}-seed-`);

  return {
    schemaVersion: API_SCHEMA_VERSION,
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      niche: project.niche,
      platform: project.platform,
      status: project.status,
      filter: { minimumViews: project.filter_min_views },
      analysisWeighting: project.analysis_weighting,
      sourceLabel: project.source_label,
      proteus: {
        profileId: project.proteus_profile_id,
        expectedAccount: project.expected_account,
        channelUrl: project.channel_url,
      },
      createdAt: project.created_at,
      updatedAt: project.updated_at,
    },
    niche: {
      id: project.id,
      label: project.niche,
      catalogChannels: catalogResult.results.length,
      potentialScore: Number(sourceMetadata.potentialScore ?? (projectId === HISTORY_PROJECT_ID ? 54 : 0)),
      estimatedIncomeRub: Number(sourceMetadata.estimatedIncomeRub ?? (projectId === HISTORY_PROJECT_ID ? 161000 : 0)),
      monthlyGrowthRate: Number(sourceMetadata.monthlyGrowthRate ?? (projectId === HISTORY_PROJECT_ID ? 0.027 : 0)),
      caveat: String(sourceMetadata.nicheCaveat ?? "Dzen Guru estimate; not a revenue guarantee."),
      decision: nullableString(sourceMetadata.nicheDecision),
      catalogSourceUpdatedAt: sourceMetadata.sourceCatalogUpdatedAt ?? null,
      latestCatalogSourceUpdatedAt:
        catalogResult.results.length > 0
          ? catalogResult.results
              .map((channel) => nullableString(channel.source_updated_at))
              .filter((value): value is string => value !== null)
              .sort()
              .at(-1) ?? null
          : null,
    },
    corpus: {
      snapshotId: successful.id,
      version: successful.version,
      sourceLabel: successful.source_label,
      fetchedAt: successful.fetched_at,
      nextRefreshAt: successful.next_refresh_at,
      status: successful.status,
      catalogChannels: catalogResult.results.length,
      analyzedChannels: analyzedResult.results.length,
      totalArticles: articles.length,
      retainedArticles: articles.filter((article) => article.included).length,
      removedArticles: articles.filter((article) => !article.included).length,
      minimumViews: project.filter_min_views,
      channels: catalogResult.results.map(mapCatalogChannel),
      analyzedChannelStats: analyzedResult.results.map(mapAnalyzedChannel),
      articles,
      imbalance: {
        sourceShares: sourceChannelCounts,
        dominantChannel: dominant,
        warning:
          dominant && dominant.share > 0.75
            ? `${dominant.slug} contributes ${(dominant.share * 100).toFixed(1)}% of the corpus.`
            : null,
        equalWeightAvailable: true,
        activeWeighting: project.analysis_weighting,
      },
      provenance: sourceMetadata,
    },
    topicGroups,
    dictionary: {
      summary: dictionarySummary,
      rawMarkdown: nullableString(artifacts.get("dictionary_md")?.content_text) ?? "",
      rawText: nullableString(artifacts.get("dictionary_txt")?.content_text) ?? "",
      sourceLabel: artifacts.get("dictionary_md")?.source_label ?? successful.source_label,
      caveat: "The dictionary measures headline popularity, not factual accuracy.",
    },
    contentPlan: planResult.results.map((item) => ({
      id: String(item.id),
      order: item.source_order === null ? null : Number(item.source_order),
      title: String(item.title),
      formula: nullableString(item.formula),
      advice: nullableString(item.advice),
      status: String(item.status),
      scheduledAt: nullableString(item.scheduled_at),
      factCheckStatus: String(item.fact_check_status),
      flags: parseJson(item.risk_flags_json, []),
      sourceLabel: String(item.source_label),
      createdAt: String(item.created_at),
      updatedAt: String(item.updated_at),
    })),
    brand: brand
      ? {
          name: String(brand.name),
          description: String(brand.description),
          selectedAvatarKey: String(brand.selected_avatar_key),
          avatarPrompt: String(brand.avatar_prompt ?? ""),
          avatarOptions: parseJson(brand.avatar_options_json, []),
          sourceLabel: String(brand.source_label),
          createdAt: String(brand.created_at),
          updatedAt: String(brand.updated_at),
        }
      : null,
    memory: {
      rules: ruleResult.results.map((rule) => ({
        id: String(rule.id),
        title: String(rule.title),
        detail: String(rule.detail),
        scope: String(rule.scope),
        enabled: Boolean(rule.enabled),
        source: String(rule.source),
        createdAt: String(rule.created_at),
        updatedAt: String(rule.updated_at),
      })),
      feedback: proposalResult.results.map((proposal) => ({
        id: String(proposal.id),
        text: String(proposal.text),
        interpretedTitle: String(proposal.interpreted_title),
        interpretedDetail: String(proposal.interpreted_detail),
        scope: String(proposal.scope),
        affectedAreas: parseJson(proposal.affected_areas_json, []),
        status: String(proposal.status),
        createdAt: String(proposal.created_at),
        confirmedAt: nullableString(proposal.confirmed_at),
      })),
    },
    costs: {
      totals: costTotals,
      currency: costs[0]?.currency ?? "RUB",
      events: costs,
      source: "provider usage only; no estimated events are persisted",
    },
    refresh: {
      status: latestAttempt?.status ?? successful.status,
      due: Date.now() >= new Date(dueAt).valueOf(),
      dueAt,
      nextRefreshAt: dueAt,
      lastAttemptAt: latestAttempt?.fetched_at ?? null,
      lastSuccessAt: latestAccepted?.fetched_at ?? successful.fetched_at,
      lastCorpusSuccessAt: successful.fetched_at,
      lastError,
      activeSnapshotId: successful.id,
      latestAttemptId: latestAttempt?.id ?? successful.id,
      policy: String(
        sourceMetadata.refreshPolicy ??
          "weekly-per-channel, rotating batches of up to 20 public checks",
      ),
      failClosed: true,
    },
    exports: exportDescriptors(
      projectId,
      isSeedSnapshot,
      brand ? String(brand.selected_avatar_key) : null,
    ),
  };
}

function computeTopicEnvelope(
  storedTopics: Record<string, unknown>[],
  articles: Array<{
    id: string;
    channelId: string;
    channelSlug: string;
    title: string;
    url: string;
    views: number;
    included: boolean;
    topic: { key: string };
  }>,
  threshold: number,
  analyzedChannels: Record<string, unknown>[],
  weighting: string,
) {
  const channelInfo = new Map(
    analyzedChannels.map((channel) => [String(channel.slug), channel]),
  );
  const channelSlugs = [...new Set(articles.map((article) => article.channelSlug))];
  const qualifiedByChannel = new Map(
    channelSlugs.map((slug) => [
      slug,
      articles.filter((article) => article.channelSlug === slug && article.views >= threshold).length,
    ]),
  );
  const groups = storedTopics.map((topic) => {
    const key = String(topic.key);
    const matching = articles.filter((article) => article.topic.key === key);
    const qualified = matching.filter((article) => article.views >= threshold);
    const totalViews = matching.reduce((total, article) => total + article.views, 0);
    const channelAggregates = channelSlugs
      .map((slug) => {
        const channelArticles = matching.filter((article) => article.channelSlug === slug);
        const qualifiedChannelArticles = channelArticles.filter(
          (article) => article.views >= threshold,
        );
        const channelViews = channelArticles.reduce((total, article) => total + article.views, 0);
        const info = channelInfo.get(slug);
        return {
          id: info ? String(info.id) : channelArticles[0]?.channelId ?? null,
          slug,
          name: info ? String(info.name) : slug,
          url: info ? String(info.url) : `https://dzen.ru/${slug}`,
          articleCount: channelArticles.length,
          qualifiedCount: qualifiedChannelArticles.length,
          averageViews:
            channelArticles.length === 0 ? 0 : Math.round(channelViews / channelArticles.length),
          maxViews: channelArticles.reduce(
            (maximum, article) => Math.max(maximum, article.views),
            0,
          ),
        };
      })
      .filter((channel) => channel.articleCount > 0)
      .sort((left, right) => {
        if (right.qualifiedCount !== left.qualifiedCount) {
          return right.qualifiedCount - left.qualifiedCount;
        }
        return right.averageViews - left.averageViews;
      });
    const equalWeightShare =
      channelSlugs.length === 0
        ? 0
        : channelSlugs.reduce((sum, slug) => {
            const denominator = qualifiedByChannel.get(slug) ?? 0;
            if (denominator === 0) return sum;
            const numerator = qualified.filter((article) => article.channelSlug === slug).length;
            return sum + numerator / denominator;
          }, 0) / channelSlugs.length;
    return {
      key,
      label: String(topic.label),
      articleCount: matching.length,
      qualifiedCount: qualified.length,
      totalViews,
      averageViews: matching.length === 0 ? 0 : Math.round(totalViews / matching.length),
      maxViews: matching.reduce((maximum, article) => Math.max(maximum, article.views), 0),
      rawQualifiedShare:
        articles.filter((article) => article.views >= threshold).length === 0
          ? 0
          : qualified.length / articles.filter((article) => article.views >= threshold).length,
      equalWeightShare,
      keywords: parseJson(topic.keywords_json, []),
      channels: channelAggregates,
      topArticles: qualified.slice(0, 5).map((article) => ({
        id: article.id,
        title: article.title,
        url: article.url,
        views: article.views,
        channelSlug: article.channelSlug,
      })),
    };
  });
  groups.sort((left, right) => {
    if (left.key === "other" && right.key !== "other") return 1;
    if (right.key === "other" && left.key !== "other") return -1;
    const leftScore = weighting === "equal_channel" ? left.equalWeightShare : left.rawQualifiedShare;
    const rightScore = weighting === "equal_channel" ? right.equalWeightShare : right.rawQualifiedShare;
    if (rightScore !== leftScore) return rightScore - leftScore;
    return right.averageViews - left.averageViews;
  });
  return groups.map((group, index) => ({
    ...group,
    rank: index + 1,
    rankingMode: weighting,
    rankingScore:
      weighting === "equal_channel" ? group.equalWeightShare : group.rawQualifiedShare,
  }));
}

function mapCatalogChannel(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    url: String(row.url),
    rank: Number(row.catalog_rank),
    subscribers: nullableNumber(row.subscriber_count),
    views30d: nullableNumber(row.views_30d),
    sourceLabel: String(row.source_label),
    sourceUpdatedAt: nullableString(row.source_updated_at),
  };
}

function mapAnalyzedChannel(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    url: String(row.url),
    articleCount: Number(row.article_count),
    averageViews: Number(row.average_views),
    medianViews: Number(row.median_views),
    retainedCount: Number(row.qualified_count),
    maxViews: Number(row.max_views),
    subscribers: nullableNumber(row.subscriber_count),
    views30d: nullableNumber(row.views_30d),
  };
}

function exportDescriptors(
  projectId: string,
  isSeed: boolean,
  selectedAvatarKey: string | null,
) {
  const hasHistoryBinaryAssets = projectId === HISTORY_PROJECT_ID && isSeed;
  const knownAvatar = ["avatar-selected", "avatar-2", "avatar-3", "avatar-4"].includes(
    selectedAvatarKey ?? "",
  );
  return [
    ["raw", true, `${projectId}-articles-all.csv`],
    ["catalog", true, `${projectId}-channel-catalog.json`],
    ["competitors", true, `${projectId}-articles-all.csv`],
    ["filtered", true, `${projectId}-articles-filtered.csv`],
    ["titles", true, `${projectId}-headlines.txt`],
    ["title_views", true, `${projectId}-headlines-views.txt`],
    ["dictionary_md", true, `${projectId}-success-dictionary.md`],
    ["dictionary_txt", true, `${projectId}-success-dictionary.txt`],
    ["dictionary_pdf", hasHistoryBinaryAssets, `${projectId}-success-dictionary.pdf`],
    ["content_plan", true, `${projectId}-content-plan-14.txt`],
    ["brand_avatar", hasHistoryBinaryAssets && knownAvatar, "selected-avatar.jpg"],
  ].map(([kind, available, fileName]) => ({ kind, available, fileName }));
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function nullableString(value: unknown) {
  return value === null || value === undefined ? null : String(value);
}

function nullableNumber(value: unknown) {
  return value === null || value === undefined ? null : Number(value);
}

export function requiredText(value: unknown, field: string, maximum: number) {
  if (typeof value !== "string") throw new HistoryApiError(`${field} must be a string.`);
  const normalized = value.normalize("NFKC").trim();
  if (!normalized) throw new HistoryApiError(`${field} is required.`);
  if (normalized.length > maximum) throw new HistoryApiError(`${field} exceeds ${maximum} characters.`);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(normalized)) {
    throw new HistoryApiError(`${field} contains control characters.`);
  }
  return normalized;
}

export async function setHistoryFilter(minimumViewsInput: unknown, equalWeightInput?: unknown) {
  await ensureHistoryInitialized();
  const minimumViews = Number(minimumViewsInput);
  if (!Number.isSafeInteger(minimumViews) || minimumViews < 0 || minimumViews > 10_000_000) {
    throw new HistoryApiError("minimumViews must be an integer between 0 and 10,000,000.");
  }
  const analysisWeighting = equalWeightInput === true ? "equal_channel" : "raw";
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      "UPDATE projects SET filter_min_views = ?, analysis_weighting = ?, updated_at = ? WHERE id = ?",
    )
    .bind(minimumViews, analysisWeighting, now, HISTORY_PROJECT_ID)
    .run();
  return { minimumViews, analysisWeighting, updatedAt: now };
}

export async function setHistoryWeighting(modeInput: unknown) {
  await ensureHistoryInitialized();
  const mode =
    modeInput === "equal" || modeInput === "equal_channel" || modeInput === "equalWeight"
      ? "equal_channel"
      : modeInput === "observed" || modeInput === "raw"
        ? "raw"
        : null;
  if (!mode) {
    throw new HistoryApiError("mode must be observed/raw or equal/equal_channel.");
  }
  const now = new Date().toISOString();
  await getD1()
    .prepare("UPDATE projects SET analysis_weighting = ?, updated_at = ? WHERE id = ?")
    .bind(mode, now, HISTORY_PROJECT_ID)
    .run();
  return { mode, updatedAt: now };
}

export async function saveHistoryBrand(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const name = requiredText(input.name, "name", 33);
  const description = requiredText(input.description, "description", 300);
  const selectedAvatarKey = requiredText(
    input.selectedAvatarKey ?? "avatar-selected",
    "selectedAvatarKey",
    100,
  );
  if (!["avatar-selected", "avatar-2", "avatar-3", "avatar-4"].includes(selectedAvatarKey)) {
    throw new HistoryApiError("selectedAvatarKey must reference one of the four stored avatars.");
  }
  const avatarPrompt = optionalText(input.avatarPrompt, "avatarPrompt", 2_000);
  const now = new Date().toISOString();
  const database = getD1();
  const current = await database
    .prepare("SELECT avatar_prompt, avatar_options_json, created_at FROM channel_brands WHERE project_id = ? LIMIT 1")
    .bind(HISTORY_PROJECT_ID)
    .first<{ avatar_prompt: string; avatar_options_json: string; created_at: string }>();
  await database
    .prepare(
      `INSERT INTO channel_brands (
        id, project_id, name, description, selected_avatar_key, avatar_prompt, avatar_options_json,
        source_label, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'user', ?, ?)
      ON CONFLICT(project_id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        selected_avatar_key = excluded.selected_avatar_key,
        avatar_prompt = excluded.avatar_prompt,
        source_label = excluded.source_label,
        updated_at = excluded.updated_at`,
    )
    .bind(
      "history:brand",
      HISTORY_PROJECT_ID,
      name,
      description,
      selectedAvatarKey,
      avatarPrompt ?? current?.avatar_prompt ?? "",
      current?.avatar_options_json ?? "[]",
      current?.created_at ?? now,
      now,
    )
    .run();
  await database
    .prepare("UPDATE projects SET name = ?, updated_at = ? WHERE id = ?")
    .bind(name, now, HISTORY_PROJECT_ID)
    .run();
  return {
    name,
    description,
    selectedAvatarKey,
    avatarPrompt: avatarPrompt ?? current?.avatar_prompt ?? "",
    updatedAt: now,
  };
}

export async function saveHistoryRule(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const title = requiredText(input.title, "title", 200);
  const detail = requiredText(input.detail ?? "Добавлено пользователем.", "detail", 2_000);
  const scope = validateScope(input.scope ?? "project");
  const id = `history:rule:${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      `INSERT INTO project_rules (
        id, project_id, title, detail, scope, enabled, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 'user', ?, ?)`,
    )
    .bind(id, HISTORY_PROJECT_ID, title, detail, scope, now, now)
    .run();
  return { id, title, detail, scope, enabled: true, createdAt: now, updatedAt: now };
}

export async function toggleHistoryRule(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const id = requiredText(input.id ?? input.ruleId, "ruleId", 200);
  const database = getD1();
  const existing = await database
    .prepare("SELECT enabled FROM project_rules WHERE id = ? AND project_id = ? LIMIT 1")
    .bind(id, HISTORY_PROJECT_ID)
    .first<{ enabled: number }>();
  if (!existing) throw new HistoryApiError("Rule not found.", 404, "rule_not_found");
  const enabled = typeof input.enabled === "boolean" ? input.enabled : !Boolean(existing.enabled);
  const now = new Date().toISOString();
  await database
    .prepare("UPDATE project_rules SET enabled = ?, updated_at = ? WHERE id = ? AND project_id = ?")
    .bind(enabled ? 1 : 0, now, id, HISTORY_PROJECT_ID)
    .run();
  return { id, enabled, updatedAt: now };
}

export async function interpretHistoryFeedback(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const text = requiredText(input.text ?? input.feedback, "text", 2_000);
  const scope = validateScope(input.scope ?? "project");
  const normalized = text.toLocaleLowerCase("ru-RU");
  const affectedAreas = [
    ...(matchAny(normalized, ["заголов", "кликбейт"]) ? ["headlines", "quality"] : []),
    ...(matchAny(normalized, ["статья", "текст", "абзац", "стиль"]) ? ["writing", "editing"] : []),
    ...(matchAny(normalized, ["картин", "аватар", "изображ"]) ? ["images", "brand"] : []),
    ...(matchAny(normalized, ["источник", "факт", "проверь"]) ? ["fact_check"] : []),
  ];
  if (affectedAreas.length === 0) affectedAreas.push("project");
  const interpretedTitle = text.length <= 120 ? text : `${text.slice(0, 117)}…`;
  const interpretedDetail = `Применять подтверждённое пожелание пользователя: «${text}».`;
  const id = `history:feedback:${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      `INSERT INTO feedback_proposals (
        id, project_id, text, interpreted_title, interpreted_detail, scope,
        affected_areas_json, status, created_at, confirmed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL)`,
    )
    .bind(
      id,
      HISTORY_PROJECT_ID,
      text,
      interpretedTitle,
      interpretedDetail,
      scope,
      JSON.stringify([...new Set(affectedAreas)]),
      now,
    )
    .run();
  return {
    id,
    text,
    interpretedTitle,
    interpretedDetail,
    scope,
    affectedAreas: [...new Set(affectedAreas)],
    status: "pending",
    createdAt: now,
  };
}

export async function confirmHistoryFeedback(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const proposalId = requiredText(input.id ?? input.proposalId, "proposalId", 200);
  const database = getD1();
  const proposal = await database
    .prepare(
      `SELECT interpreted_title, interpreted_detail, scope, status
       FROM feedback_proposals WHERE id = ? AND project_id = ? LIMIT 1`,
    )
    .bind(proposalId, HISTORY_PROJECT_ID)
    .first<{
      interpreted_title: string;
      interpreted_detail: string;
      scope: string;
      status: string;
    }>();
  if (!proposal) throw new HistoryApiError("Feedback proposal not found.", 404, "feedback_not_found");
  if (proposal.status !== "pending") {
    throw new HistoryApiError("Feedback proposal has already been resolved.", 409, "feedback_resolved");
  }
  const now = new Date().toISOString();
  const ruleId = `history:rule:${crypto.randomUUID()}`;
  await database.batch([
    database
      .prepare(
        `INSERT INTO project_rules (
          id, project_id, title, detail, scope, enabled, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, 'confirmed_feedback', ?, ?)`,
      )
      .bind(
        ruleId,
        HISTORY_PROJECT_ID,
        proposal.interpreted_title,
        proposal.interpreted_detail,
        proposal.scope,
        now,
        now,
      ),
    database
      .prepare(
        "UPDATE feedback_proposals SET status = 'confirmed', confirmed_at = ? WHERE id = ? AND status = 'pending'",
      )
      .bind(now, proposalId),
  ]);
  return { proposalId, ruleId, status: "confirmed", confirmedAt: now };
}

export async function saveHistoryCalendarItem(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const title = requiredText(input.title, "title", 300);
  const status = validateCalendarStatus(input.status ?? "scheduled");
  const scheduledAt = optionalIsoDate(input.scheduledAt ?? input.date);
  if (status === "scheduled" && !scheduledAt) {
    throw new HistoryApiError("scheduledAt is required for a scheduled item.");
  }
  const formula = optionalText(input.formula, "formula", 100);
  const advice = optionalText(input.advice, "advice", 2_000);
  const flags = validateRiskFlags(input.flags);
  const factCheckStatus = calendarFactCheckStatus(input.factCheckStatus, flags);
  const now = new Date().toISOString();
  const requestedId = optionalText(input.id, "id", 300);
  const database = getD1();
  if (requestedId) {
    const existing = await database
      .prepare("SELECT id, created_at FROM calendar_items WHERE id = ? AND project_id = ? LIMIT 1")
      .bind(requestedId, HISTORY_PROJECT_ID)
      .first<{ id: string; created_at: string }>();
    if (!existing) {
      throw new HistoryApiError("Calendar item not found.", 404, "calendar_item_not_found");
    }
    await database
      .prepare(
        `UPDATE calendar_items SET title = ?, formula = ?, advice = ?, status = ?,
         scheduled_at = ?, fact_check_status = ?, risk_flags_json = ?,
         source_label = 'user', updated_at = ?
         WHERE id = ? AND project_id = ?`,
      )
      .bind(
        title,
        formula,
        advice,
        status,
        scheduledAt,
        factCheckStatus,
        JSON.stringify(flags),
        now,
        requestedId,
        HISTORY_PROJECT_ID,
      )
      .run();
    return {
      id: requestedId,
      title,
      formula,
      advice,
      status,
      scheduledAt,
      factCheckStatus,
      flags,
      createdAt: existing.created_at,
      updatedAt: now,
    };
  }
  const id = `history:calendar:${crypto.randomUUID()}`;
  await database
    .prepare(
      `INSERT INTO calendar_items (
        id, project_id, snapshot_id, title, formula, advice, status, scheduled_at,
        source_order, fact_check_status, risk_flags_json, source_label, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, NULL, ?, ?, 'user', ?, ?)`,
    )
    .bind(
      id,
      HISTORY_PROJECT_ID,
      title,
      formula,
      advice,
      status,
      scheduledAt,
      factCheckStatus,
      JSON.stringify(flags),
      now,
      now,
    )
    .run();
  return {
    id,
    title,
    formula,
    advice,
    status,
    scheduledAt,
    factCheckStatus,
    flags,
    createdAt: now,
    updatedAt: now,
  };
}

function validateRiskFlags(value: unknown) {
  if (value === null || value === undefined) return [] as string[];
  if (!Array.isArray(value) || value.length > 20) {
    throw new HistoryApiError("flags must be an array with at most 20 values.");
  }
  return [...new Set(value.map((flag, index) => requiredText(flag, `flags[${index}]`, 80)))];
}

function calendarFactCheckStatus(value: unknown, flags: string[]) {
  if (flags.some((flag) => flag === "chronology" || flag === "impossible_witness_age")) {
    return "blocked_chronology";
  }
  if (flags.includes("disputed_claim")) return "required_disputed_claim";
  if (value === null || value === undefined || value === "") return "required";
  if (
    value !== "required" &&
    value !== "passed" &&
    value !== "blocked_chronology" &&
    value !== "required_disputed_claim"
  ) {
    throw new HistoryApiError("Unsupported factCheckStatus.");
  }
  return value;
}

export async function saveProteusBinding(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const profileId = optionalText(input.profileId, "profileId", 200);
  const expectedAccount = optionalText(input.expectedAccount, "expectedAccount", 320);
  const channelUrl = optionalDzenChannelUrl(input.channelUrl);
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      `UPDATE projects SET proteus_profile_id = ?, expected_account = ?,
       channel_url = ?, updated_at = ? WHERE id = ?`,
    )
    .bind(profileId, expectedAccount, channelUrl, now, HISTORY_PROJECT_ID)
    .run();
  return { profileId, expectedAccount, channelUrl, updatedAt: now };
}

function validateScope(value: unknown) {
  if (value !== "current" && value !== "project" && value !== "global") {
    throw new HistoryApiError("scope must be current, project, or global.");
  }
  return value;
}

function validateCalendarStatus(value: unknown) {
  if (value !== "idea" && value !== "draft" && value !== "ready" && value !== "scheduled" && value !== "published" && value !== "error") {
    throw new HistoryApiError("Unsupported calendar status.");
  }
  return value;
}

function optionalText(value: unknown, field: string, maximum: number) {
  if (value === null || value === undefined || value === "") return null;
  return requiredText(value, field, maximum);
}

function optionalIsoDate(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new HistoryApiError("scheduledAt must be an ISO date string.");
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) throw new HistoryApiError("scheduledAt is invalid.");
  return date.toISOString();
}

function optionalDzenChannelUrl(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const text = requiredText(value, "channelUrl", 2_000);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new HistoryApiError("channelUrl is invalid.");
  }
  if (url.protocol !== "https:" || !/(^|\.)dzen\.ru$/iu.test(url.hostname)) {
    throw new HistoryApiError("channelUrl must be an https://dzen.ru URL.");
  }
  return url.toString();
}

function matchAny(value: string, fragments: string[]) {
  return fragments.some((fragment) => value.includes(fragment));
}

export async function getArticlesForExport(
  filtered: boolean,
  projectId = HISTORY_PROJECT_ID,
) {
  await ensureHistoryInitialized();
  const database = getD1();
  const project = await getProjectRow(database, projectId);
  const snapshot = await getLatestSuccessfulSnapshot(database, projectId);
  const condition = filtered ? "AND a.views >= ?" : "";
  const statement = database.prepare(
    `SELECT c.slug AS channel_slug, a.title, a.url, a.views, a.published_at
     FROM articles a JOIN channels c ON c.id = a.channel_id AND c.project_id = a.project_id
     WHERE a.snapshot_id = ? AND a.project_id = ? ${condition}
     ORDER BY a.views DESC, a.id ASC`,
  );
  const result = filtered
    ? await statement.bind(snapshot.id, projectId, project.filter_min_views).all<Record<string, unknown>>()
    : await statement.bind(snapshot.id, projectId).all<Record<string, unknown>>();
  return result.results.map((row) => ({
    channelSlug: String(row.channel_slug),
    title: String(row.title),
    url: String(row.url),
    views: Number(row.views),
    publishedAt: nullableString(row.published_at),
  }));
}

export async function getArtifactForExport(
  kind: string,
  projectId = HISTORY_PROJECT_ID,
) {
  await ensureHistoryInitialized();
  const database = getD1();
  const snapshot = await getLatestSuccessfulSnapshot(database, projectId);
  const artifact = await database
    .prepare(
      `SELECT file_name, mime_type, content_text FROM project_artifacts
       WHERE snapshot_id = ? AND project_id = ? AND kind = ? LIMIT 1`,
    )
    .bind(snapshot.id, projectId, kind)
    .first<{ file_name: string; mime_type: string; content_text: string | null }>();
  if (!artifact) throw new HistoryApiError("Export artifact not found.", 404, "artifact_not_found");
  return {
    ...artifact,
    snapshotId: snapshot.id,
    isSeed:
      snapshot.id === HISTORY_SEED_SNAPSHOT_ID ||
      snapshot.id.startsWith(`${projectId}-seed-`),
  };
}

export async function getBrandForExport(projectId = HISTORY_PROJECT_ID) {
  await ensureHistoryInitialized();
  const brand = await getD1()
    .prepare("SELECT * FROM channel_brands WHERE project_id = ? LIMIT 1")
    .bind(projectId)
    .first<Record<string, unknown>>();
  if (!brand) throw new HistoryApiError("Brand package not found.", 404, "brand_not_found");
  return brand;
}

export async function getCatalogForExport(projectId = HISTORY_PROJECT_ID) {
  await ensureHistoryInitialized();
  const result = await getD1()
    .prepare(
      `SELECT catalog_rank, name, url, subscriber_count, views_30d,
              source_label, source_updated_at
       FROM channels
       WHERE project_id = ? AND catalog_rank IS NOT NULL
       ORDER BY catalog_rank ASC`,
    )
    .bind(projectId)
    .all<Record<string, unknown>>();
  return result.results.map((channel) => ({
    rank: Number(channel.catalog_rank),
    name: String(channel.name),
    url: String(channel.url),
    subscribers: nullableNumber(channel.subscriber_count),
    views30d: nullableNumber(channel.views_30d),
    sourceLabel: String(channel.source_label),
    sourceUpdatedAt: nullableString(channel.source_updated_at),
  }));
}
