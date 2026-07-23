import channelSchemaMigration from "../drizzle/0002_lively_nebula.sql?raw";
import { getD1 } from "../db";
import { HistoryApiError, ensureHistoryInitialized } from "./history-store";

const PUBLIC_PROVIDER = "public_dzen";
const PROTEUS_PROVIDER = "proteus_session";
const MAX_HTML_BYTES = 5_000_000;
const MAX_REDIRECTS = 5;
const PUBLIC_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1_000;

export type ChannelStatus =
  | "checking"
  | "connected"
  | "connection_required"
  | "syncing"
  | "error";

export type ChannelSyncStatus =
  | "checking"
  | "syncing"
  | "ready"
  | "connection_required"
  | "error";

export type ChannelSummary = {
  id: string;
  projectId: string;
  name: string;
  url: string;
  niche: string | null;
  status: ChannelStatus;
  sourceLabel: string;
  updatedAt: string;
  route: string;
  avatarUrl: string | null;
};

export type ChannelSyncSummary = {
  status: ChannelSyncStatus;
  provider: string;
  privateConnectionAvailable: boolean;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastSuccessAt: string | null;
  nextSyncAt: string | null;
};

export type ChannelStatsSnapshot = {
  subscribers: number | null;
  views: number | null;
  publications: number | null;
  engagementRate: number | null;
  capturedAt: string;
  completeness: "partial" | "complete";
  provider: string;
};

export type ChannelEnvelope = {
  channel: ChannelSummary;
  sync: ChannelSyncSummary;
  latestSnapshot: ChannelStatsSnapshot | null;
};

type ProjectChannelRow = {
  id: string;
  name: string;
  niche: string;
  status: string;
  source_label: string;
  channel_url: string;
  avatar_url: string | null;
  stats_provider: string;
  sync_status: string;
  sync_message: string | null;
  last_sync_started_at: string | null;
  last_sync_finished_at: string | null;
  last_sync_success_at: string | null;
  next_sync_at: string | null;
  updated_at: string;
  proteus_profile_id: string | null;
};

type SnapshotRow = {
  subscriber_count: number | null;
  views: number | null;
  publication_count: number | null;
  engagement_rate_basis_points: number | null;
  captured_at: string;
  completeness: string;
  provider: string;
};

type AdapterMetrics = {
  subscribers: number | null;
  views: number | null;
  publications: number | null;
  engagementRateBasisPoints: number | null;
};

type AdapterResult = {
  outcome: "partial" | "connection_required" | "error";
  capturedAt: string;
  canonicalUrl: string | null;
  externalId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  metrics: AdapterMetrics;
  message: string;
  errorCode: string | null;
  evidence: Record<string, unknown>;
};

export interface ChannelStatsAdapter {
  readonly id: string;
  collect(input: {
    channelUrl: string;
    proteusProfileId: string | null;
  }): Promise<AdapterResult>;
}

let channelSchemaPromise: Promise<void> | null = null;

/**
 * Local Vinext development starts with an empty D1 database and the original
 * application initializes its base schema at request time. Keep the new
 * migration idempotent as well so API calls work both before and after a Sites
 * deployment has applied the packaged Drizzle migrations.
 */
export async function ensureChannelStatsSchema() {
  if (!channelSchemaPromise) {
    channelSchemaPromise = initializeChannelStatsSchema().catch((error) => {
      channelSchemaPromise = null;
      throw error;
    });
  }
  await channelSchemaPromise;
}

async function initializeChannelStatsSchema() {
  await ensureHistoryInitialized();
  const database = getD1();
  const columns = await database
    .prepare("PRAGMA table_info(projects)")
    .all<{ name: string }>();
  const existing = new Set(columns.results.map((column) => column.name));
  const additions: Array<[string, string]> = [
    ["channel_origin", "ALTER TABLE projects ADD COLUMN channel_origin text DEFAULT 'generated' NOT NULL;"],
    ["dzen_channel_id", "ALTER TABLE projects ADD COLUMN dzen_channel_id text;"],
    ["avatar_url", "ALTER TABLE projects ADD COLUMN avatar_url text;"],
    ["stats_provider", "ALTER TABLE projects ADD COLUMN stats_provider text DEFAULT 'public_dzen' NOT NULL;"],
    ["sync_status", "ALTER TABLE projects ADD COLUMN sync_status text DEFAULT 'not_configured' NOT NULL;"],
    ["sync_message", "ALTER TABLE projects ADD COLUMN sync_message text;"],
    ["last_sync_started_at", "ALTER TABLE projects ADD COLUMN last_sync_started_at text;"],
    ["last_sync_finished_at", "ALTER TABLE projects ADD COLUMN last_sync_finished_at text;"],
    ["last_sync_success_at", "ALTER TABLE projects ADD COLUMN last_sync_success_at text;"],
    ["next_sync_at", "ALTER TABLE projects ADD COLUMN next_sync_at text;"],
    ["last_sync_error", "ALTER TABLE projects ADD COLUMN last_sync_error text;"],
  ];
  const missingColumns = additions
    .filter(([name]) => !existing.has(name))
    .map(([, statement]) => statement);
  if (missingColumns.length > 0) {
    await database.exec(missingColumns.join("\n"));
  }

  const idempotentCreates = channelSchemaMigration
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => /^CREATE (?:TABLE|UNIQUE INDEX|INDEX) /u.test(statement))
    .map((statement) =>
      statement
        .replace(/^CREATE TABLE `/u, "CREATE TABLE IF NOT EXISTS `")
        .replace(/^CREATE UNIQUE INDEX `/u, "CREATE UNIQUE INDEX IF NOT EXISTS `")
        .replace(/^CREATE INDEX `/u, "CREATE INDEX IF NOT EXISTS `")
        .replace(/\s+/gu, " "),
    )
    .join("\n");
  await database.exec(idempotentCreates);
}

export async function importExistingChannel(input: Record<string, unknown>) {
  await ensureChannelStatsSchema();
  const normalizedUrl = normalizeDzenChannelUrl(input.url);
  const requestedName = normalizeOptionalName(input.name);
  const database = getD1();
  const duplicate = await database
    .prepare("SELECT id FROM projects WHERE channel_url = ? LIMIT 1")
    .bind(normalizedUrl)
    .first<{ id: string }>();
  if (duplicate) {
    throw new HistoryApiError(
      "Этот Дзен-канал уже добавлен.",
      409,
      "channel_already_imported",
      { field: "url", channelId: duplicate.id },
    );
  }

  const now = new Date().toISOString();
  const id = `channel-${crypto.randomUUID()}`;
  const slug = `${slugify(deriveFallbackName(normalizedUrl))}-${id.slice(-8)}`;
  const externalId = extractDzenExternalId(normalizedUrl);
  const name = requestedName ?? deriveFallbackName(normalizedUrl);
  const inserted = await database
    .prepare(
      `INSERT OR IGNORE INTO projects (
        id, slug, name, niche, platform, status, filter_min_views,
        analysis_weighting, source_label, proteus_profile_id, expected_account,
        channel_url, channel_origin, dzen_channel_id, avatar_url, stats_provider,
        sync_status, sync_message, last_sync_started_at, last_sync_finished_at,
        last_sync_success_at, next_sync_at, last_sync_error, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, 'dzen', 'checking', 1000, 'raw', ?, NULL, NULL,
        ?, 'imported', ?, NULL, ?, 'checking', ?, NULL, NULL, NULL, NULL, NULL,
        ?, ?
      )`,
    )
    .bind(
      id,
      slug,
      name,
      "Не указана",
      "Пользовательский импорт · Дзен",
      normalizedUrl,
      externalId,
      PUBLIC_PROVIDER,
      "Проверяем открытую страницу канала.",
      now,
      now,
    )
    .run();

  if (!inserted.meta.changes) {
    const raced = await database
      .prepare(
        `SELECT id FROM projects
         WHERE channel_url = ? OR (dzen_channel_id IS NOT NULL AND dzen_channel_id = ?)
         LIMIT 1`,
      )
      .bind(normalizedUrl, externalId)
      .first<{ id: string }>();
    throw new HistoryApiError(
      "Этот Дзен-канал уже добавлен.",
      409,
      "channel_already_imported",
      { field: "url", channelId: raced?.id ?? null },
    );
  }

  await synchronizeChannel(id, "import");
  return getChannelEnvelope(id);
}

export async function listChannels(): Promise<ChannelEnvelope[]> {
  await ensureChannelStatsSchema();
  const rows = await getD1()
    .prepare(
      `${channelSelectSql()}
       WHERE p.channel_url IS NOT NULL
       ORDER BY p.created_at DESC, p.id DESC`,
    )
    .all<ProjectChannelRow>();
  return Promise.all(rows.results.map((row) => envelopeFromRow(row)));
}

export async function getChannelEnvelope(projectId: string): Promise<ChannelEnvelope> {
  await ensureChannelStatsSchema();
  const row = await getD1()
    .prepare(`${channelSelectSql()} WHERE p.id = ? AND p.channel_url IS NOT NULL LIMIT 1`)
    .bind(validateChannelId(projectId))
    .first<ProjectChannelRow>();
  if (!row) {
    throw new HistoryApiError("Канал не найден.", 404, "channel_not_found");
  }
  return envelopeFromRow(row);
}

export async function getChannelStats(projectId: string) {
  const envelope = await getChannelEnvelope(projectId);
  const result = await getD1()
    .prepare(
      `SELECT subscriber_count, views, publication_count,
              engagement_rate_basis_points, captured_at, completeness, provider
       FROM channel_stats_snapshots
       WHERE project_id = ?
       ORDER BY captured_at DESC, id DESC
       LIMIT 100`,
    )
    .bind(envelope.channel.id)
    .all<SnapshotRow>();
  return {
    channel: envelope.channel,
    sync: envelope.sync,
    latestSnapshot: result.results[0] ? snapshotFromRow(result.results[0]) : null,
    snapshots: result.results.map(snapshotFromRow),
  };
}

export async function synchronizeChannel(
  projectIdInput: string,
  trigger: "import" | "manual" | "scheduled" = "manual",
) {
  await ensureChannelStatsSchema();
  const projectId = validateChannelId(projectIdInput);
  const database = getD1();
  const project = await database
    .prepare(
      `SELECT id, name, channel_url, proteus_profile_id
       FROM projects WHERE id = ? AND channel_url IS NOT NULL LIMIT 1`,
    )
    .bind(projectId)
    .first<{
      id: string;
      name: string;
      channel_url: string;
      proteus_profile_id: string | null;
    }>();
  if (!project) {
    throw new HistoryApiError("Канал не найден.", 404, "channel_not_found");
  }

  const startedAt = new Date().toISOString();
  const runId = `channel-sync-${crypto.randomUUID()}`;
  await database.batch([
    database
      .prepare(
        `INSERT INTO channel_sync_runs (
          id, project_id, provider, trigger, status, started_at, finished_at,
          error_code, message, metadata_json
        ) VALUES (?, ?, ?, ?, 'syncing', ?, NULL, NULL, NULL, '{}')`,
      )
      .bind(runId, projectId, PUBLIC_PROVIDER, trigger, startedAt),
    database
      .prepare(
        `UPDATE projects SET status = 'syncing', sync_status = 'syncing',
          sync_message = ?, last_sync_started_at = ?, last_sync_error = NULL,
          updated_at = ? WHERE id = ?`,
      )
      .bind("Проверяем доступные данные Дзен.", startedAt, startedAt, projectId),
  ]);

  const result = await publicDzenStatsAdapter.collect({
    channelUrl: project.channel_url,
    proteusProfileId: project.proteus_profile_id,
  });
  const privateResult = await proteusCabinetStatsAdapter.collect({
    channelUrl: project.channel_url,
    proteusProfileId: project.proteus_profile_id,
  });
  const finishedAt = new Date().toISOString();
  const nextSyncAt = new Date(Date.parse(finishedAt) + PUBLIC_SYNC_INTERVAL_MS).toISOString();
  const hasMetrics = Object.values(result.metrics).some((value) => value !== null);
  const finalStatus: ChannelStatus =
    result.outcome === "error" ? "error" : "connection_required";
  const syncStatus: ChannelSyncStatus =
    result.outcome === "error" ? "error" : "connection_required";
  const privateMessage = privateResult.message;
  const message =
    result.outcome === "error"
      ? result.message
      : `${result.message} ${privateMessage}`;
  const preferredUrl = result.canonicalUrl ?? project.channel_url;
  const preferredExternalId =
    result.externalId ?? extractDzenExternalId(project.channel_url);
  const fallbackName = deriveFallbackName(project.channel_url);
  const preferredName =
    result.displayName && project.name === fallbackName ? result.displayName : project.name;
  const statements: D1PreparedStatement[] = [];

  if (hasMetrics) {
    statements.push(
      database
        .prepare(
          `INSERT INTO channel_stats_snapshots (
            id, project_id, sync_run_id, provider, completeness, subscriber_count,
            views, publication_count, engagement_rate_basis_points, captured_at,
            source_updated_at, provenance_json, raw_json
          ) VALUES (?, ?, ?, ?, 'partial', ?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .bind(
          `channel-stats-${crypto.randomUUID()}`,
          projectId,
          runId,
          PUBLIC_PROVIDER,
          result.metrics.subscribers,
          result.metrics.views,
          result.metrics.publications,
          result.metrics.engagementRateBasisPoints,
          result.capturedAt,
          JSON.stringify({
            subscribers: result.metrics.subscribers === null ? null : "public_channel_html",
            views: null,
            publications: null,
            engagementRate: null,
          }),
          JSON.stringify(result.evidence),
        ),
    );
  }

  statements.push(
    database
      .prepare(
        `UPDATE channel_sync_runs SET status = ?, finished_at = ?, error_code = ?,
          message = ?, metadata_json = ? WHERE id = ?`,
      )
      .bind(
        syncStatus,
        finishedAt,
        result.errorCode,
        message,
        JSON.stringify({
          publicProvider: PUBLIC_PROVIDER,
          privateProvider: PROTEUS_PROVIDER,
          proteusProfileLinked: Boolean(project.proteus_profile_id),
          metricsCaptured: hasMetrics,
        }),
        runId,
      ),
    database
      .prepare(
        `UPDATE projects SET name = ?, channel_url = ?, dzen_channel_id = ?,
          avatar_url = COALESCE(?, avatar_url), status = ?, stats_provider = ?,
          sync_status = ?, sync_message = ?, last_sync_finished_at = ?,
          last_sync_success_at = CASE WHEN ? = 1 THEN ? ELSE last_sync_success_at END,
          next_sync_at = ?, last_sync_error = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        preferredName,
        preferredUrl,
        preferredExternalId,
        result.avatarUrl,
        finalStatus,
        project.proteus_profile_id ? PROTEUS_PROVIDER : PUBLIC_PROVIDER,
        syncStatus,
        message,
        finishedAt,
        hasMetrics ? 1 : 0,
        finishedAt,
        nextSyncAt,
        result.outcome === "error" ? result.message : null,
        finishedAt,
        projectId,
      ),
  );

  try {
    await database.batch(statements);
  } catch (error) {
    // A redirect can reveal that two submitted URLs point to the same channel.
    // Preserve the original row instead of silently merging ownership records.
    if (isUniqueConstraintError(error)) {
      const duplicateMessage =
        "Канал после перенаправления совпал с уже добавленным каналом.";
      await database.batch([
        database
          .prepare(
            `UPDATE projects SET status = 'error', sync_status = 'error',
              sync_message = ?, last_sync_finished_at = ?, last_sync_error = ?,
              updated_at = ? WHERE id = ?`,
          )
          .bind(
            duplicateMessage,
            finishedAt,
            "duplicate_canonical_channel",
            finishedAt,
            projectId,
          ),
        database
          .prepare(
            `UPDATE channel_sync_runs SET status = 'error', finished_at = ?,
              error_code = 'duplicate_canonical_channel', message = ?
             WHERE id = ?`,
          )
          .bind(finishedAt, duplicateMessage, runId),
      ]);
    } else {
      const failureMessage = "Не удалось сохранить результат синхронизации.";
      await database.batch([
        database
          .prepare(
            `UPDATE projects SET status = 'error', sync_status = 'error',
              sync_message = ?, last_sync_finished_at = ?, last_sync_error = ?,
              updated_at = ? WHERE id = ?`,
          )
          .bind(failureMessage, finishedAt, failureMessage, finishedAt, projectId),
        database
          .prepare(
            `UPDATE channel_sync_runs SET status = 'error', finished_at = ?,
              error_code = 'sync_persistence_failed', message = ?
             WHERE id = ?`,
          )
          .bind(finishedAt, failureMessage, runId),
      ]);
      throw error;
    }
  }
  return getChannelEnvelope(projectId);
}

export const publicDzenStatsAdapter: ChannelStatsAdapter = {
  id: PUBLIC_PROVIDER,
  async collect({ channelUrl }) {
    const capturedAt = new Date().toISOString();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      let requestedUrl = channelUrl;
      let response: Response | null = null;
      for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
        response = await fetch(requestedUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            accept: "text/html,application/xhtml+xml",
            "accept-language": "ru-RU,ru;q=0.9",
            "user-agent": "KANAL-AI/0.2 public-channel-metadata (+read-only)",
          },
        });
        if (!isRedirectStatus(response.status)) break;

        const location = response.headers.get("location");
        if (!location) {
          return adapterError(
            capturedAt,
            "dzen_redirect_without_location",
            "Дзен вернул перенаправление без адреса назначения.",
            { httpStatus: response.status },
          );
        }
        let rawNextUrl: string;
        try {
          rawNextUrl = new URL(location, requestedUrl).toString();
        } catch {
          return adapterError(
            capturedAt,
            "dzen_redirect_rejected",
            "Дзен вернул некорректный адрес перенаправления.",
            { httpStatus: response.status },
          );
        }
        if (isAuthenticationUrl(rawNextUrl)) {
          return adapterConnectionRequired(
            capturedAt,
            "Дзен запросил авторизацию; открытые метаданные недоступны.",
            { httpStatus: response.status },
          );
        }
        const nextUrl = safeDzenUrl(rawNextUrl);
        if (!nextUrl) {
          return adapterError(
            capturedAt,
            "dzen_redirect_rejected",
            "Дзен перенаправил запрос на посторонний или служебный адрес.",
            { httpStatus: response.status },
          );
        }
        if (redirectCount === MAX_REDIRECTS) {
          return adapterError(
            capturedAt,
            "dzen_redirect_limit",
            "Дзен превысил безопасный лимит перенаправлений.",
            { httpStatus: response.status },
          );
        }
        requestedUrl = nextUrl;
      }
      if (!response) {
        return adapterError(
          capturedAt,
          "public_dzen_unavailable",
          "Дзен не вернул ответ.",
          {},
        );
      }
      const rawFinalUrl = response.url || requestedUrl;
      if (isAuthenticationUrl(rawFinalUrl)) {
        return adapterConnectionRequired(
          capturedAt,
          "Дзен запросил авторизацию; открытые метаданные недоступны.",
          { httpStatus: response.status, finalUrl: rawFinalUrl },
        );
      }
      const finalUrl = safeDzenUrl(rawFinalUrl);
      if (!finalUrl) {
        return adapterError(
          capturedAt,
          "dzen_redirect_rejected",
          "Дзен перенаправил запрос на посторонний или служебный адрес.",
          { httpStatus: response.status, finalUrl: response.url },
        );
      }
      if (!response.ok) {
        return adapterError(
          capturedAt,
          "dzen_http_error",
          `Дзен вернул HTTP ${response.status}.`,
          { httpStatus: response.status, finalUrl },
        );
      }
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.toLocaleLowerCase("en-US").includes("text/html")) {
        return adapterError(
          capturedAt,
          "unexpected_content_type",
          "Дзен вернул ответ не в формате HTML.",
          { httpStatus: response.status, finalUrl, contentType },
        );
      }
      const declaredLength = Number(response.headers.get("content-length") ?? 0);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_HTML_BYTES) {
        return adapterError(
          capturedAt,
          "response_too_large",
          "Ответ Дзен превышает безопасный лимит 5 МБ.",
          { httpStatus: response.status, finalUrl, declaredLength },
        );
      }
      const html = await readTextWithLimit(response, MAX_HTML_BYTES);
      if (html === null) {
        return adapterError(
          capturedAt,
          "response_too_large",
          "Ответ Дзен превышает безопасный лимит 5 МБ.",
          { httpStatus: response.status, finalUrl },
        );
      }
      if (looksLikeAuthenticationPage(html)) {
        return adapterConnectionRequired(
          capturedAt,
          "Дзен вернул страницу авторизации вместо канала.",
          { httpStatus: response.status, finalUrl },
        );
      }

      const declaredCanonical = extractMetaValue(
        html,
        "link",
        "rel",
        "canonical",
        "href",
      );
      const canonicalUrl = safeDzenUrl(declaredCanonical) ?? finalUrl;
      const subscribers = extractVerifiedInteger(
        html,
        /["'](?:subscriberCount|subscribersCount|followersCount)["']\s*:\s*(\d{1,10})/iu,
      );
      const rawTitle =
        extractMetaValue(html, "meta", "property", "og:title", "content") ??
        extractHtmlText(html, /<title[^>]*>([\s\S]*?)<\/title>/iu);
      const displayName = cleanDzenTitle(rawTitle);
      const avatarUrl = safeHttpsUrl(
        extractMetaValue(html, "meta", "property", "og:image", "content"),
      );
      return {
        outcome: "partial",
        capturedAt,
        canonicalUrl,
        externalId: extractDzenExternalId(canonicalUrl),
        displayName,
        avatarUrl,
        metrics: {
          subscribers,
          // These values belong to the private creator cabinet. Article counters
          // embedded elsewhere in the page must not be mistaken for channel KPIs.
          views: null,
          publications: null,
          engagementRateBasisPoints: null,
        },
        message:
          subscribers === null
            ? "Открытая страница канала проверена, но подтверждённые показатели на ней не найдены."
            : "Из открытой страницы сохранено подтверждённое число подписчиков.",
        errorCode: null,
        evidence: {
          httpStatus: response.status,
          finalUrl,
          canonicalUrl,
          etag: response.headers.get("etag"),
          lastModified: response.headers.get("last-modified"),
          subscriberCountFound: subscribers !== null,
        },
      };
    } catch (error) {
      const message =
        error instanceof Error && error.name === "AbortError"
          ? "Проверка Дзен превысила лимит времени."
          : `Не удалось открыть страницу Дзен: ${
              error instanceof Error ? error.message : "неизвестная ошибка"
            }`;
      return adapterError(capturedAt, "public_dzen_unavailable", message, {});
    } finally {
      clearTimeout(timeout);
    }
  },
};

/**
 * Private creator KPIs are deliberately separated from public HTML metadata.
 * A Cloudflare Worker cannot reach a desktop browser profile by itself. The
 * adapter therefore advertises the exact missing connection instead of
 * fabricating cabinet figures or treating a saved profile id as live access.
 * Proteus can replace this implementation with an authenticated bridge later
 * without changing the API or the snapshot schema.
 */
export const proteusCabinetStatsAdapter: ChannelStatsAdapter = {
  id: PROTEUS_PROVIDER,
  async collect({ proteusProfileId }) {
    const capturedAt = new Date().toISOString();
    if (!proteusProfileId) {
      return adapterConnectionRequired(
        capturedAt,
        "Для просмотров, публикаций и вовлечённости требуется привязать авторизованный профиль Proteus.",
        { profileLinked: false, bridgeAvailable: false },
      );
    }
    return adapterConnectionRequired(
      capturedAt,
      "Профиль Proteus привязан, но сессионный адаптер кабинета ещё не подключён к серверу.",
      {
        profileLinked: true,
        // Do not expose the profile identifier through the public API/log.
        bridgeAvailable: false,
      },
    );
  },
};

function channelSelectSql() {
  return `SELECT p.id, p.name, p.niche, p.status, p.source_label,
                 p.channel_url, p.avatar_url, p.stats_provider, p.sync_status,
                 p.sync_message, p.last_sync_started_at, p.last_sync_finished_at,
                 p.last_sync_success_at, p.next_sync_at, p.updated_at,
                 p.proteus_profile_id
          FROM projects p`;
}

async function envelopeFromRow(row: ProjectChannelRow): Promise<ChannelEnvelope> {
  const latest = await getD1()
    .prepare(
      `SELECT subscriber_count, views, publication_count,
              engagement_rate_basis_points, captured_at, completeness, provider
       FROM channel_stats_snapshots
       WHERE project_id = ?
       ORDER BY captured_at DESC, id DESC
       LIMIT 1`,
    )
    .bind(row.id)
    .first<SnapshotRow>();
  return {
    channel: {
      id: row.id,
      projectId: row.id,
      name: row.name,
      url: row.channel_url,
      niche: row.niche === "Не указана" ? null : row.niche,
      status: normalizeChannelStatus(row.status),
      sourceLabel: row.source_label,
      updatedAt: row.updated_at,
      route: `/channels/${encodeURIComponent(row.id)}`,
      avatarUrl: row.avatar_url,
    },
    sync: {
      status: normalizeSyncStatus(row.sync_status),
      provider: row.stats_provider,
      privateConnectionAvailable:
        Boolean(row.proteus_profile_id) &&
        row.stats_provider === PROTEUS_PROVIDER &&
        row.sync_status === "ready",
      message: row.sync_message,
      startedAt: row.last_sync_started_at,
      finishedAt: row.last_sync_finished_at,
      lastSuccessAt: row.last_sync_success_at,
      nextSyncAt: row.next_sync_at,
    },
    latestSnapshot: latest ? snapshotFromRow(latest) : null,
  };
}

function snapshotFromRow(row: SnapshotRow): ChannelStatsSnapshot {
  return {
    subscribers: nullableInteger(row.subscriber_count),
    views: nullableInteger(row.views),
    publications: nullableInteger(row.publication_count),
    engagementRate:
      row.engagement_rate_basis_points === null
        ? null
        : Number(row.engagement_rate_basis_points) / 100,
    capturedAt: row.captured_at,
    completeness: row.completeness === "complete" ? "complete" : "partial",
    provider: row.provider,
  };
}

function normalizeDzenChannelUrl(input: unknown) {
  if (typeof input !== "string" || input.trim() === "") {
    throw new HistoryApiError(
      "Укажите ссылку на Дзен-канал.",
      400,
      "channel_url_required",
      { field: "url" },
    );
  }
  if (input.length > 2_048) {
    throw new HistoryApiError(
      "Ссылка на канал слишком длинная.",
      400,
      "channel_url_too_long",
      { field: "url" },
    );
  }
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new HistoryApiError(
      "Ссылка на канал имеет неверный формат.",
      400,
      "invalid_channel_url",
      { field: "url" },
    );
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !isAllowedDzenHost(url.hostname)
  ) {
    throw new HistoryApiError(
      "Разрешена только HTTPS-ссылка на dzen.ru.",
      400,
      "invalid_channel_url",
      { field: "url" },
    );
  }
  const segments = url.pathname.split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    ["a", "video", "shorts", "media", "search", "login", "auth"].includes(
      segments[0].toLocaleLowerCase("en-US"),
    )
  ) {
    throw new HistoryApiError(
      "Нужна ссылка на канал, а не на статью или служебную страницу.",
      400,
      "not_a_channel_url",
      { field: "url" },
    );
  }
  url.hostname = "dzen.ru";
  url.port = "";
  url.search = "";
  url.hash = "";
  url.pathname = `/${segments.join("/")}`;
  return url.toString().replace(/\/$/u, "");
}

function normalizeOptionalName(input: unknown) {
  if (input === undefined || input === null || input === "") return null;
  if (typeof input !== "string") {
    throw new HistoryApiError(
      "Название канала должно быть строкой.",
      400,
      "invalid_channel_name",
      { field: "name" },
    );
  }
  const value = input.trim();
  if (!value) return null;
  if (value.length > 160) {
    throw new HistoryApiError(
      "Название канала не должно превышать 160 символов.",
      400,
      "channel_name_too_long",
      { field: "name" },
    );
  }
  return value;
}

function validateChannelId(value: string) {
  if (!/^[a-z0-9][a-z0-9-]{2,99}$/u.test(value)) {
    throw new HistoryApiError("Канал не найден.", 404, "channel_not_found");
  }
  return value;
}

function extractDzenExternalId(value: string) {
  const url = new URL(value);
  const segments = url.pathname.split("/").filter(Boolean).map(safeDecodeURIComponent);
  if (segments[0]?.toLocaleLowerCase("en-US") === "id" && segments[1]) {
    return `id:${segments[1]}`.slice(0, 300);
  }
  return `path:${segments.join("/")}`.slice(0, 300);
}

function deriveFallbackName(value: string) {
  try {
    const url = new URL(value);
    const segments = url.pathname.split("/").filter(Boolean);
    const candidate = decodeURIComponent(segments.at(-1) ?? "Дзен-канал");
    const readable = candidate.replace(/[-_]+/gu, " ").replace(/\s+/gu, " ").trim();
    return readable || "Дзен-канал";
  } catch {
    return "Дзен-канал";
  }
}

function slugify(value: string) {
  const slug = value
    .toLocaleLowerCase("ru-RU")
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 48);
  return slug || "dzen-channel";
}

function safeDzenUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port && url.port !== "443") ||
      !isAllowedDzenHost(url.hostname)
    ) {
      return null;
    }
    url.hostname = "dzen.ru";
    url.port = "";
    url.search = "";
    url.hash = "";
    if (!looksLikeChannelPath(url.pathname)) return null;
    return url.toString().replace(/\/$/u, "");
  } catch {
    return null;
  }
}

function safeHttpsUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function isAllowedDzenHost(hostname: string) {
  const normalized = hostname.toLocaleLowerCase("en-US").replace(/\.$/u, "");
  return normalized === "dzen.ru" || normalized === "www.dzen.ru";
}

function isAuthenticationUrl(value: string) {
  try {
    const url = new URL(value);
    const hostname = url.hostname
      .toLocaleLowerCase("en-US")
      .replace(/\.$/u, "");
    if (
      hostname === "sso.passport.yandex.ru" ||
      hostname === "passport.yandex.ru"
    ) {
      return true;
    }
    if (!isAllowedDzenHost(hostname)) return false;
    return (
      /\/(?:login|auth|passport)(?:\/|$)/iu.test(url.pathname) ||
      url.searchParams.has("reason")
    );
  } catch {
    return false;
  }
}

function isRedirectStatus(status: number) {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

async function readTextWithLimit(response: Response, limit: number) {
  if (!response.body) return "";
  const reader = response.body.getReader();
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

function looksLikeChannelPath(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  return (
    segments.length > 0 &&
    !["a", "video", "shorts", "media", "search", "login", "auth"].includes(
      segments[0].toLocaleLowerCase("en-US"),
    )
  );
}

function safeDecodeURIComponent(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function looksLikeAuthenticationPage(html: string) {
  const sample = html.slice(0, 250_000).toLocaleLowerCase("ru-RU");
  return (
    sample.includes("reason=session") ||
    sample.includes("passport.yandex") ||
    (sample.includes("войти") && sample.includes("авторизац"))
  );
}

function extractVerifiedInteger(html: string, expression: RegExp) {
  const raw = html.match(expression)?.[1];
  if (!raw) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function extractHtmlText(html: string, expression: RegExp) {
  const raw = html.match(expression)?.[1];
  if (!raw) return null;
  return decodeMinimalEntities(raw.replace(/<[^>]*>/gu, "").trim()).slice(0, 500);
}

function extractMetaValue(
  html: string,
  tagName: "meta" | "link",
  keyAttribute: string,
  keyValue: string,
  valueAttribute: string,
) {
  const tags = html.match(new RegExp(`<${tagName}\\b[^>]*>`, "giu")) ?? [];
  for (const tag of tags) {
    const attributes = new Map<string, string>();
    for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/giu)) {
      attributes.set(match[1].toLocaleLowerCase("en-US"), decodeMinimalEntities(match[3]));
    }
    if (
      attributes.get(keyAttribute)?.toLocaleLowerCase("en-US") ===
      keyValue.toLocaleLowerCase("en-US")
    ) {
      return attributes.get(valueAttribute) ?? null;
    }
  }
  return null;
}

function decodeMinimalEntities(value: string) {
  return value
    .replace(/&amp;/giu, "&")
    .replace(/&quot;/giu, '"')
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">")
    .replace(/&#(\d+);/gu, (_, code: string) => String.fromCodePoint(Number(code)));
}

function cleanDzenTitle(value: string | null) {
  if (!value) return null;
  const cleaned = value
    .replace(/\s*(?:[|—-]\s*)?Дзен\s*$/iu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return cleaned ? cleaned.slice(0, 160) : null;
}

function adapterConnectionRequired(
  capturedAt: string,
  message: string,
  evidence: Record<string, unknown>,
): AdapterResult {
  return {
    outcome: "connection_required",
    capturedAt,
    canonicalUrl: null,
    externalId: null,
    displayName: null,
    avatarUrl: null,
    metrics: emptyMetrics(),
    message,
    errorCode: "authentication_required",
    evidence,
  };
}

function adapterError(
  capturedAt: string,
  errorCode: string,
  message: string,
  evidence: Record<string, unknown>,
): AdapterResult {
  return {
    outcome: "error",
    capturedAt,
    canonicalUrl: null,
    externalId: null,
    displayName: null,
    avatarUrl: null,
    metrics: emptyMetrics(),
    message,
    errorCode,
    evidence,
  };
}

function emptyMetrics(): AdapterMetrics {
  return {
    subscribers: null,
    views: null,
    publications: null,
    engagementRateBasisPoints: null,
  };
}

function normalizeChannelStatus(value: string): ChannelStatus {
  if (
    value === "checking" ||
    value === "connected" ||
    value === "connection_required" ||
    value === "syncing" ||
    value === "error"
  ) {
    return value;
  }
  return "connection_required";
}

function normalizeSyncStatus(value: string): ChannelSyncStatus {
  if (
    value === "checking" ||
    value === "syncing" ||
    value === "ready" ||
    value === "connection_required" ||
    value === "error"
  ) {
    return value;
  }
  return "connection_required";
}

function nullableInteger(value: number | null) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function isUniqueConstraintError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed/iu.test(message);
}
