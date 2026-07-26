import channelSchemaMigration from "../drizzle/0002_lively_nebula.sql?raw";
import privateStatsMigration from "../drizzle/0003_private_dzen_stats.sql?raw";
import { env } from "cloudflare:workers";
import { getD1 } from "../db";
import { HistoryApiError, ensureHistoryInitialized } from "./history-store";

const PUBLIC_PROVIDER = "public_dzen";
const PROTEUS_PROVIDER = "proteus_session";
const MAX_HTML_BYTES = 5_000_000;
const MAX_REDIRECTS = 5;
const PUBLIC_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1_000;
const PRIVATE_PAYLOAD_MAX_BYTES = 32_000;

export type ChannelStatus =
  | "checking"
  | "connected"
  | "stale"
  | "temporarily_unavailable"
  | "connection_required"
  | "syncing"
  | "error";

export type ChannelSyncStatus =
  | "checking"
  | "syncing"
  | "ready"
  | "stale"
  | "temporarily_unavailable"
  | "connection_required"
  | "error";

export type ChannelDataStatus =
  | "ready"
  | "stale"
  | "temporarily_unavailable"
  | "connection_required"
  | "error";

export type MetricState = "value" | "no_data" | "temporarily_unavailable";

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
  dzenChannelId: string;
};

export type ChannelSyncSummary = {
  status: ChannelSyncStatus;
  provider: string;
  profileBound: boolean;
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
  realtime48hTotal: number | null;
  monetization: {
    status: "connected" | "not_connected" | "no_data";
    incomeMinorUnits: number | null;
    currency: string | null;
  };
  audienceStatus: "ready" | "no_data" | "temporarily_unavailable" | null;
  dataStatus: ChannelDataStatus;
  period: Record<string, unknown>;
  metricStates: Record<string, MetricState>;
  provenance: Record<string, unknown>;
  fieldFreshness: Record<
    string,
    {
      state: string;
      provider: string;
      collectedAt: string;
      authoritative: boolean;
    }
  >;
  lastKnown: Record<
    string,
    {
      value: number;
      provider: string;
      collectedAt: string;
    }
  >;
  cabinetCollectedAt: string | null;
  collectedAt: string;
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
  dzen_channel_id: string | null;
  profile_binding_updated_at: string | null;
};

type SnapshotRow = {
  subscriber_count: number | null;
  views: number | null;
  publication_count: number | null;
  engagement_rate_basis_points: number | null;
  captured_at: string;
  completeness: string;
  provider: string;
  data_status: string;
  period_json: string;
  metric_states_json: string;
  realtime_48h_total: number | null;
  monetization_status: string | null;
  income_minor_units: number | null;
  income_currency: string | null;
  audience_status: string | null;
  provenance_json: string;
};

type PrivateImportReceiptRow = {
  payload_sha256: string;
  resource_id: string | null;
};

type PrivateMetricInput = {
  state: MetricState;
  value: number | null;
};

type NormalizedPrivateSnapshot = {
  collectedAt: string;
  status: ChannelDataStatus;
  period: {
    kind: "realtime";
    hours: 48;
    from: string | null;
    to: string | null;
  };
  subscribers: PrivateMetricInput;
  publications: PrivateMetricInput;
  realtime48h: {
    state: MetricState;
    total: number | null;
    hours: 48;
  };
  monetization: {
    status: "connected" | "not_connected" | "no_data";
    income: {
      state: MetricState;
      valueMinor: number | null;
      currency: string;
    };
  };
  audience: {
    status: "ready" | "no_data" | "temporarily_unavailable";
  };
  provenance: {
    source: "dzen_studio_visible_ui";
    collectorVersion: string | null;
    page: "overview" | "statistics" | "monetization" | "audience" | "combined";
  };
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
    ["profile_binding_updated_at", "ALTER TABLE projects ADD COLUMN profile_binding_updated_at text;"],
  ];
  const missingColumns = additions
    .filter(([name]) => !existing.has(name))
    .map(([, statement]) => statement);
  if (missingColumns.length > 0) {
    await database.batch(
      missingColumns.map((statement) => database.prepare(statement)),
    );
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
    );
  if (idempotentCreates.length > 0) {
    await database.batch(
      idempotentCreates.map((statement) => database.prepare(statement)),
    );
  }

  const snapshotColumns = await database
    .prepare("PRAGMA table_info(channel_stats_snapshots)")
    .all<{ name: string }>();
  const existingSnapshotColumns = new Set(
    snapshotColumns.results.map((column) => column.name),
  );
  const snapshotAdditions: Array<[string, string]> = [
    ["data_status", "ALTER TABLE channel_stats_snapshots ADD COLUMN data_status text DEFAULT 'ready' NOT NULL;"],
    ["period_json", "ALTER TABLE channel_stats_snapshots ADD COLUMN period_json text DEFAULT '{}' NOT NULL;"],
    ["metric_states_json", "ALTER TABLE channel_stats_snapshots ADD COLUMN metric_states_json text DEFAULT '{}' NOT NULL;"],
    ["realtime_48h_total", "ALTER TABLE channel_stats_snapshots ADD COLUMN realtime_48h_total integer;"],
    ["monetization_status", "ALTER TABLE channel_stats_snapshots ADD COLUMN monetization_status text;"],
    ["income_minor_units", "ALTER TABLE channel_stats_snapshots ADD COLUMN income_minor_units integer;"],
    ["income_currency", "ALTER TABLE channel_stats_snapshots ADD COLUMN income_currency text;"],
    ["audience_status", "ALTER TABLE channel_stats_snapshots ADD COLUMN audience_status text;"],
  ];
  const missingSnapshotColumns = snapshotAdditions
    .filter(([name]) => !existingSnapshotColumns.has(name))
    .map(([, statement]) => statement);
  if (missingSnapshotColumns.length > 0) {
    await database.batch(
      missingSnapshotColumns.map((statement) => database.prepare(statement)),
    );
  }

  const privateCreates = privateStatsMigration
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => /^CREATE (?:TABLE|UNIQUE INDEX|INDEX) /u.test(statement))
    .map((statement) =>
      statement
        .replace(/^CREATE TABLE `/u, "CREATE TABLE IF NOT EXISTS `")
        .replace(/^CREATE UNIQUE INDEX `/u, "CREATE UNIQUE INDEX IF NOT EXISTS `")
        .replace(/^CREATE INDEX `/u, "CREATE INDEX IF NOT EXISTS `")
        .replace(/\s+/gu, " "),
    );
  if (privateCreates.length > 0) {
    await database.batch(
      privateCreates.map((statement) => database.prepare(statement)),
    );
  }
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

export function getPrivateStatsPayloadLimit() {
  return PRIVATE_PAYLOAD_MAX_BYTES;
}

export async function authorizePrivateStatsRequest(request: Request) {
  const configuredSecret = env.KANAL_AI_STATS_IMPORT_SECRET;
  if (typeof configuredSecret !== "string" || configuredSecret.length < 16) {
    throw new HistoryApiError(
      "Private statistics import is not configured.",
      503,
      "private_stats_import_not_configured",
    );
  }
  const presentedSecret = request.headers.get("x-kanal-stats-secret");
  if (
    typeof presentedSecret !== "string" ||
    presentedSecret.length > 1_024 ||
    !(await constantTimeTextEqual(configuredSecret, presentedSecret))
  ) {
    throw new HistoryApiError(
      "Private statistics import authorization failed.",
      401,
      "private_stats_unauthorized",
    );
  }
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (
    idempotencyKey.length < 8 ||
    idempotencyKey.length > 128 ||
    !/^[\w.:/-]+$/u.test(idempotencyKey)
  ) {
    throw new HistoryApiError(
      "A valid Idempotency-Key header is required.",
      400,
      "invalid_idempotency_key",
    );
  }
  return idempotencyKey;
}

export async function bindPrivateStatsProfile(
  projectIdInput: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
) {
  await ensureChannelStatsSchema();
  const projectId = validateChannelId(projectIdInput);
  assertOnlyKeys(input, ["profileId", "dzenChannelId", "kanalChannelId"]);
  const kanalChannelId = normalizeBoundedIdentifier(
    input.kanalChannelId,
    "kanalChannelId",
    100,
  );
  if (kanalChannelId !== projectId) {
    throw new HistoryApiError(
      "The route channel and kanalChannelId do not match.",
      409,
      "kanal_channel_binding_mismatch",
    );
  }
  const profileId = normalizeBoundedIdentifier(input.profileId, "profileId", 200);
  const dzenChannelId = normalizeBoundedIdentifier(
    input.dzenChannelId,
    "dzenChannelId",
    300,
  );
  const normalizedPayload = { profileId, dzenChannelId, kanalChannelId };
  const payloadSha256 = await sha256Hex(canonicalJson(normalizedPayload));
  const keyHash = await sha256Hex(idempotencyKey);
  const database = getD1();
  const project = await database
    .prepare(
      `SELECT id, dzen_channel_id, proteus_profile_id
       FROM projects WHERE id = ? AND channel_url IS NOT NULL LIMIT 1`,
    )
    .bind(projectId)
    .first<{
      id: string;
      dzen_channel_id: string | null;
      proteus_profile_id: string | null;
    }>();
  if (!project) {
    throw new HistoryApiError("Канал не найден.", 404, "channel_not_found");
  }
  assertDzenBinding(project.dzen_channel_id, dzenChannelId);
  if (project.proteus_profile_id && project.proteus_profile_id !== profileId) {
    throw new HistoryApiError(
      "Channel is already bound to a different browser profile.",
      409,
      "profile_binding_conflict",
    );
  }
  const existingReceipt = await findPrivateImportReceipt(
    projectId,
    "profile_binding",
    keyHash,
  );
  if (existingReceipt) {
    assertIdempotentPayload(existingReceipt, payloadSha256);
    return privateOperationResponse(await getChannelEnvelope(projectId), true);
  }

  const now = new Date().toISOString();
  const receiptId = await privateReceiptId(
    projectId,
    "profile_binding",
    keyHash,
  );
  try {
    await database.batch([
      database
        .prepare(
          `INSERT INTO channel_private_import_receipts (
            id, project_id, operation, idempotency_key_hash, payload_sha256,
            resource_id, created_at
          ) VALUES (?, ?, 'profile_binding', ?, ?, NULL, ?)`,
        )
        .bind(receiptId, projectId, keyHash, payloadSha256, now),
      database
        .prepare(
          `UPDATE projects SET proteus_profile_id = ?, stats_provider = ?,
            status = 'connection_required', sync_status = 'connection_required',
            sync_message = ?, profile_binding_updated_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          profileId,
          PROTEUS_PROVIDER,
          "Профиль браузера привязан. Ожидается первый безопасный снимок статистики кабинета.",
          now,
          now,
          projectId,
        ),
    ]);
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const racedReceipt = await findPrivateImportReceipt(
      projectId,
      "profile_binding",
      keyHash,
    );
    if (!racedReceipt) throw error;
    assertIdempotentPayload(racedReceipt, payloadSha256);
    return privateOperationResponse(await getChannelEnvelope(projectId), true);
  }
  return privateOperationResponse(await getChannelEnvelope(projectId), false);
}

export async function importPrivateStatsSnapshot(
  projectIdInput: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
) {
  await ensureChannelStatsSchema();
  const projectId = validateChannelId(projectIdInput);
  assertOnlyKeys(input, [
    "profileId",
    "dzenChannelId",
    "kanalChannelId",
    "snapshot",
  ]);
  const kanalChannelId = normalizeBoundedIdentifier(
    input.kanalChannelId,
    "kanalChannelId",
    100,
  );
  if (kanalChannelId !== projectId) {
    throw new HistoryApiError(
      "The route channel and kanalChannelId do not match.",
      409,
      "kanal_channel_binding_mismatch",
    );
  }
  const profileId = normalizeBoundedIdentifier(input.profileId, "profileId", 200);
  const dzenChannelId = normalizeBoundedIdentifier(
    input.dzenChannelId,
    "dzenChannelId",
    300,
  );
  const snapshot = normalizePrivateSnapshot(input.snapshot);
  const normalizedPayload = {
    profileId,
    dzenChannelId,
    kanalChannelId,
    snapshot,
  };
  const payloadSha256 = await sha256Hex(canonicalJson(normalizedPayload));
  const keyHash = await sha256Hex(idempotencyKey);
  const database = getD1();
  const project = await database
    .prepare(
      `SELECT id, dzen_channel_id, proteus_profile_id
       FROM projects WHERE id = ? AND channel_url IS NOT NULL LIMIT 1`,
    )
    .bind(projectId)
    .first<{
      id: string;
      dzen_channel_id: string | null;
      proteus_profile_id: string | null;
    }>();
  if (!project) {
    throw new HistoryApiError("Канал не найден.", 404, "channel_not_found");
  }
  assertDzenBinding(project.dzen_channel_id, dzenChannelId);
  if (!project.proteus_profile_id) {
    throw new HistoryApiError(
      "Bind the browser profile before importing private statistics.",
      409,
      "profile_binding_required",
    );
  }
  if (project.proteus_profile_id !== profileId) {
    throw new HistoryApiError(
      "The snapshot profile does not match the channel binding.",
      409,
      "profile_binding_mismatch",
    );
  }
  const existingReceipt = await findPrivateImportReceipt(
    projectId,
    "private_snapshot",
    keyHash,
  );
  if (existingReceipt) {
    assertIdempotentPayload(existingReceipt, payloadSha256);
    if (existingReceipt.resource_id?.startsWith("ignored:not_newer:")) {
      throw privateSnapshotNotNewer(
        snapshot.collectedAt,
        existingReceipt.resource_id.slice("ignored:not_newer:".length),
      );
    }
    return privateOperationResponse(await getChannelEnvelope(projectId), true);
  }

  const receiptId = await privateReceiptId(
    projectId,
    "private_snapshot",
    keyHash,
  );
  const snapshotId = `channel-private-${receiptId.slice(-48)}`;
  const now = new Date().toISOString();
  const latestPrivate = await database
    .prepare(
      `SELECT captured_at FROM channel_stats_snapshots
       WHERE project_id = ? AND provider = ?
       ORDER BY captured_at DESC, id DESC LIMIT 1`,
    )
    .bind(projectId, PROTEUS_PROVIDER)
    .first<{ captured_at: string }>();
  if (
    latestPrivate &&
    Date.parse(snapshot.collectedAt) <= Date.parse(latestPrivate.captured_at)
  ) {
    await storeIgnoredPrivateReceipt({
      receiptId,
      projectId,
      keyHash,
      payloadSha256,
      latestCollectedAt: latestPrivate.captured_at,
      createdAt: now,
    });
    throw privateSnapshotNotNewer(
      snapshot.collectedAt,
      latestPrivate.captured_at,
    );
  }
  const projectStatus: ChannelStatus =
    snapshot.status === "ready"
      ? "connected"
      : snapshot.status;
  const message = privateSnapshotStatusMessage(snapshot.status);
  const metricStates = {
    subscribers: snapshot.subscribers.state,
    publications: snapshot.publications.state,
    views: snapshot.realtime48h.state,
    realtime48h: snapshot.realtime48h.state,
    income: snapshot.monetization.income.state,
  };
  const provenance = {
    source: snapshot.provenance.source,
    page: snapshot.provenance.page,
    collectorVersion: snapshot.provenance.collectorVersion,
    profileBinding: "verified",
    transport: "server_secret",
    payloadSha256,
  };
  const isSuccessful = snapshot.status === "ready" || snapshot.status === "stale";
  let snapshotInserted = false;
  try {
    const persistenceResults = await database.batch([
      database
        .prepare(
          `INSERT INTO channel_private_import_receipts (
            id, project_id, operation, idempotency_key_hash, payload_sha256,
            resource_id, created_at
          ) VALUES (?, ?, 'private_snapshot', ?, ?, ?, ?)`,
        )
        .bind(
          receiptId,
          projectId,
          keyHash,
          payloadSha256,
          snapshotId,
          now,
        ),
      database
        .prepare(
          `INSERT INTO channel_stats_snapshots (
            id, project_id, sync_run_id, provider, completeness, subscriber_count,
            views, publication_count, engagement_rate_basis_points, captured_at,
            source_updated_at, provenance_json, raw_json, data_status, period_json,
            metric_states_json, realtime_48h_total, monetization_status,
            income_minor_units, income_currency, audience_status
          ) SELECT
            ?, ?, NULL, ?, 'complete', ?, ?, ?, NULL, ?, ?, ?, '{}', ?, ?, ?, ?,
            ?, ?, ?, ?
          WHERE NOT EXISTS (
            SELECT 1 FROM channel_stats_snapshots
            WHERE project_id = ? AND provider = ? AND captured_at >= ?
          )`,
        )
        .bind(
          snapshotId,
          projectId,
          PROTEUS_PROVIDER,
          snapshot.subscribers.value,
          snapshot.realtime48h.total,
          snapshot.publications.value,
          snapshot.collectedAt,
          snapshot.period.to,
          JSON.stringify(provenance),
          snapshot.status,
          JSON.stringify(snapshot.period),
          JSON.stringify(metricStates),
          snapshot.realtime48h.total,
          snapshot.monetization.status,
          snapshot.monetization.income.valueMinor,
          snapshot.monetization.income.currency,
          snapshot.audience.status,
          projectId,
          PROTEUS_PROVIDER,
          snapshot.collectedAt,
        ),
      database
        .prepare(
          `UPDATE projects SET status = ?, stats_provider = ?,
            sync_status = ?, sync_message = ?, last_sync_finished_at = ?,
            last_sync_success_at = CASE WHEN ? = 1 THEN ? ELSE last_sync_success_at END,
            last_sync_error = ?, updated_at = ?
           WHERE id = ?
             AND EXISTS (
               SELECT 1 FROM channel_stats_snapshots WHERE id = ?
             )
             AND NOT EXISTS (
               SELECT 1 FROM channel_stats_snapshots
               WHERE project_id = ? AND provider = ? AND captured_at > ?
             )`,
        )
        .bind(
          projectStatus,
          PROTEUS_PROVIDER,
          snapshot.status,
          message,
          now,
          isSuccessful ? 1 : 0,
          snapshot.collectedAt,
          snapshot.status === "error" ? message : null,
          now,
          projectId,
          snapshotId,
          projectId,
          PROTEUS_PROVIDER,
          snapshot.collectedAt,
        ),
    ]);
    snapshotInserted = Boolean(persistenceResults[1]?.meta.changes);
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const racedReceipt = await findPrivateImportReceipt(
      projectId,
      "private_snapshot",
      keyHash,
    );
    if (!racedReceipt) throw error;
    assertIdempotentPayload(racedReceipt, payloadSha256);
    return privateOperationResponse(await getChannelEnvelope(projectId), true);
  }
  if (!snapshotInserted) {
    const concurrentLatest = await database
      .prepare(
        `SELECT captured_at FROM channel_stats_snapshots
         WHERE project_id = ? AND provider = ?
         ORDER BY captured_at DESC, id DESC LIMIT 1`,
      )
      .bind(projectId, PROTEUS_PROVIDER)
      .first<{ captured_at: string }>();
    const latestCollectedAt =
      concurrentLatest?.captured_at ?? snapshot.collectedAt;
    await database
      .prepare(
        `UPDATE channel_private_import_receipts
         SET resource_id = ? WHERE id = ?`,
      )
      .bind(`ignored:not_newer:${latestCollectedAt}`, receiptId)
      .run();
    throw privateSnapshotNotNewer(snapshot.collectedAt, latestCollectedAt);
  }
  return privateOperationResponse(await getChannelEnvelope(projectId), false);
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
      `SELECT ${snapshotSelectSql()}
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
    latestSnapshot: mergeSnapshotRows(result.results),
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
      `SELECT id, name, channel_url, proteus_profile_id, status, sync_status
       FROM projects WHERE id = ? AND channel_url IS NOT NULL LIMIT 1`,
    )
    .bind(projectId)
    .first<{
      id: string;
      name: string;
      channel_url: string;
      proteus_profile_id: string | null;
      status: string;
      sync_status: string;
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
        `UPDATE projects SET
          status = CASE WHEN proteus_profile_id IS NULL THEN 'syncing' ELSE status END,
          sync_status = CASE WHEN proteus_profile_id IS NULL THEN 'syncing' ELSE sync_status END,
          sync_message = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE sync_message END,
          last_sync_started_at = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_started_at END,
          last_sync_error = CASE WHEN proteus_profile_id IS NULL THEN NULL ELSE last_sync_error END,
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
  const hasPrivateSnapshot = Boolean(
    await database
      .prepare(
        `SELECT 1 AS present FROM channel_stats_snapshots
         WHERE project_id = ? AND provider = ? LIMIT 1`,
      )
      .bind(projectId, PROTEUS_PROVIDER)
      .first<{ present: number }>(),
  );
  const finalStatus: ChannelStatus =
    hasPrivateSnapshot
      ? normalizeChannelStatus(project.status)
      : result.outcome === "error"
        ? "error"
        : "connection_required";
  const syncStatus: ChannelSyncStatus =
    hasPrivateSnapshot
      ? normalizeSyncStatus(project.sync_status)
      : result.outcome === "error"
        ? "error"
        : "connection_required";
  const privateMessage = privateResult.message;
  const message =
    hasPrivateSnapshot
      ? `${result.message} Последние кабинетные показатели сохранены отдельно.`
      : result.outcome === "error"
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
          avatar_url = COALESCE(?, avatar_url),
          status = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE status END,
          stats_provider = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE ? END,
          sync_status = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE sync_status END,
          sync_message = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE sync_message END,
          last_sync_finished_at = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_finished_at END,
          last_sync_success_at = CASE
            WHEN proteus_profile_id IS NULL AND ? = 1 THEN ?
            ELSE last_sync_success_at
          END,
          next_sync_at = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE next_sync_at END,
          last_sync_error = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_error END,
          updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        preferredName,
        preferredUrl,
        preferredExternalId,
        result.avatarUrl,
        finalStatus,
        PUBLIC_PROVIDER,
        PROTEUS_PROVIDER,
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
            `UPDATE projects SET
              status = CASE WHEN proteus_profile_id IS NULL THEN 'error' ELSE status END,
              sync_status = CASE WHEN proteus_profile_id IS NULL THEN 'error' ELSE sync_status END,
              sync_message = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE sync_message END,
              last_sync_finished_at = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_finished_at END,
              last_sync_error = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_error END,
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
            `UPDATE projects SET
              status = CASE WHEN proteus_profile_id IS NULL THEN 'error' ELSE status END,
              sync_status = CASE WHEN proteus_profile_id IS NULL THEN 'error' ELSE sync_status END,
              sync_message = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE sync_message END,
              last_sync_finished_at = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_finished_at END,
              last_sync_error = CASE WHEN proteus_profile_id IS NULL THEN ? ELSE last_sync_error END,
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
                 p.proteus_profile_id, p.dzen_channel_id,
                 p.profile_binding_updated_at
          FROM projects p`;
}

async function envelopeFromRow(row: ProjectChannelRow): Promise<ChannelEnvelope> {
  const recent = await getD1()
    .prepare(
      `SELECT ${snapshotSelectSql()}
       FROM channel_stats_snapshots
       WHERE project_id = ?
       ORDER BY captured_at DESC, id DESC
       LIMIT 100`,
    )
    .bind(row.id)
    .all<SnapshotRow>();
  const latest = mergeSnapshotRows(recent.results);
  const hasPrivateSnapshot = recent.results.some(
    (snapshot) => snapshot.provider === PROTEUS_PROVIDER,
  );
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
      dzenChannelId:
        row.dzen_channel_id ?? extractDzenExternalId(row.channel_url),
    },
    sync: {
      status: normalizeSyncStatus(row.sync_status),
      provider: row.stats_provider,
      profileBound: Boolean(row.proteus_profile_id),
      privateConnectionAvailable:
        Boolean(row.proteus_profile_id) &&
        hasPrivateSnapshot &&
        row.sync_status !== "connection_required",
      message: row.sync_message,
      startedAt: row.last_sync_started_at,
      finishedAt: row.last_sync_finished_at,
      lastSuccessAt: row.last_sync_success_at,
      nextSyncAt: row.next_sync_at,
    },
    latestSnapshot: latest,
  };
}

function snapshotFromRow(row: SnapshotRow): ChannelStatsSnapshot {
  const metricStates = parseMetricStates(row.metric_states_json);
  return {
    subscribers: nullableInteger(row.subscriber_count),
    views: nullableInteger(row.views),
    publications: nullableInteger(row.publication_count),
    engagementRate:
      row.engagement_rate_basis_points === null
        ? null
        : Number(row.engagement_rate_basis_points) / 100,
    realtime48hTotal: nullableInteger(row.realtime_48h_total),
    monetization: {
      status: normalizeMonetizationStatus(row.monetization_status),
      incomeMinorUnits: nullableInteger(row.income_minor_units),
      currency: normalizeCurrency(row.income_currency),
    },
    audienceStatus: normalizeAudienceStatus(row.audience_status),
    dataStatus: normalizeDataStatus(row.data_status),
    period: parseJsonRecord(row.period_json),
    metricStates,
    provenance: parseJsonRecord(row.provenance_json),
    fieldFreshness: {},
    lastKnown: {},
    cabinetCollectedAt:
      row.provider === PROTEUS_PROVIDER ? row.captured_at : null,
    collectedAt: row.captured_at,
    capturedAt: row.captured_at,
    completeness: row.completeness === "complete" ? "complete" : "partial",
    provider: row.provider,
  };
}

function snapshotSelectSql() {
  return `subscriber_count, views, publication_count,
          engagement_rate_basis_points, captured_at, completeness, provider,
          data_status, period_json, metric_states_json, realtime_48h_total,
          monetization_status, income_minor_units, income_currency,
          audience_status, provenance_json`;
}

function mergeSnapshotRows(rows: SnapshotRow[]): ChannelStatsSnapshot | null {
  if (rows.length === 0) return null;
  const sortedRows = [...rows].sort(
    (left, right) =>
      Date.parse(right.captured_at) - Date.parse(left.captured_at),
  );
  const snapshots = sortedRows.map(snapshotFromRow);
  const newest = snapshots[0];
  const privateSnapshots = snapshots.filter(
    (snapshot) => snapshot.provider === PROTEUS_PROVIDER,
  );
  const newestPrivate = privateSnapshots[0] ?? null;
  const merged: ChannelStatsSnapshot = {
    ...newest,
    subscribers: null,
    views: null,
    publications: null,
    engagementRate: null,
    realtime48hTotal: null,
    metricStates: {},
    provenance: { merged: true, fields: {} },
    fieldFreshness: {},
    lastKnown: {},
    cabinetCollectedAt: newestPrivate?.collectedAt ?? null,
    dataStatus: newestPrivate?.dataStatus ?? newest.dataStatus,
    period: newestPrivate?.period ?? newest.period,
    completeness: newestPrivate?.completeness ?? newest.completeness,
  };
  const providers = new Set<string>();
  const numericFields: Array<{
    field:
      | "subscribers"
      | "views"
      | "publications"
      | "engagementRate"
      | "realtime48hTotal";
    stateKey: string;
    privateOnly: boolean;
  }> = [
    { field: "subscribers", stateKey: "subscribers", privateOnly: false },
    { field: "views", stateKey: "views", privateOnly: true },
    { field: "publications", stateKey: "publications", privateOnly: true },
    { field: "engagementRate", stateKey: "engagementRate", privateOnly: true },
    {
      field: "realtime48hTotal",
      stateKey: "realtime48h",
      privateOnly: true,
    },
  ];
  for (const descriptor of numericFields) {
    const candidates = descriptor.privateOnly ? privateSnapshots : snapshots;
    const sourceIndex = candidates.findIndex(
      (snapshot) =>
        snapshot.metricStates[descriptor.stateKey] !== undefined ||
        snapshot[descriptor.field] !== null,
    );
    if (sourceIndex < 0) continue;
    const source = candidates[sourceIndex];
    const state =
      source.metricStates[descriptor.stateKey] ??
      (source[descriptor.field] !== null ? "value" : "no_data");
    merged.metricStates[descriptor.stateKey] = state;
    merged.fieldFreshness[descriptor.field] = {
      state,
      provider: source.provider,
      collectedAt: source.collectedAt,
      authoritative:
        descriptor.privateOnly
          ? source.provider === PROTEUS_PROVIDER
          : true,
    };
    providers.add(source.provider);
    if (state === "value" && source[descriptor.field] !== null) {
      merged[descriptor.field] = source[descriptor.field] as never;
      continue;
    }
    merged[descriptor.field] = null as never;
    const lastKnown = candidates
      .slice(sourceIndex + 1)
      .find(
        (snapshot) =>
          (snapshot.metricStates[descriptor.stateKey] ?? "value") === "value" &&
          snapshot[descriptor.field] !== null,
      );
    if (lastKnown) {
      merged.lastKnown[descriptor.field] = {
        value: lastKnown[descriptor.field] as number,
        provider: lastKnown.provider,
        collectedAt: lastKnown.collectedAt,
      };
    }
  }

  const monetizationIndex = sortedRows.findIndex(
    (row) =>
      row.provider === PROTEUS_PROVIDER &&
      row.monetization_status !== null,
  );
  if (monetizationIndex >= 0) {
    const monetizationSnapshot = snapshotFromRow(sortedRows[monetizationIndex]);
    merged.monetization = monetizationSnapshot.monetization;
    merged.metricStates.income =
      monetizationSnapshot.metricStates.income ?? "no_data";
    merged.fieldFreshness.monetization = {
      state: merged.monetization.status,
      provider: monetizationSnapshot.provider,
      collectedAt: monetizationSnapshot.collectedAt,
      authoritative: true,
    };
    merged.fieldFreshness.income = {
      state: merged.metricStates.income,
      provider: monetizationSnapshot.provider,
      collectedAt: monetizationSnapshot.collectedAt,
      authoritative: true,
    };
    if (
      merged.monetization.status !== "connected" ||
      merged.metricStates.income !== "value"
    ) {
      merged.monetization = {
        ...merged.monetization,
        incomeMinorUnits: null,
      };
      const lastKnownIncome = privateSnapshots
        .filter(
          (snapshot) =>
            Date.parse(snapshot.collectedAt) <
            Date.parse(monetizationSnapshot.collectedAt),
        )
        .find(
          (snapshot) =>
            snapshot.metricStates.income === "value" &&
            snapshot.monetization.incomeMinorUnits !== null,
        );
      if (lastKnownIncome?.monetization.incomeMinorUnits !== null &&
          lastKnownIncome?.monetization.incomeMinorUnits !== undefined) {
        merged.lastKnown.income = {
          value: lastKnownIncome.monetization.incomeMinorUnits,
          provider: lastKnownIncome.provider,
          collectedAt: lastKnownIncome.collectedAt,
        };
      }
    }
    providers.add(monetizationSnapshot.provider);
  }
  const audienceIndex = sortedRows.findIndex(
    (row) =>
      row.provider === PROTEUS_PROVIDER &&
      row.audience_status !== null,
  );
  if (audienceIndex >= 0) {
    const audienceSnapshot = snapshotFromRow(sortedRows[audienceIndex]);
    merged.audienceStatus = audienceSnapshot.audienceStatus;
    providers.add(audienceSnapshot.provider);
    merged.fieldFreshness.audience = {
      state: audienceSnapshot.audienceStatus ?? "no_data",
      provider: audienceSnapshot.provider,
      collectedAt: audienceSnapshot.collectedAt,
      authoritative: true,
    };
  }
  merged.provider =
    providers.size > 1 ? "merged" : providers.values().next().value ?? newest.provider;
  merged.provenance = {
    merged: providers.size > 1,
    fields: merged.fieldFreshness,
  };
  return merged;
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

function normalizePrivateSnapshot(input: unknown): NormalizedPrivateSnapshot {
  const value = asRecord(input, "snapshot");
  assertOnlyKeys(value, [
    "collectedAt",
    "status",
    "period",
    "subscribers",
    "publications",
    "realtime48h",
    "monetization",
    "audience",
    "provenance",
  ]);
  const status = normalizeRequiredEnum(
    value.status,
    "snapshot.status",
    ["ready", "stale", "temporarily_unavailable", "connection_required", "error"] as const,
  );
  const periodValue = asRecord(value.period, "snapshot.period");
  assertOnlyKeys(periodValue, ["kind", "hours", "from", "to"]);
  if (periodValue.kind !== "realtime" || periodValue.hours !== 48) {
    throw invalidPrivatePayload(
      "snapshot.period",
      "The private statistics period must be realtime/48 hours.",
    );
  }
  const realtimeValue = asRecord(value.realtime48h, "snapshot.realtime48h");
  assertOnlyKeys(realtimeValue, ["state", "total", "hours"]);
  if (realtimeValue.hours !== 48) {
    throw invalidPrivatePayload(
      "snapshot.realtime48h.hours",
      "realtime48h.hours must equal 48.",
    );
  }
  const realtimeState = normalizeMetricState(
    realtimeValue.state,
    "snapshot.realtime48h.state",
  );
  const realtimeTotal = normalizeMetricNumber(
    realtimeState,
    realtimeValue.total,
    "snapshot.realtime48h.total",
  );
  const monetizationValue = asRecord(
    value.monetization,
    "snapshot.monetization",
  );
  assertOnlyKeys(monetizationValue, ["status", "income"]);
  const monetizationStatus = normalizeRequiredEnum(
    monetizationValue.status,
    "snapshot.monetization.status",
    ["connected", "not_connected", "no_data"] as const,
  );
  const incomeValue = asRecord(
    monetizationValue.income,
    "snapshot.monetization.income",
  );
  assertOnlyKeys(incomeValue, ["state", "valueMinor", "currency"]);
  const incomeState = normalizeMetricState(
    incomeValue.state,
    "snapshot.monetization.income.state",
  );
  const incomeMinor = normalizeMetricNumber(
    incomeState,
    incomeValue.valueMinor,
    "snapshot.monetization.income.valueMinor",
  );
  if (monetizationStatus !== "connected" && incomeMinor !== null) {
    throw invalidPrivatePayload(
      "snapshot.monetization.income",
      "Income must be unavailable while monetization is not connected.",
    );
  }
  const currency =
    typeof incomeValue.currency === "string" &&
    /^[A-Z]{3}$/u.test(incomeValue.currency)
      ? incomeValue.currency
      : null;
  if (!currency) {
    throw invalidPrivatePayload(
      "snapshot.monetization.income.currency",
      "Income currency must be a three-letter uppercase code.",
    );
  }
  const audienceValue = asRecord(value.audience, "snapshot.audience");
  assertOnlyKeys(audienceValue, ["status"]);
  const provenanceValue = asRecord(value.provenance, "snapshot.provenance");
  assertOnlyKeys(provenanceValue, ["source", "collectorVersion", "page"]);
  if (provenanceValue.source !== "dzen_studio_visible_ui") {
    throw invalidPrivatePayload(
      "snapshot.provenance.source",
      "Only visible Dzen Studio UI observations are accepted.",
    );
  }
  const collectorVersion = normalizeOptionalBoundedText(
    provenanceValue.collectorVersion,
    "snapshot.provenance.collectorVersion",
    80,
  );
  return {
    collectedAt: normalizeIsoDate(value.collectedAt, "snapshot.collectedAt"),
    status,
    period: {
      kind: "realtime",
      hours: 48,
      from: normalizeOptionalIsoDate(periodValue.from, "snapshot.period.from"),
      to: normalizeOptionalIsoDate(periodValue.to, "snapshot.period.to"),
    },
    subscribers: normalizePrivateMetric(
      value.subscribers,
      "snapshot.subscribers",
    ),
    publications: normalizePrivateMetric(
      value.publications,
      "snapshot.publications",
    ),
    realtime48h: {
      state: realtimeState,
      total: realtimeTotal,
      hours: 48,
    },
    monetization: {
      status: monetizationStatus,
      income: {
        state: incomeState,
        valueMinor: incomeMinor,
        currency,
      },
    },
    audience: {
      status: normalizeRequiredEnum(
        audienceValue.status,
        "snapshot.audience.status",
        ["ready", "no_data", "temporarily_unavailable"] as const,
      ),
    },
    provenance: {
      source: "dzen_studio_visible_ui",
      collectorVersion,
      page: normalizeRequiredEnum(
        provenanceValue.page ?? "combined",
        "snapshot.provenance.page",
        ["overview", "statistics", "monetization", "audience", "combined"] as const,
      ),
    },
  };
}

function normalizePrivateMetric(input: unknown, field: string): PrivateMetricInput {
  const value = asRecord(input, field);
  assertOnlyKeys(value, ["state", "value"]);
  const state = normalizeMetricState(value.state, `${field}.state`);
  return {
    state,
    value: normalizeMetricNumber(state, value.value, `${field}.value`),
  };
}

function normalizeMetricState(input: unknown, field: string): MetricState {
  return normalizeRequiredEnum(
    input,
    field,
    ["value", "no_data", "temporarily_unavailable"] as const,
  );
}

function normalizeMetricNumber(
  state: MetricState,
  input: unknown,
  field: string,
) {
  if (state !== "value") {
    if (input !== null) {
      throw invalidPrivatePayload(field, `${field} must be null for state ${state}.`);
    }
    return null;
  }
  if (
    typeof input !== "number" ||
    !Number.isSafeInteger(input) ||
    input < 0 ||
    input > 9_000_000_000_000
  ) {
    throw invalidPrivatePayload(
      field,
      `${field} must be a non-negative safe integer.`,
    );
  }
  return input;
}

function asRecord(input: unknown, field: string): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw invalidPrivatePayload(field, `${field} must be an object.`);
  }
  return input as Record<string, unknown>;
}

function assertOnlyKeys(
  input: Record<string, unknown>,
  allowedKeys: readonly string[],
) {
  const unexpected = Object.keys(input).find((key) => !allowedKeys.includes(key));
  if (unexpected) {
    throw invalidPrivatePayload(
      unexpected,
      `Unexpected private statistics field: ${unexpected}.`,
    );
  }
}

function normalizeRequiredEnum<const T extends readonly string[]>(
  input: unknown,
  field: string,
  values: T,
): T[number] {
  if (typeof input !== "string" || !values.includes(input)) {
    throw invalidPrivatePayload(
      field,
      `${field} must be one of: ${values.join(", ")}.`,
    );
  }
  return input as T[number];
}

function normalizeBoundedIdentifier(input: unknown, field: string, max: number) {
  if (
    typeof input !== "string" ||
    input.length < 1 ||
    input.length > max ||
    !/^[\p{Letter}\p{Number}._:/-]+$/u.test(input)
  ) {
    throw invalidPrivatePayload(field, `${field} is invalid.`);
  }
  return input;
}

function normalizeOptionalBoundedText(
  input: unknown,
  field: string,
  max: number,
) {
  if (input === undefined || input === null || input === "") return null;
  if (typeof input !== "string" || input.length > max || /[\u0000-\u001f]/u.test(input)) {
    throw invalidPrivatePayload(field, `${field} is invalid.`);
  }
  return input;
}

function normalizeIsoDate(input: unknown, field: string) {
  if (typeof input !== "string" || input.length > 40) {
    throw invalidPrivatePayload(field, `${field} must be an ISO timestamp.`);
  }
  const time = Date.parse(input);
  if (!Number.isFinite(time) || time > Date.now() + 5 * 60 * 1_000) {
    throw invalidPrivatePayload(field, `${field} must be a valid, non-future timestamp.`);
  }
  return new Date(time).toISOString();
}

function normalizeOptionalIsoDate(input: unknown, field: string) {
  if (input === undefined || input === null || input === "") return null;
  return normalizeIsoDate(input, field);
}

function invalidPrivatePayload(field: string, message: string) {
  return new HistoryApiError(message, 400, "invalid_private_stats_payload", {
    field,
  });
}

function assertDzenBinding(expected: string | null, actual: string) {
  if (!expected || expected !== actual) {
    throw new HistoryApiError(
      "The Dzen channel identifier does not match the managed channel.",
      409,
      "dzen_channel_binding_mismatch",
    );
  }
}

async function findPrivateImportReceipt(
  projectId: string,
  operation: "profile_binding" | "private_snapshot",
  keyHash: string,
) {
  return getD1()
    .prepare(
      `SELECT payload_sha256, resource_id
       FROM channel_private_import_receipts
       WHERE project_id = ? AND operation = ? AND idempotency_key_hash = ?
       LIMIT 1`,
    )
    .bind(projectId, operation, keyHash)
    .first<PrivateImportReceiptRow>();
}

async function storeIgnoredPrivateReceipt(input: {
  receiptId: string;
  projectId: string;
  keyHash: string;
  payloadSha256: string;
  latestCollectedAt: string;
  createdAt: string;
}) {
  try {
    await getD1()
      .prepare(
        `INSERT INTO channel_private_import_receipts (
          id, project_id, operation, idempotency_key_hash, payload_sha256,
          resource_id, created_at
        ) VALUES (?, ?, 'private_snapshot', ?, ?, ?, ?)`,
      )
      .bind(
        input.receiptId,
        input.projectId,
        input.keyHash,
        input.payloadSha256,
        `ignored:not_newer:${input.latestCollectedAt}`,
        input.createdAt,
      )
      .run();
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const existing = await findPrivateImportReceipt(
      input.projectId,
      "private_snapshot",
      input.keyHash,
    );
    if (!existing) throw error;
    assertIdempotentPayload(existing, input.payloadSha256);
  }
}

function privateSnapshotNotNewer(
  incomingCollectedAt: string,
  latestCollectedAt: string,
) {
  return new HistoryApiError(
    "Private snapshot was ignored because collectedAt is not newer.",
    409,
    "private_snapshot_not_newer",
    { incomingCollectedAt, latestCollectedAt, ignored: true },
  );
}

function assertIdempotentPayload(
  receipt: PrivateImportReceiptRow,
  payloadSha256: string,
) {
  if (receipt.payload_sha256 !== payloadSha256) {
    throw new HistoryApiError(
      "Idempotency-Key was already used with a different payload.",
      409,
      "idempotency_key_reused",
    );
  }
}

async function privateReceiptId(
  projectId: string,
  operation: string,
  keyHash: string,
) {
  return `private-receipt-${await sha256Hex(`${projectId}:${operation}:${keyHash}`)}`;
}

function privateOperationResponse(envelope: ChannelEnvelope, idempotent: boolean) {
  return {
    ...envelope,
    ok: true,
    idempotent,
    profileBinding: {
      bound: envelope.sync.profileBound,
      dzenChannelId: envelope.channel.dzenChannelId,
    },
  };
}

function privateSnapshotStatusMessage(status: ChannelDataStatus) {
  const messages: Record<ChannelDataStatus, string> = {
    ready: "Статистика кабинета Дзен обновлена.",
    stale: "Сохранён снимок кабинета Дзен с пометкой «устарел».",
    temporarily_unavailable:
      "Кабинет временно недоступен; последние известные показатели сохранены.",
    connection_required:
      "Авторизация профиля Дзен требуется снова; последние известные показатели сохранены.",
    error: "Импорт статистики кабинета завершился ошибкой.",
  };
  return messages[status];
}

async function constantTimeTextEqual(expected: string, actual: string) {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(expected)),
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(actual)),
  ]);
  const leftBytes = new Uint8Array(left);
  const rightBytes = new Uint8Array(right);
  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < leftBytes.length; index += 1) {
    difference |= leftBytes[index] ^ rightBytes[index % rightBytes.length];
  }
  return difference === 0;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function parseJsonRecord(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parseMetricStates(value: string): Record<string, MetricState> {
  const parsed = parseJsonRecord(value);
  const result: Record<string, MetricState> = {};
  for (const [key, state] of Object.entries(parsed)) {
    if (
      state === "value" ||
      state === "no_data" ||
      state === "temporarily_unavailable"
    ) {
      result[key] = state;
    }
  }
  return result;
}

function normalizeDataStatus(value: string): ChannelDataStatus {
  if (
    value === "ready" ||
    value === "stale" ||
    value === "temporarily_unavailable" ||
    value === "connection_required" ||
    value === "error"
  ) {
    return value;
  }
  return "error";
}

function normalizeMonetizationStatus(
  value: string | null,
): "connected" | "not_connected" | "no_data" {
  return value === "connected" || value === "not_connected" ? value : "no_data";
}

function normalizeAudienceStatus(
  value: string | null,
): "ready" | "no_data" | "temporarily_unavailable" | null {
  return value === "ready" ||
    value === "no_data" ||
    value === "temporarily_unavailable"
    ? value
    : null;
}

function normalizeCurrency(value: string | null) {
  return value && /^[A-Z]{3}$/u.test(value) ? value : null;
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
    value === "stale" ||
    value === "temporarily_unavailable" ||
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
    value === "stale" ||
    value === "temporarily_unavailable" ||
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
