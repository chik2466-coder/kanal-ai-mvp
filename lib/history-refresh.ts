import { getD1 } from "../db";
import {
  HISTORY_PROJECT_ID,
  WEEK_MS,
  channelId,
  slugFromChannelUrl,
} from "./history-seed";
import {
  HistoryApiError,
  ensureHistoryInitialized,
  getLatestSuccessfulSnapshot,
  requiredText,
} from "./history-store";

type RefreshChannel = {
  id: string;
  slug: string;
  name: string;
  url: string;
};

type RefreshCheck = {
  channelId: string;
  checkedAt: string;
  status: string;
  httpStatus: number | null;
  finalUrl: string | null;
  pageTitle: string | null;
  canonicalUrl: string | null;
  subscriberCount: number | null;
  contentHash: string | null;
  etag: string | null;
  lastModified: string | null;
  error: string | null;
};

export async function refreshHistoryPublicPages(input: Record<string, unknown>) {
  await ensureHistoryInitialized();
  const database = getD1();
  const force = input.force === true;
  const limit = validateLimit(input.limit);
  const latest = await database
    .prepare(
      `SELECT id, version, next_refresh_at, status
       FROM competitor_snapshots WHERE project_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(HISTORY_PROJECT_ID)
    .first<{ id: string; version: number; next_refresh_at: string; status: string }>();
  const now = new Date();
  if (!force && latest && now.valueOf() < new Date(latest.next_refresh_at).valueOf()) {
    return {
      skipped: true,
      reason: "not_due",
      status: latest.status,
      nextRefreshAt: latest.next_refresh_at,
      latestAttemptId: latest.id,
    };
  }

  const active = await getLatestSuccessfulSnapshot(database);
  const dueCutoff = new Date(now.valueOf() - WEEK_MS).toISOString();
  const dueCatalog = await database
    .prepare(
      `SELECT COUNT(*) AS count FROM (
         SELECT c.id, MAX(cr.checked_at) AS last_checked_at
         FROM channels c
         LEFT JOIN channel_refresh_checks cr ON cr.channel_id = c.id
         WHERE c.project_id = ? AND c.catalog_rank IS NOT NULL
         GROUP BY c.id
         HAVING MAX(cr.checked_at) IS NULL OR MAX(cr.checked_at) <= ?
       )`,
    )
    .bind(HISTORY_PROJECT_ID, dueCutoff)
    .first<{ count: number }>();
  const channels = await database
    .prepare(
      `SELECT c.id, c.slug, c.name, c.url, MAX(cr.checked_at) AS last_checked_at
       FROM channels c
       LEFT JOIN channel_refresh_checks cr ON cr.channel_id = c.id
       WHERE c.project_id = ? AND c.catalog_rank IS NOT NULL
       GROUP BY c.id, c.slug, c.name, c.url, c.catalog_rank
       ORDER BY CASE WHEN MAX(cr.checked_at) IS NULL THEN 0 ELSE 1 END ASC,
                MAX(cr.checked_at) ASC,
                c.catalog_rank ASC
       LIMIT ?`,
    )
    .bind(HISTORY_PROJECT_ID, limit)
    .all<RefreshChannel>();
  if (channels.results.length === 0) {
    throw new HistoryApiError("No analyzed channels are available for refresh.", 409, "no_channels");
  }

  const checkedAt = now.toISOString();
  const checks = await Promise.all(
    channels.results.map((channel) => inspectPublicDzenChannel(channel, checkedAt)),
  );
  const accessibleCount = checks.filter((check) => check.error === null).length;
  const failures = checks.filter((check) => check.error !== null);
  const status =
    accessibleCount === 0
      ? "error"
      : accessibleCount === checks.length
        ? "checked_no_comparable_metrics"
        : "partial";
  const lastError =
    failures.length === 0
      ? null
      : JSON.stringify(
          failures.map((failure) => ({
            channelId: failure.channelId,
            error: failure.error,
            httpStatus: failure.httpStatus,
          })),
        );
  const version = Number(latest?.version ?? 0) + 1;
  const snapshotId = `history-refresh-${version}-${crypto.randomUUID()}`;
  const remainingDue = Math.max(0, Number(dueCatalog?.count ?? 0) - checks.length);
  const nextRefreshAt = new Date(
    now.valueOf() + (remainingDue > 0 ? 60 * 60 * 1000 : WEEK_MS),
  ).toISOString();
  const statements: D1PreparedStatement[] = [
    database
      .prepare(
        `INSERT INTO competitor_snapshots (
          id, project_id, version, source_label, fetched_at, next_refresh_at,
          status, is_successful, article_count, qualified_count,
          analyzed_channel_count, base_snapshot_id, last_error, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?)`,
      )
      .bind(
        snapshotId,
        HISTORY_PROJECT_ID,
        version,
        "Public Dzen page availability check",
        checkedAt,
        nextRefreshAt,
        status,
        checks.length,
        active.id,
        lastError,
        JSON.stringify({
          attemptType: "public-page-check",
          failClosed: true,
          attemptedChannels: checks.length,
          accessibleChannels: accessibleCount,
          remainingDueCatalogChannels: remainingDue,
          comparableMetricsExtracted: false,
          note: "Public pages are not treated as a replacement for the last successful analytics snapshot.",
        }),
        checkedAt,
      ),
  ];
  for (const check of checks) {
    statements.push(
      database
        .prepare(
          `INSERT INTO channel_refresh_checks (
            id, project_id, snapshot_id, channel_id, checked_at, status, http_status,
            final_url, page_title, canonical_url, subscriber_count, content_hash,
            etag, last_modified, error
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `${snapshotId}:check:${check.channelId}`,
          HISTORY_PROJECT_ID,
          snapshotId,
          check.channelId,
          check.checkedAt,
          check.status,
          check.httpStatus,
          check.finalUrl,
          check.pageTitle,
          check.canonicalUrl,
          check.subscriberCount,
          check.contentHash,
          check.etag,
          check.lastModified,
          check.error,
        ),
    );
  }
  await database.batch(statements);
  return {
    skipped: false,
    snapshotId,
    activeSnapshotId: active.id,
    version,
    status,
    attemptedChannels: checks.length,
    accessibleChannels: accessibleCount,
    remainingDueCatalogChannels: remainingDue,
    comparableMetricsExtracted: false,
    lastError,
    lastAttemptAt: checkedAt,
    lastSuccessAt: active.fetched_at,
    nextRefreshAt,
    checks,
  };
}

async function inspectPublicDzenChannel(
  channel: RefreshChannel,
  checkedAt: string,
): Promise<RefreshCheck> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(channel.url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        accept: "text/html,application/xhtml+xml",
        "accept-language": "ru-RU,ru;q=0.9",
        "user-agent": "KANAL-AI/0.1 public-channel-refresh (+read-only)",
      },
    });
    const finalUrl = response.url || channel.url;
    const contentType = response.headers.get("content-type") ?? "";
    const redirectProblem = classifyRedirectProblem(finalUrl);
    if (redirectProblem) {
      return failedCheck(channel.id, checkedAt, response.status, finalUrl, redirectProblem);
    }
    if (!response.ok) {
      return failedCheck(channel.id, checkedAt, response.status, finalUrl, `HTTP ${response.status}`);
    }
    if (!contentType.toLocaleLowerCase("en-US").includes("text/html")) {
      return failedCheck(channel.id, checkedAt, response.status, finalUrl, "Unexpected non-HTML response");
    }
    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > 5_000_000) {
      return failedCheck(channel.id, checkedAt, response.status, finalUrl, "Response exceeds 5 MB safety limit");
    }
    const html = (await response.text()).slice(0, 5_000_000);
    if (looksLikeLoginPage(html)) {
      return failedCheck(channel.id, checkedAt, response.status, finalUrl, "Authentication/login page returned");
    }
    const pageTitle = extractHtmlValue(html, /<title[^>]*>([\s\S]*?)<\/title>/iu);
    const canonicalUrl = extractHtmlAttribute(
      html,
      /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/iu,
    );
    const subscriberCount = extractVerifiedInteger(
      html,
      /["'](?:subscriberCount|subscribersCount|followersCount)["']\s*:\s*(\d{1,10})/iu,
    );
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html).buffer);
    const contentHash = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return {
      channelId: channel.id,
      checkedAt,
      status: subscriberCount === null ? "accessible_no_verified_metrics" : "accessible_subscriber_count_only",
      httpStatus: response.status,
      finalUrl,
      pageTitle,
      canonicalUrl: validateOptionalDzenUrl(canonicalUrl),
      subscriberCount,
      contentHash,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown refresh error";
    return failedCheck(channel.id, checkedAt, null, null, message);
  } finally {
    clearTimeout(timeout);
  }
}

function failedCheck(
  channelIdValue: string,
  checkedAt: string,
  httpStatus: number | null,
  finalUrl: string | null,
  error: string,
): RefreshCheck {
  return {
    channelId: channelIdValue,
    checkedAt,
    status: "error",
    httpStatus,
    finalUrl,
    pageTitle: null,
    canonicalUrl: null,
    subscriberCount: null,
    contentHash: null,
    etag: null,
    lastModified: null,
    error,
  };
}

function classifyRedirectProblem(value: string) {
  try {
    const url = new URL(value);
    if (!/(^|\.)dzen\.ru$/iu.test(url.hostname)) return "Redirected away from dzen.ru";
    if (/\/(?:login|auth|passport)(?:\/|$)/iu.test(url.pathname) || url.searchParams.has("reason")) {
      return "Redirected to authentication";
    }
    return null;
  } catch {
    return "Invalid final URL";
  }
}

function looksLikeLoginPage(html: string) {
  const sample = html.slice(0, 250_000).toLocaleLowerCase("ru-RU");
  return (
    sample.includes("reason=session") ||
    sample.includes("passport.yandex") ||
    (sample.includes("войти") && sample.includes("авторизац"))
  );
}

function extractHtmlValue(html: string, expression: RegExp) {
  const match = html.match(expression)?.[1];
  return match ? decodeMinimalEntities(match.replace(/<[^>]*>/gu, "").trim()).slice(0, 500) : null;
}

function extractHtmlAttribute(html: string, expression: RegExp) {
  const match = html.match(expression)?.[1];
  return match ? decodeMinimalEntities(match.trim()).slice(0, 2_000) : null;
}

function extractVerifiedInteger(html: string, expression: RegExp) {
  const raw = html.match(expression)?.[1];
  if (!raw) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function decodeMinimalEntities(value: string) {
  return value
    .replace(/&quot;/giu, '"')
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/&amp;/giu, "&")
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">");
}

function validateOptionalDzenUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)dzen\.ru$/iu.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

function validateLimit(value: unknown) {
  if (value === null || value === undefined) return 20;
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1 || result > 20) {
    throw new HistoryApiError("limit must be an integer between 1 and 20.");
  }
  return result;
}

type CatalogChannelInput = {
  rank: number;
  name: string;
  url: string;
  subscribers: number;
  views30d: number;
  subscribersDisplay?: string;
  views30dDisplay?: string;
};

export async function importHistoryCatalog(input: Record<string, unknown>) {
  return importProjectCatalog(input, HISTORY_PROJECT_ID);
}

export async function importProjectCatalog(
  input: Record<string, unknown>,
  projectId: string,
) {
  await ensureHistoryInitialized();
  const sourceLabel = requiredText(input.sourceLabel, "sourceLabel", 160);
  const sourceUpdatedAt = requiredIsoDate(input.sourceUpdatedAt, "sourceUpdatedAt");
  const capturedAt = input.capturedAt
    ? requiredIsoDate(input.capturedAt, "capturedAt")
    : new Date().toISOString();
  if (!Array.isArray(input.channels) || input.channels.length < 1 || input.channels.length > 2_000) {
    throw new HistoryApiError("channels must contain between 1 and 2,000 items.");
  }
  const channels = input.channels.map((candidate, index) =>
    validateCatalogChannel(candidate, index),
  );
  const urls = new Set(channels.map((channel) => channel.url));
  const ranks = new Set(channels.map((channel) => channel.rank));
  if (urls.size !== channels.length) throw new HistoryApiError("Catalog channel URLs must be unique.");
  if (ranks.size !== channels.length) throw new HistoryApiError("Catalog channel ranks must be unique.");

  const database = getD1();
  const active = await getLatestSuccessfulSnapshot(database, projectId);
  const latest = await database
    .prepare("SELECT COALESCE(MAX(version), 0) AS version FROM competitor_snapshots WHERE project_id = ?")
    .bind(projectId)
    .first<{ version: number }>();
  const version = Number(latest?.version ?? 0) + 1;
  const payloadSha256 = await catalogPayloadHash(channels, sourceUpdatedAt);
  const previousCatalog = await database
    .prepare(
      `SELECT id, fetched_at, next_refresh_at, metadata_json
       FROM competitor_snapshots
       WHERE project_id = ? AND status = 'catalog_success'
       ORDER BY version DESC LIMIT 1`,
    )
    .bind(projectId)
    .first<{
      id: string;
      fetched_at: string;
      next_refresh_at: string;
      metadata_json: string;
    }>();
  const previousMetadata = safeJsonObject(previousCatalog?.metadata_json);
  if (
    previousCatalog &&
    previousMetadata.payloadSha256 === payloadSha256 &&
    previousMetadata.sourceUpdatedAt === sourceUpdatedAt
  ) {
    const attemptId = `${projectId}-catalog-check-${version}-${crypto.randomUUID()}`;
    const nextRefreshAt = new Date(new Date(capturedAt).valueOf() + WEEK_MS).toISOString();
    await database
      .prepare(
        `INSERT INTO competitor_snapshots (
          id, project_id, version, source_label, fetched_at, next_refresh_at,
          status, is_successful, article_count, qualified_count,
          analyzed_channel_count, base_snapshot_id, last_error, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'unchanged', 0, 0, 0, 0, ?, NULL, ?, ?)`,
      )
      .bind(
        attemptId,
        projectId,
        version,
        sourceLabel,
        capturedAt,
        nextRefreshAt,
        previousCatalog.id,
        JSON.stringify({
          importMethod: "browser-assisted-json",
          sourceUpdatedAt,
          payloadSha256,
          unchanged: true,
          comparedWithSnapshotId: previousCatalog.id,
        }),
        capturedAt,
      )
      .run();
    return {
      projectId,
      snapshotId: previousCatalog.id,
      attemptId,
      version,
      status: "unchanged",
      unchanged: true,
      activeCorpusSnapshotId: active.id,
      catalogChannels: channels.length,
      sourceLabel,
      sourceUpdatedAt,
      capturedAt,
      nextRefreshAt,
    };
  }
  const snapshotId = `${projectId}-catalog-${version}-${crypto.randomUUID()}`;
  const nextRefreshAt = new Date(new Date(capturedAt).valueOf() + WEEK_MS).toISOString();
  const statements: D1PreparedStatement[] = [
    database
      .prepare(
        `INSERT INTO competitor_snapshots (
          id, project_id, version, source_label, fetched_at, next_refresh_at,
          status, is_successful, article_count, qualified_count,
          analyzed_channel_count, base_snapshot_id, last_error, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'catalog_success', 1, 0, 0, 0, NULL, NULL, ?, ?)`,
      )
      .bind(
        snapshotId,
        projectId,
        version,
        sourceLabel,
        capturedAt,
        nextRefreshAt,
        JSON.stringify({
          importMethod: "browser-assisted-json",
          sourceUpdatedAt,
          capturedAt,
          catalogChannels: channels.length,
          payloadSha256,
          immutable: true,
        }),
        capturedAt,
      ),
  ];

  const catalogPayload = channels.map((channel) => {
    const slug = slugFromChannelUrl(channel.url);
    return {
      id: channelId(projectId, slug),
      projectId,
      slug,
      name: channel.name,
      url: channel.url,
      catalogRank: channel.rank,
      subscriberCount: channel.subscribers,
      views30d: channel.views30d,
      sourceLabel,
      sourceUpdatedAt,
      createdAt: capturedAt,
      updatedAt: capturedAt,
    };
  });
  statements.push(
    database
      .prepare(
        `INSERT INTO channels (
          id, project_id, slug, name, url, catalog_rank, subscriber_count,
          views_30d, source_label, source_updated_at, created_at, updated_at
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.slug'), json_extract(value, '$.name'),
          json_extract(value, '$.url'), json_extract(value, '$.catalogRank'),
          json_extract(value, '$.subscriberCount'), json_extract(value, '$.views30d'),
          json_extract(value, '$.sourceLabel'), json_extract(value, '$.sourceUpdatedAt'),
          json_extract(value, '$.createdAt'), json_extract(value, '$.updatedAt')
        FROM json_each(?) WHERE true
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          url = excluded.url,
          catalog_rank = excluded.catalog_rank,
          subscriber_count = excluded.subscriber_count,
          views_30d = excluded.views_30d,
          source_label = excluded.source_label,
          source_updated_at = excluded.source_updated_at,
          updated_at = excluded.updated_at`,
      )
      .bind(JSON.stringify(catalogPayload)),
  );
  const snapshotChannelPayload = catalogPayload.map((channel) => ({
    id: `${snapshotId}:channel:${channel.slug}`,
    snapshotId,
    channelId: channel.id,
    subscriberCount: channel.subscriberCount,
    views30d: channel.views30d,
    fetchedAt: capturedAt,
  }));
  statements.push(
    database
      .prepare(
        `INSERT INTO snapshot_channels (
          id, snapshot_id, channel_id, article_count, average_views, median_views,
          qualified_count, max_views, subscriber_count, views_30d, fetched_at, status, error
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.snapshotId'),
          json_extract(value, '$.channelId'), 0, 0, 0, 0, 0,
          json_extract(value, '$.subscriberCount'), json_extract(value, '$.views30d'),
          json_extract(value, '$.fetchedAt'), 'catalog_success', NULL
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(snapshotChannelPayload)),
  );
  statements.push(
    database
      .prepare("UPDATE projects SET source_label = ?, updated_at = ? WHERE id = ?")
      .bind(sourceLabel, capturedAt, projectId),
  );
  await database.batch(statements);
  return {
    projectId,
    snapshotId,
    version,
    status: "catalog_success",
    unchanged: false,
    activeCorpusSnapshotId: active.id,
    catalogChannels: channels.length,
    sourceLabel,
    sourceUpdatedAt,
    capturedAt,
    nextRefreshAt,
  };
}

async function catalogPayloadHash(channels: CatalogChannelInput[], sourceUpdatedAt: string) {
  const normalized = [...channels]
    .sort((left, right) => left.rank - right.rank)
    .map(({ rank, name, url, subscribers, views30d }) => ({
      rank,
      name: name.normalize("NFKC"),
      url,
      subscribers,
      views30d,
    }));
  const data = new TextEncoder().encode(JSON.stringify({ sourceUpdatedAt, channels: normalized }));
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(data).buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeJsonObject(value: string | undefined) {
  if (!value) return {} as Record<string, unknown>;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function validateCatalogChannel(value: unknown, index: number): CatalogChannelInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HistoryApiError(`channels[${index}] must be an object.`);
  }
  const row = value as Record<string, unknown>;
  const rank = requiredNonNegativeInteger(row.rank, `channels[${index}].rank`, 1);
  const subscribers = requiredNonNegativeInteger(
    row.subscribers,
    `channels[${index}].subscribers`,
    0,
  );
  const views30d = requiredNonNegativeInteger(row.views30d, `channels[${index}].views30d`, 0);
  const name = requiredText(row.name, `channels[${index}].name`, 300);
  const url = requiredDzenChannelUrl(row.url, `channels[${index}].url`);
  return {
    rank,
    name,
    url,
    subscribers,
    views30d,
    subscribersDisplay:
      typeof row.subscribersDisplay === "string" ? row.subscribersDisplay.slice(0, 40) : undefined,
    views30dDisplay:
      typeof row.views30dDisplay === "string" ? row.views30dDisplay.slice(0, 40) : undefined,
  };
}

function requiredDzenChannelUrl(value: unknown, field: string) {
  const text = requiredText(value, field, 2_000);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new HistoryApiError(`${field} is invalid.`);
  }
  if (url.protocol !== "https:" || !/(^|\.)dzen\.ru$/iu.test(url.hostname)) {
    throw new HistoryApiError(`${field} must be an https://dzen.ru URL.`);
  }
  url.hash = "";
  return url.toString();
}

function requiredNonNegativeInteger(value: unknown, field: string, minimum: number) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum || number > 2_000_000_000) {
    throw new HistoryApiError(`${field} must be an integer from ${minimum} to 2,000,000,000.`);
  }
  return number;
}

function requiredIsoDate(value: unknown, field: string) {
  const text = requiredText(value, field, 100);
  const date = new Date(text);
  if (Number.isNaN(date.valueOf())) throw new HistoryApiError(`${field} must be an ISO date.`);
  return date.toISOString();
}
