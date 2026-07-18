import { getD1 } from "../db";
import {
  HistoryApiError,
  ensureHistoryInitialized,
  getProjectEnvelope,
  requiredText,
} from "./history-store";
import { WEEK_MS, channelId, serializeContentPlan } from "./history-seed";
import {
  MEDIEVAL_BRAND,
  MEDIEVAL_CAPTURED_AT,
  MEDIEVAL_CHANNELS,
  MEDIEVAL_PLAN,
  MEDIEVAL_PROJECT_ID,
  MEDIEVAL_RULES,
  MEDIEVAL_SEED_SNAPSHOT_ID,
  MEDIEVAL_SOURCE_LABEL,
  MEDIEVAL_TOPICS,
  getMedievalDictionaryMarkdown,
  getMedievalDictionarySummary,
  getMedievalSeedArticles,
} from "./medieval-seed";

let initializationPromise: Promise<void> | null = null;

export async function ensureMedievalInitialized() {
  await ensureHistoryInitialized();
  if (!initializationPromise) {
    initializationPromise = initializeMedieval().catch((error) => {
      initializationPromise = null;
      throw error;
    });
  }
  await initializationPromise;
}

async function initializeMedieval() {
  const database = getD1();
  const existing = await database
    .prepare("SELECT id FROM projects WHERE id = ? LIMIT 1")
    .bind(MEDIEVAL_PROJECT_ID)
    .first<{ id: string }>();
  if (existing) return;

  const createdAt = MEDIEVAL_CAPTURED_AT;
  const nextRefreshAt = new Date(
    new Date(createdAt).valueOf() + WEEK_MS,
  ).toISOString();
  const articles = getMedievalSeedArticles();
  const dictionarySummary = getMedievalDictionarySummary();
  const dictionaryMarkdown = getMedievalDictionaryMarkdown();
  const sourceChannelCounts = new Map<string, typeof articles>();
  for (const article of articles) {
    const current = sourceChannelCounts.get(article.channelSlug) ?? [];
    current.push(article);
    sourceChannelCounts.set(article.channelSlug, current);
  }

  const statements: D1PreparedStatement[] = [
    database
      .prepare(
        `INSERT OR IGNORE INTO projects (
          id, slug, name, niche, platform, status, filter_min_views,
          analysis_weighting, source_label, proteus_profile_id,
          expected_account, channel_url, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'dzen', 'materials_ready', 1000, 'equal_channel', ?, NULL, NULL, NULL, ?, ?)`,
      )
      .bind(
        MEDIEVAL_PROJECT_ID,
        MEDIEVAL_PROJECT_ID,
        MEDIEVAL_BRAND.name,
        "Средневековье",
        MEDIEVAL_SOURCE_LABEL,
        createdAt,
        createdAt,
      ),
  ];

  // The broad Dzen Guru History catalog is a shared discovery base. Copy it
  // into the project namespace while keeping the 29 reviewed article rows as
  // the only active medieval corpus.
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO channels (
          id, project_id, slug, name, url, catalog_rank, subscriber_count,
          views_30d, source_label, source_updated_at, created_at, updated_at
        )
        SELECT ? || ':channel:' || slug, ?, slug, name, url, catalog_rank,
          subscriber_count, views_30d, source_label, source_updated_at,
          created_at, updated_at
        FROM channels
        WHERE project_id = 'history' AND catalog_rank IS NOT NULL`,
      )
      .bind(MEDIEVAL_PROJECT_ID, MEDIEVAL_PROJECT_ID),
  );

  const channelPayload = MEDIEVAL_CHANNELS.map(([slug, name], index) => ({
    id: channelId(MEDIEVAL_PROJECT_ID, slug),
    projectId: MEDIEVAL_PROJECT_ID,
    slug,
    name,
    url: `https://dzen.ru/${slug}`,
    rank: index + 1,
    sourceLabel: MEDIEVAL_SOURCE_LABEL,
    sourceUpdatedAt: MEDIEVAL_CAPTURED_AT,
    createdAt,
  }));
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO channels (
          id, project_id, slug, name, url, catalog_rank, subscriber_count,
          views_30d, source_label, source_updated_at, created_at, updated_at
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.slug'), json_extract(value, '$.name'),
          json_extract(value, '$.url'), json_extract(value, '$.rank'), NULL, NULL,
          json_extract(value, '$.sourceLabel'), json_extract(value, '$.sourceUpdatedAt'),
          json_extract(value, '$.createdAt'), json_extract(value, '$.createdAt')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(channelPayload)),
  );

  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO competitor_snapshots (
          id, project_id, version, source_label, fetched_at, next_refresh_at,
          status, is_successful, article_count, qualified_count,
          analyzed_channel_count, base_snapshot_id, last_error, metadata_json, created_at
        ) VALUES (?, ?, 1, ?, ?, ?, 'success', 1, ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .bind(
        MEDIEVAL_SEED_SNAPSHOT_ID,
        MEDIEVAL_PROJECT_ID,
        MEDIEVAL_SOURCE_LABEL,
        MEDIEVAL_CAPTURED_AT,
        nextRefreshAt,
        articles.length,
        articles.length,
        sourceChannelCounts.size,
        JSON.stringify({
          provider: "Dzen Guru",
          selectionMethod: "manual medieval taxonomy over two 90-day Dzen Guru exports",
          sourceCorpusArticles: 1580,
          sourceArticlesAboveThreshold: 369,
          derivedSeedRows: articles.length,
          minimumViews: 1000,
          corpusWindowDays: 90,
          catalogChannels: MEDIEVAL_CHANNELS.length,
          analyzedChannels: sourceChannelCounts.size,
          potentialScore: 54,
          estimatedIncomeRub: 154000,
          monthlyGrowthRate: 0,
          nicheCaveat:
            "Оценка 54 и доход относятся к широкой категории «История» Dzen Guru; для подниши «Средневековье» это ориентир, а не прогноз.",
          nicheDecision:
            "Канал фокусируется на повседневности, технологиях, войнах и мифах Средневековья. Каждый материал отвечает на один конкретный вопрос и отделяет установленный факт от версии.",
          refreshPolicy:
            "weekly authorized Dzen Guru import; incomplete refreshes never replace the active snapshot",
        }),
        createdAt,
      ),
  );

  const snapshotChannelPayload = [...sourceChannelCounts.entries()].map(
    ([slug, channelArticles]) => {
      const sortedViews = channelArticles
        .map((article) => article.views)
        .sort((left, right) => left - right);
      const totalViews = sortedViews.reduce((sum, value) => sum + value, 0);
      return {
        id: `${MEDIEVAL_SEED_SNAPSHOT_ID}:channel:${slug}`,
        snapshotId: MEDIEVAL_SEED_SNAPSHOT_ID,
        channelId: channelId(MEDIEVAL_PROJECT_ID, slug),
        articleCount: channelArticles.length,
        averageViews: Math.round(totalViews / channelArticles.length),
        medianViews: percentile(sortedViews, 0.5),
        qualifiedCount: channelArticles.length,
        maxViews: sortedViews.at(-1) ?? 0,
        fetchedAt: MEDIEVAL_CAPTURED_AT,
      };
    },
  );
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO snapshot_channels (
          id, snapshot_id, channel_id, article_count, average_views, median_views,
          qualified_count, max_views, subscriber_count, views_30d, fetched_at, status, error
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.snapshotId'),
          json_extract(value, '$.channelId'), json_extract(value, '$.articleCount'),
          json_extract(value, '$.averageViews'), json_extract(value, '$.medianViews'),
          json_extract(value, '$.qualifiedCount'), json_extract(value, '$.maxViews'),
          NULL, NULL, json_extract(value, '$.fetchedAt'), 'success', NULL
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(snapshotChannelPayload)),
  );

  const topicPayload = MEDIEVAL_TOPICS.map((topic, index) => {
    const matching = articles.filter((article) => article.topicKey === topic.key);
    const totalViews = matching.reduce((sum, article) => sum + article.views, 0);
    return {
      id: `${MEDIEVAL_SEED_SNAPSHOT_ID}:topic:${topic.key}`,
      projectId: MEDIEVAL_PROJECT_ID,
      snapshotId: MEDIEVAL_SEED_SNAPSHOT_ID,
      key: topic.key,
      label: topic.label,
      articleCount: matching.length,
      qualifiedCount: matching.length,
      totalViews,
      averageViews: matching.length ? Math.round(totalViews / matching.length) : 0,
      maxViews: matching.reduce((maximum, article) => Math.max(maximum, article.views), 0),
      sortOrder: index + 1,
      keywordsJson: JSON.stringify(topic.keywords),
    };
  }).filter((topic) => topic.articleCount > 0);
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO topic_clusters (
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
      .bind(JSON.stringify(topicPayload)),
  );

  const articlePayload = articles.map((article) => ({
    ...article,
    projectId: MEDIEVAL_PROJECT_ID,
    snapshotId: MEDIEVAL_SEED_SNAPSHOT_ID,
    sourceLabel: MEDIEVAL_SOURCE_LABEL,
    createdAt,
  }));
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO articles (
          id, project_id, snapshot_id, channel_id, external_id, title, url, views,
          published_at, source_label, created_at
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.snapshotId'), json_extract(value, '$.channelId'),
          json_extract(value, '$.externalId'), json_extract(value, '$.title'),
          json_extract(value, '$.url'), json_extract(value, '$.views'), NULL,
          json_extract(value, '$.sourceLabel'), json_extract(value, '$.createdAt')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(articlePayload)),
  );

  const articleTopicPayload = articles.map((article) => ({
    id: `${article.id}:topic:${article.topicKey}`,
    snapshotId: MEDIEVAL_SEED_SNAPSHOT_ID,
    articleId: article.id,
    clusterId: `${MEDIEVAL_SEED_SNAPSHOT_ID}:topic:${article.topicKey}`,
    matchedTermsJson: JSON.stringify(article.matchedTerms),
  }));
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO article_topics (
          id, snapshot_id, article_id, cluster_id, confidence_permille, method, matched_terms_json
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.snapshotId'),
          json_extract(value, '$.articleId'), json_extract(value, '$.clusterId'),
          1000, 'manual-medieval-taxonomy-v1', json_extract(value, '$.matchedTermsJson')
        FROM json_each(?)`,
      )
      .bind(JSON.stringify(articleTopicPayload)),
  );

  const planPayload = MEDIEVAL_PLAN.map(([title, formula, advice], index) => ({
    id: `${MEDIEVAL_SEED_SNAPSHOT_ID}:plan:${index + 1}`,
    projectId: MEDIEVAL_PROJECT_ID,
    snapshotId: MEDIEVAL_SEED_SNAPSHOT_ID,
    title,
    formula,
    advice,
    sourceOrder: index + 1,
    createdAt,
  }));
  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO calendar_items (
          id, project_id, snapshot_id, title, formula, advice, status, scheduled_at,
          source_order, fact_check_status, risk_flags_json, source_label, created_at, updated_at
        )
        SELECT json_extract(value, '$.id'), json_extract(value, '$.projectId'),
          json_extract(value, '$.snapshotId'), json_extract(value, '$.title'),
          json_extract(value, '$.formula'), json_extract(value, '$.advice'),
          'idea', NULL, json_extract(value, '$.sourceOrder'), 'required',
          '["fact_check"]', ?, json_extract(value, '$.createdAt'), json_extract(value, '$.createdAt')
        FROM json_each(?)`,
      )
      .bind(MEDIEVAL_SOURCE_LABEL, JSON.stringify(planPayload)),
  );

  statements.push(
    database
      .prepare(
        `INSERT OR IGNORE INTO channel_brands (
          id, project_id, name, description, selected_avatar_key, avatar_prompt,
          avatar_options_json, source_label, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'text-only', '', '[]', ?, ?, ?)`,
      )
      .bind(
        `${MEDIEVAL_PROJECT_ID}:brand`,
        MEDIEVAL_PROJECT_ID,
        MEDIEVAL_BRAND.name,
        MEDIEVAL_BRAND.description,
        MEDIEVAL_SOURCE_LABEL,
        createdAt,
        createdAt,
      ),
  );

  for (const [title, detail] of MEDIEVAL_RULES) {
    const slug = title
      .toLocaleLowerCase("ru-RU")
      .replace(/[^a-zа-яё0-9]+/giu, "-")
      .replace(/^-|-$/gu, "");
    statements.push(
      database
        .prepare(
          `INSERT OR IGNORE INTO project_rules (
            id, project_id, title, detail, scope, enabled, source, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'project', 1, 'seed', ?, ?)`,
        )
        .bind(
          `${MEDIEVAL_PROJECT_ID}:rule:${slug}`,
          MEDIEVAL_PROJECT_ID,
          title,
          detail,
          createdAt,
          createdAt,
        ),
    );
  }

  const artifacts = [
    {
      kind: "dictionary_summary",
      fileName: "medieval-dictionary-summary.json",
      mimeType: "application/json; charset=utf-8",
      content: JSON.stringify(dictionarySummary),
    },
    {
      kind: "dictionary_md",
      fileName: "medieval-success-dictionary.md",
      mimeType: "text/markdown; charset=utf-8",
      content: dictionaryMarkdown,
    },
    {
      kind: "dictionary_txt",
      fileName: "medieval-success-dictionary.txt",
      mimeType: "text/plain; charset=utf-8",
      content: dictionaryMarkdown,
    },
    {
      kind: "content_plan",
      fileName: "medieval-content-plan-14.txt",
      mimeType: "text/plain; charset=utf-8",
      content: serializeContentPlan(
        MEDIEVAL_PLAN.map(([title, formula, advice], index) => ({
          order: index + 1,
          title,
          formula,
          advice,
          factCheckStatus: "required",
        })),
        "Средневековье без декораций",
      ),
    },
    {
      kind: "manifest",
      fileName: "medieval-snapshot-manifest.json",
      mimeType: "application/json; charset=utf-8",
      content: JSON.stringify(
        {
          projectId: MEDIEVAL_PROJECT_ID,
          snapshotId: MEDIEVAL_SEED_SNAPSHOT_ID,
          sourceLabel: MEDIEVAL_SOURCE_LABEL,
          sourceCorpusArticles: 1580,
          derivedSeedRows: articles.length,
          noRawSourceBundle: true,
        },
        null,
        2,
      ),
    },
  ];
  for (const artifact of artifacts) {
    statements.push(
      database
        .prepare(
          `INSERT OR IGNORE INTO project_artifacts (
            id, project_id, snapshot_id, kind, file_name, mime_type, content_text,
            checksum, source_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .bind(
          `${MEDIEVAL_SEED_SNAPSHOT_ID}:artifact:${artifact.kind}`,
          MEDIEVAL_PROJECT_ID,
          MEDIEVAL_SEED_SNAPSHOT_ID,
          artifact.kind,
          artifact.fileName,
          artifact.mimeType,
          artifact.content,
          MEDIEVAL_SOURCE_LABEL,
          createdAt,
        ),
    );
  }

  try {
    await database.batch(statements);
  } catch (error) {
    const wonRace = await database
      .prepare("SELECT id FROM projects WHERE id = ? LIMIT 1")
      .bind(MEDIEVAL_PROJECT_ID)
      .first<{ id: string }>();
    if (!wonRace) throw error;
  }
}

export async function getMedievalEnvelope() {
  await ensureMedievalInitialized();
  return getProjectEnvelope(MEDIEVAL_PROJECT_ID);
}

export async function setMedievalFilter(
  minimumViewsInput: unknown,
  equalWeightInput?: unknown,
) {
  await ensureMedievalInitialized();
  const minimumViews = Number(minimumViewsInput);
  if (!Number.isSafeInteger(minimumViews) || minimumViews < 0 || minimumViews > 10_000_000) {
    throw new HistoryApiError("minimumViews must be an integer between 0 and 10,000,000.");
  }
  const analysisWeighting = equalWeightInput === true ? "equal_channel" : "raw";
  const now = new Date().toISOString();
  const database = getD1();
  const dictionarySummary = getMedievalDictionarySummary(minimumViews);
  const dictionaryText = getMedievalDictionaryMarkdown(minimumViews);
  await database.batch([
    database
      .prepare("UPDATE projects SET filter_min_views = ?, analysis_weighting = ?, updated_at = ? WHERE id = ?")
      .bind(minimumViews, analysisWeighting, now, MEDIEVAL_PROJECT_ID),
    database
      .prepare(
        `UPDATE project_artifacts SET content_text = ?, source_label = 'derived:active-filter'
         WHERE project_id = ? AND kind = 'dictionary_summary'`,
      )
      .bind(JSON.stringify(dictionarySummary), MEDIEVAL_PROJECT_ID),
    database
      .prepare(
        `UPDATE project_artifacts SET content_text = ?, source_label = 'derived:active-filter'
         WHERE project_id = ? AND kind IN ('dictionary_md', 'dictionary_txt')`,
      )
      .bind(dictionaryText, MEDIEVAL_PROJECT_ID),
  ]);
  return {
    projectId: MEDIEVAL_PROJECT_ID,
    minimumViews,
    retainedArticles: dictionarySummary.headlineCount,
    analysisWeighting,
    dictionaryRegenerated: true,
    updatedAt: now,
  };
}

export async function setMedievalWeighting(modeInput: unknown) {
  await ensureMedievalInitialized();
  const mode =
    modeInput === "equal" || modeInput === "equal_channel" || modeInput === "equalWeight"
      ? "equal_channel"
      : modeInput === "observed" || modeInput === "raw"
        ? "raw"
        : null;
  if (!mode) throw new HistoryApiError("mode must be observed/raw or equal/equal_channel.");
  const now = new Date().toISOString();
  await getD1()
    .prepare("UPDATE projects SET analysis_weighting = ?, updated_at = ? WHERE id = ?")
    .bind(mode, now, MEDIEVAL_PROJECT_ID)
    .run();
  return { projectId: MEDIEVAL_PROJECT_ID, mode, updatedAt: now };
}

export async function saveMedievalBrand(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const name = requiredText(input.name, "name", 33);
  const description = requiredText(input.description, "description", 300);
  const avatarPrompt = optionalText(input.avatarPrompt, "avatarPrompt", 2_000) ?? "";
  const now = new Date().toISOString();
  await getD1().batch([
    getD1()
      .prepare(
        `UPDATE channel_brands SET name = ?, description = ?, selected_avatar_key = 'text-only',
          avatar_prompt = ?, avatar_options_json = '[]', source_label = 'user', updated_at = ?
         WHERE project_id = ?`,
      )
      .bind(name, description, avatarPrompt, now, MEDIEVAL_PROJECT_ID),
    getD1()
      .prepare("UPDATE projects SET name = ?, updated_at = ? WHERE id = ?")
      .bind(name, now, MEDIEVAL_PROJECT_ID),
  ]);
  return {
    projectId: MEDIEVAL_PROJECT_ID,
    name,
    description,
    selectedAvatarKey: "text-only",
    avatarPrompt,
    updatedAt: now,
  };
}

export async function saveMedievalRule(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const title = requiredText(input.title, "title", 200);
  const detail = requiredText(input.detail ?? "Добавлено пользователем.", "detail", 2_000);
  const scope = validateScope(input.scope ?? "project");
  const id = `${MEDIEVAL_PROJECT_ID}:rule:${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      `INSERT INTO project_rules (
        id, project_id, title, detail, scope, enabled, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 'user', ?, ?)`,
    )
    .bind(id, MEDIEVAL_PROJECT_ID, title, detail, scope, now, now)
    .run();
  return { id, projectId: MEDIEVAL_PROJECT_ID, title, detail, scope, enabled: true, createdAt: now };
}

export async function toggleMedievalRule(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const id = requiredText(input.id ?? input.ruleId, "ruleId", 200);
  const database = getD1();
  const existing = await database
    .prepare("SELECT enabled FROM project_rules WHERE id = ? AND project_id = ? LIMIT 1")
    .bind(id, MEDIEVAL_PROJECT_ID)
    .first<{ enabled: number }>();
  if (!existing) throw new HistoryApiError("Rule not found.", 404, "rule_not_found");
  const enabled = typeof input.enabled === "boolean" ? input.enabled : !Boolean(existing.enabled);
  const now = new Date().toISOString();
  await database
    .prepare("UPDATE project_rules SET enabled = ?, updated_at = ? WHERE id = ? AND project_id = ?")
    .bind(enabled ? 1 : 0, now, id, MEDIEVAL_PROJECT_ID)
    .run();
  return { id, projectId: MEDIEVAL_PROJECT_ID, enabled, updatedAt: now };
}

export async function interpretMedievalFeedback(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const text = requiredText(input.text ?? input.feedback, "text", 2_000);
  const scope = validateScope(input.scope ?? "project");
  const normalized = text.toLocaleLowerCase("ru-RU");
  const affectedAreas = [
    ...(matchAny(normalized, ["заголов", "кликбейт"]) ? ["headlines", "quality"] : []),
    ...(matchAny(normalized, ["статья", "текст", "абзац", "стиль"]) ? ["writing", "editing"] : []),
    ...(matchAny(normalized, ["картин", "аватар", "изображ"]) ? ["images", "brand"] : []),
    ...(matchAny(normalized, ["источник", "факт", "проверь"]) ? ["fact_check"] : []),
  ];
  if (!affectedAreas.length) affectedAreas.push("project");
  const interpretedTitle = text.length <= 120 ? text : `${text.slice(0, 117)}…`;
  const interpretedDetail = `Применять подтверждённое пожелание пользователя: «${text}».`;
  const id = `${MEDIEVAL_PROJECT_ID}:feedback:${crypto.randomUUID()}`;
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
      MEDIEVAL_PROJECT_ID,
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
    projectId: MEDIEVAL_PROJECT_ID,
    text,
    interpretedTitle,
    interpretedDetail,
    affectedAreas: [...new Set(affectedAreas)],
    scope,
    status: "pending",
    createdAt: now,
  };
}

export async function confirmMedievalFeedback(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const proposalId = requiredText(input.id ?? input.proposalId, "proposalId", 200);
  const database = getD1();
  const proposal = await database
    .prepare(
      `SELECT interpreted_title, interpreted_detail, scope, status
       FROM feedback_proposals WHERE id = ? AND project_id = ? LIMIT 1`,
    )
    .bind(proposalId, MEDIEVAL_PROJECT_ID)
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
  const ruleId = `${MEDIEVAL_PROJECT_ID}:rule:${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await database.batch([
    database
      .prepare(
        `INSERT INTO project_rules (
          id, project_id, title, detail, scope, enabled, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, 'confirmed_feedback', ?, ?)`,
      )
      .bind(
        ruleId,
        MEDIEVAL_PROJECT_ID,
        proposal.interpreted_title,
        proposal.interpreted_detail,
        proposal.scope,
        now,
        now,
      ),
    database
      .prepare(
        "UPDATE feedback_proposals SET status = 'confirmed', confirmed_at = ? WHERE id = ? AND project_id = ? AND status = 'pending'",
      )
      .bind(now, proposalId, MEDIEVAL_PROJECT_ID),
  ]);
  return { proposalId, ruleId, projectId: MEDIEVAL_PROJECT_ID, status: "confirmed", confirmedAt: now };
}

export async function saveMedievalCalendarItem(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const title = requiredText(input.title, "title", 300);
  const status = validateCalendarStatus(input.status ?? "scheduled");
  const scheduledAt = optionalIsoDate(input.scheduledAt ?? input.date);
  if (status === "scheduled" && !scheduledAt) {
    throw new HistoryApiError("scheduledAt is required for a scheduled item.");
  }
  const formula = optionalText(input.formula, "formula", 100);
  const advice = optionalText(input.advice, "advice", 2_000);
  const flags = validateRiskFlags(input.flags);
  const now = new Date().toISOString();
  const requestedId = optionalText(input.id, "id", 300);
  const database = getD1();
  if (requestedId) {
    const existing = await database
      .prepare("SELECT id, created_at FROM calendar_items WHERE id = ? AND project_id = ? LIMIT 1")
      .bind(requestedId, MEDIEVAL_PROJECT_ID)
      .first<{ id: string; created_at: string }>();
    if (!existing) throw new HistoryApiError("Calendar item not found.", 404, "calendar_item_not_found");
    await database
      .prepare(
        `UPDATE calendar_items SET title = ?, formula = ?, advice = ?, status = ?,
          scheduled_at = ?, fact_check_status = 'required', risk_flags_json = ?,
          source_label = 'user', updated_at = ? WHERE id = ? AND project_id = ?`,
      )
      .bind(
        title,
        formula,
        advice,
        status,
        scheduledAt,
        JSON.stringify(flags),
        now,
        requestedId,
        MEDIEVAL_PROJECT_ID,
      )
      .run();
    return {
      id: requestedId,
      projectId: MEDIEVAL_PROJECT_ID,
      title,
      status,
      scheduledAt,
      flags,
      createdAt: existing.created_at,
      updatedAt: now,
    };
  }
  const id = `${MEDIEVAL_PROJECT_ID}:calendar:${crypto.randomUUID()}`;
  await database
    .prepare(
      `INSERT INTO calendar_items (
        id, project_id, snapshot_id, title, formula, advice, status, scheduled_at,
        source_order, fact_check_status, risk_flags_json, source_label, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, NULL, 'required', ?, 'user', ?, ?)`,
    )
    .bind(
      id,
      MEDIEVAL_PROJECT_ID,
      title,
      formula,
      advice,
      status,
      scheduledAt,
      JSON.stringify(flags),
      now,
      now,
    )
    .run();
  return { id, projectId: MEDIEVAL_PROJECT_ID, title, status, scheduledAt, flags, createdAt: now };
}

export async function saveMedievalProteusBinding(input: Record<string, unknown>) {
  await ensureMedievalInitialized();
  const profileId = optionalText(input.profileId, "profileId", 200);
  const expectedAccount = optionalText(input.expectedAccount, "expectedAccount", 320);
  const channelUrl = optionalDzenChannelUrl(input.channelUrl);
  const now = new Date().toISOString();
  await getD1()
    .prepare(
      `UPDATE projects SET proteus_profile_id = ?, expected_account = ?,
        channel_url = ?, updated_at = ? WHERE id = ?`,
    )
    .bind(profileId, expectedAccount, channelUrl, now, MEDIEVAL_PROJECT_ID)
    .run();
  return { projectId: MEDIEVAL_PROJECT_ID, profileId, expectedAccount, channelUrl, updatedAt: now };
}

export async function getMedievalRefreshStatus() {
  await ensureMedievalInitialized();
  return {
    skipped: true,
    projectId: MEDIEVAL_PROJECT_ID,
    activeSnapshotPreserved: true,
    comparableMetricsExtracted: false,
    reason:
      "Для обновления нужен новый авторизованный CSV-экспорт Dzen Guru; текущий проверенный snapshot сохранён.",
  };
}

function percentile(sorted: number[], ratio: number) {
  if (!sorted.length) return 0;
  const position = (sorted.length - 1) * ratio;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return Math.round(sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower));
}

function validateScope(value: unknown) {
  if (value !== "current" && value !== "project" && value !== "global") {
    throw new HistoryApiError("scope must be current, project, or global.");
  }
  return value;
}

function validateCalendarStatus(value: unknown) {
  if (
    value !== "idea" &&
    value !== "draft" &&
    value !== "ready" &&
    value !== "scheduled" &&
    value !== "published" &&
    value !== "error"
  ) {
    throw new HistoryApiError("Unsupported calendar status.");
  }
  return value;
}

function validateRiskFlags(value: unknown) {
  if (value === null || value === undefined) return [] as string[];
  if (!Array.isArray(value) || value.length > 20) {
    throw new HistoryApiError("flags must be an array with at most 20 values.");
  }
  return [...new Set(value.map((flag, index) => requiredText(flag, `flags[${index}]`, 80)))];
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
