import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    niche: text("niche").notNull(),
    platform: text("platform").notNull().default("dzen"),
    status: text("status").notNull(),
    filterMinViews: integer("filter_min_views").notNull().default(1000),
    analysisWeighting: text("analysis_weighting").notNull().default("raw"),
    sourceLabel: text("source_label").notNull(),
    proteusProfileId: text("proteus_profile_id"),
    expectedAccount: text("expected_account"),
    channelUrl: text("channel_url"),
    channelOrigin: text("channel_origin").notNull().default("generated"),
    dzenChannelId: text("dzen_channel_id"),
    avatarUrl: text("avatar_url"),
    statsProvider: text("stats_provider").notNull().default("public_dzen"),
    syncStatus: text("sync_status").notNull().default("not_configured"),
    syncMessage: text("sync_message"),
    lastSyncStartedAt: text("last_sync_started_at"),
    lastSyncFinishedAt: text("last_sync_finished_at"),
    lastSyncSuccessAt: text("last_sync_success_at"),
    nextSyncAt: text("next_sync_at"),
    lastSyncError: text("last_sync_error"),
    profileBindingUpdatedAt: text("profile_binding_updated_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("projects_slug_uidx").on(table.slug),
    uniqueIndex("projects_channel_url_uidx").on(table.channelUrl),
    uniqueIndex("projects_dzen_channel_id_uidx").on(table.dzenChannelId),
  ],
);

export const competitorSnapshots = sqliteTable(
  "competitor_snapshots",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    sourceLabel: text("source_label").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    nextRefreshAt: text("next_refresh_at").notNull(),
    status: text("status").notNull(),
    isSuccessful: integer("is_successful", { mode: "boolean" }).notNull().default(false),
    articleCount: integer("article_count").notNull().default(0),
    qualifiedCount: integer("qualified_count").notNull().default(0),
    analyzedChannelCount: integer("analyzed_channel_count").notNull().default(0),
    baseSnapshotId: text("base_snapshot_id"),
    lastError: text("last_error"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("competitor_snapshots_project_version_uidx").on(
      table.projectId,
      table.version,
    ),
    index("competitor_snapshots_project_fetched_idx").on(
      table.projectId,
      table.fetchedAt,
    ),
  ],
);

export const channels = sqliteTable(
  "channels",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    catalogRank: integer("catalog_rank"),
    subscriberCount: integer("subscriber_count"),
    views30d: integer("views_30d"),
    sourceLabel: text("source_label").notNull(),
    sourceUpdatedAt: text("source_updated_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("channels_project_slug_uidx").on(table.projectId, table.slug),
    uniqueIndex("channels_project_url_uidx").on(table.projectId, table.url),
    index("channels_catalog_rank_idx").on(table.projectId, table.catalogRank),
  ],
);

export const snapshotChannels = sqliteTable(
  "snapshot_channels",
  {
    id: text("id").primaryKey(),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    articleCount: integer("article_count").notNull(),
    averageViews: integer("average_views").notNull(),
    medianViews: integer("median_views").notNull(),
    qualifiedCount: integer("qualified_count").notNull(),
    maxViews: integer("max_views").notNull(),
    subscriberCount: integer("subscriber_count"),
    views30d: integer("views_30d"),
    fetchedAt: text("fetched_at").notNull(),
    status: text("status").notNull(),
    error: text("error"),
  },
  (table) => [
    uniqueIndex("snapshot_channels_snapshot_channel_uidx").on(
      table.snapshotId,
      table.channelId,
    ),
    index("snapshot_channels_snapshot_idx").on(table.snapshotId),
  ],
);

export const articles = sqliteTable(
  "articles",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    views: integer("views").notNull(),
    publishedAt: text("published_at"),
    sourceLabel: text("source_label").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("articles_snapshot_url_uidx").on(table.snapshotId, table.url),
    index("articles_snapshot_views_idx").on(table.snapshotId, table.views),
    index("articles_snapshot_channel_idx").on(table.snapshotId, table.channelId),
  ],
);

export const topicClusters = sqliteTable(
  "topic_clusters",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    articleCount: integer("article_count").notNull(),
    qualifiedCount: integer("qualified_count").notNull(),
    totalViews: integer("total_views").notNull(),
    averageViews: integer("average_views").notNull(),
    maxViews: integer("max_views").notNull(),
    sortOrder: integer("sort_order").notNull(),
    keywordsJson: text("keywords_json").notNull(),
  },
  (table) => [
    uniqueIndex("topic_clusters_snapshot_key_uidx").on(table.snapshotId, table.key),
    index("topic_clusters_snapshot_order_idx").on(table.snapshotId, table.sortOrder),
  ],
);

export const articleTopics = sqliteTable(
  "article_topics",
  {
    id: text("id").primaryKey(),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    clusterId: text("cluster_id")
      .notNull()
      .references(() => topicClusters.id, { onDelete: "cascade" }),
    confidencePermille: integer("confidence_permille").notNull(),
    method: text("method").notNull(),
    matchedTermsJson: text("matched_terms_json").notNull(),
  },
  (table) => [
    uniqueIndex("article_topics_article_cluster_uidx").on(table.articleId, table.clusterId),
    index("article_topics_snapshot_cluster_idx").on(table.snapshotId, table.clusterId),
  ],
);

export const projectRules = sqliteTable(
  "project_rules",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    detail: text("detail").notNull(),
    scope: text("scope").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    source: text("source").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("project_rules_project_updated_idx").on(table.projectId, table.updatedAt)],
);

export const feedbackProposals = sqliteTable(
  "feedback_proposals",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    interpretedTitle: text("interpreted_title").notNull(),
    interpretedDetail: text("interpreted_detail").notNull(),
    scope: text("scope").notNull(),
    affectedAreasJson: text("affected_areas_json").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    confirmedAt: text("confirmed_at"),
  },
  (table) => [index("feedback_proposals_project_status_idx").on(table.projectId, table.status)],
);

export const channelBrands = sqliteTable(
  "channel_brands",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    selectedAvatarKey: text("selected_avatar_key").notNull(),
    avatarPrompt: text("avatar_prompt").notNull().default(""),
    avatarOptionsJson: text("avatar_options_json").notNull(),
    sourceLabel: text("source_label").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("channel_brands_project_uidx").on(table.projectId)],
);

export const calendarItems = sqliteTable(
  "calendar_items",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    snapshotId: text("snapshot_id").references(() => competitorSnapshots.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    formula: text("formula"),
    advice: text("advice"),
    status: text("status").notNull(),
    scheduledAt: text("scheduled_at"),
    sourceOrder: integer("source_order"),
    factCheckStatus: text("fact_check_status").notNull().default("required"),
    riskFlagsJson: text("risk_flags_json").notNull().default("[]"),
    sourceLabel: text("source_label").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("calendar_items_project_schedule_idx").on(table.projectId, table.scheduledAt)],
);

export const costEvents = sqliteTable(
  "cost_events",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    role: text("role").notNull(),
    provider: text("provider"),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicrounits: integer("cost_microunits").notNull().default(0),
    currency: text("currency").notNull().default("RUB"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("cost_events_project_created_idx").on(table.projectId, table.createdAt)],
);

export const projectArtifacts = sqliteTable(
  "project_artifacts",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    snapshotId: text("snapshot_id").references(() => competitorSnapshots.id, {
      onDelete: "cascade",
    }),
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    contentText: text("content_text"),
    checksum: text("checksum"),
    sourceLabel: text("source_label").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("project_artifacts_snapshot_kind_uidx").on(
      table.snapshotId,
      table.kind,
    ),
    index("project_artifacts_project_kind_idx").on(table.projectId, table.kind),
  ],
);

export const channelRefreshChecks = sqliteTable(
  "channel_refresh_checks",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    checkedAt: text("checked_at").notNull(),
    status: text("status").notNull(),
    httpStatus: integer("http_status"),
    finalUrl: text("final_url"),
    pageTitle: text("page_title"),
    canonicalUrl: text("canonical_url"),
    subscriberCount: integer("subscriber_count"),
    contentHash: text("content_hash"),
    etag: text("etag"),
    lastModified: text("last_modified"),
    error: text("error"),
  },
  (table) => [index("channel_refresh_checks_snapshot_idx").on(table.snapshotId)],
);

export const channelSyncRuns = sqliteTable(
  "channel_sync_runs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    trigger: text("trigger").notNull(),
    status: text("status").notNull(),
    startedAt: text("started_at").notNull(),
    finishedAt: text("finished_at"),
    errorCode: text("error_code"),
    message: text("message"),
    metadataJson: text("metadata_json").notNull().default("{}"),
  },
  (table) => [
    index("channel_sync_runs_project_started_idx").on(table.projectId, table.startedAt),
  ],
);

export const channelStatsSnapshots = sqliteTable(
  "channel_stats_snapshots",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    syncRunId: text("sync_run_id").references(() => channelSyncRuns.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(),
    completeness: text("completeness").notNull(),
    subscriberCount: integer("subscriber_count"),
    views: integer("views"),
    publicationCount: integer("publication_count"),
    engagementRateBasisPoints: integer("engagement_rate_basis_points"),
    capturedAt: text("captured_at").notNull(),
    sourceUpdatedAt: text("source_updated_at"),
    provenanceJson: text("provenance_json").notNull().default("{}"),
    rawJson: text("raw_json").notNull().default("{}"),
    dataStatus: text("data_status").notNull().default("ready"),
    periodJson: text("period_json").notNull().default("{}"),
    metricStatesJson: text("metric_states_json").notNull().default("{}"),
    realtime48hTotal: integer("realtime_48h_total"),
    monetizationStatus: text("monetization_status"),
    incomeMinorUnits: integer("income_minor_units"),
    incomeCurrency: text("income_currency"),
    audienceStatus: text("audience_status"),
  },
  (table) => [
    uniqueIndex("channel_stats_project_provider_captured_uidx").on(
      table.projectId,
      table.provider,
      table.capturedAt,
    ),
    index("channel_stats_project_captured_idx").on(table.projectId, table.capturedAt),
  ],
);

export const channelPrivateImportReceipts = sqliteTable(
  "channel_private_import_receipts",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    operation: text("operation").notNull(),
    idempotencyKeyHash: text("idempotency_key_hash").notNull(),
    payloadSha256: text("payload_sha256").notNull(),
    resourceId: text("resource_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("channel_private_receipts_project_operation_key_uidx").on(
      table.projectId,
      table.operation,
      table.idempotencyKeyHash,
    ),
    index("channel_private_receipts_created_idx").on(table.createdAt),
  ],
);
