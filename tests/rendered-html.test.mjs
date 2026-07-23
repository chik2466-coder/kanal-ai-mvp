import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { Miniflare } from "miniflare";

const workerPath = new URL("../dist/server/index.js", import.meta.url);
const serverRoot = fileURLToPath(new URL("../dist/server/", import.meta.url));
let worker;

async function collectJavaScriptModules(directory) {
  const modules = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      modules.push(...await collectJavaScriptModules(path));
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      modules.push(path);
    }
  }
  return modules;
}

test.before(async () => {
  const paths = await collectJavaScriptModules(serverRoot);
  paths.sort((left, right) => {
    const entry = fileURLToPath(workerPath);
    if (left === entry) return -1;
    if (right === entry) return 1;
    return left.localeCompare(right);
  });
  worker = new Miniflare({
    compatibilityDate: "2026-05-22",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
    modulesRoot: serverRoot,
    modules: paths.map((path) => ({ type: "ESModule", path })),
    // A deterministic login page lets the refresh test prove that an
    // incomplete/authenticated source never replaces the active snapshot.
    outboundService: async () =>
      new Response(
        '<!doctype html><title>Войти</title><a href="/login?reason=session">Авторизация</a>',
        { headers: { "content-type": "text/html; charset=utf-8" } },
      ),
  });
});

test.after(async () => {
  await worker?.dispose();
});

async function request(path, init) {
  return worker.dispatchFetch(`http://localhost${path}`, init);
}

async function json(path, init) {
  const response = await request(path, init);
  const body = await response.json();
  return { response, body };
}

async function postAction(payload) {
  return json("/api/projects/history/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function postProjectAction(projectId, payload) {
  return json(`/api/projects/${projectId}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

test("server-renders the Russian all-channel dashboard at the root route", async () => {
  const response = await request("/", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="ru">/i);
  assert.match(html, /<title>КАНАЛ\/AI — редакционная система для Дзена<\/title>/i);
  assert.match(html, /Все каналы/);
  assert.match(html, /История для любознательных/);
  assert.match(html, /Средневековье без декораций/);
  assert.match(html, /href="\/projects\/history"/);
  assert.match(html, /href="\/projects\/medieval"/);
  assert.doesNotMatch(html, /Загружаем проект «История»/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Starter Project/i);
});

test("project workspaces use dedicated routes and legacy query links redirect", async () => {
  const history = await request("/projects/history", {
    headers: { accept: "text/html" },
  });
  assert.equal(history.status, 200);
  assert.match(await history.text(), /Загружаем проект «История»/);

  const medieval = await request("/projects/medieval", {
    headers: { accept: "text/html" },
  });
  assert.equal(medieval.status, 200);
  assert.match(await medieval.text(), /Загружаем проект «Средневековье»/);

  const legacy = await request("/?project=medieval", {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
  assert.ok([307, 308].includes(legacy.status));
  assert.equal(
    new URL(legacy.headers.get("location"), "http://localhost").pathname,
    "/projects/medieval",
  );

  const unknown = await request("/projects/not-a-project", {
    headers: { accept: "text/html" },
  });
  assert.equal(unknown.status, 404);
});

test("initial D1 state preserves the complete Dzen Guru evidence set", async () => {
  const { response, body } = await json("/api/projects/history");
  assert.equal(response.status, 200);
  assert.equal(body.project.id, "history");

  assert.equal(body.corpus.catalogChannels, 185);
  assert.equal(body.corpus.channels.length, 185);
  assert.equal(new Set(body.corpus.channels.map((channel) => channel.url)).size, 185);
  assert.deepEqual(
    body.corpus.channels.map((channel) => channel.rank),
    Array.from({ length: 185 }, (_, index) => index + 1),
  );

  assert.equal(body.corpus.analyzedChannels, 3);
  assert.equal(body.corpus.analyzedChannelStats.length, 3);
  assert.equal(
    body.corpus.analyzedChannelStats.reduce(
      (total, channel) => total + channel.articleCount,
      0,
    ),
    1234,
  );
  assert.equal(body.corpus.totalArticles, 1234);
  assert.equal(body.corpus.retainedArticles, 317);
  assert.equal(body.corpus.minimumViews, 1000);
  assert.equal(body.contentPlan.length, 14);
  assert.ok(
    body.contentPlan
      .find((item) => item.advice.includes("женщины 50+"))
      ?.flags.includes("audience_mismatch"),
    "audience mismatch from the source plan must be flagged",
  );

  const topicLabels = new Set(body.topicGroups.map((group) => group.label));
  for (const required of ["СССР", "90-е", "Древний Рим"]) {
    assert.equal(topicLabels.has(required), true, `missing topic group: ${required}`);
  }
  for (const group of body.topicGroups.filter((item) => item.key !== "other")) {
    assert.ok(Array.isArray(group.channels));
    assert.ok(group.channels.length > 0, `${group.label} has no competitor channels`);
  }
  assert.equal(body.topicGroups.at(-1)?.key, "other");

  assert.deepEqual(body.costs.totals, {
    inputTokens: 0,
    outputTokens: 0,
    costMicrounits: 0,
  });
  assert.deepEqual(body.costs.events, []);
  assert.equal(body.refresh.failClosed, true);
  assert.match(body.refresh.policy, /^weekly\b/);
});

test("catalog refresh snapshots never replace the analyzed article corpus", async () => {
  const fixture = JSON.parse(
    await readFile(
      new URL("../data/seed/dzen-guru-history-channels.json", import.meta.url),
      "utf8",
    ),
  );
  const before = (await json("/api/projects/history")).body;
  const imported = await postAction({
    action: "import_snapshot",
    channels: fixture.channels,
    sourceLabel: fixture.source,
    sourceUpdatedAt: fixture.sourceUpdatedAt,
    capturedAt: "2026-07-16T12:00:00.000Z",
  });

  assert.equal(imported.response.status, 200);
  assert.equal(imported.body.result.catalogChannels, 185);
  const after = (await json("/api/projects/history")).body;
  assert.equal(after.corpus.snapshotId, before.corpus.snapshotId);
  assert.equal(after.corpus.totalArticles, 1234);
  assert.equal(after.corpus.retainedArticles, 317);
});

test("calendar, feedback memory, weighting, and exports round-trip through D1", async () => {
  const scheduledAt = "2026-07-17T09:00:00.000Z";
  const calendar = await postAction({
    action: "save_calendar_item",
    item: {
      title: "Acceptance: дата не сдвигается",
      formula: "проверка",
      advice: "Сохранить локальную дату пользователя без смещения дня.",
      status: "scheduled",
      publishAt: scheduledAt,
      flags: ["fact_check"],
    },
  });
  assert.equal(calendar.response.status, 200);
  assert.equal(calendar.body.result.scheduledAt, scheduledAt);
  const afterCalendar = (await json("/api/projects/history")).body;
  assert.equal(
    afterCalendar.contentPlan.find(
      (item) => item.id === calendar.body.result.id,
    )?.scheduledAt,
    scheduledAt,
  );

  const equalWeight = await postAction({
    action: "set_corpus_weighting",
    mode: "equal",
  });
  assert.equal(equalWeight.response.status, 200);
  const afterWeighting = (await json("/api/projects/history")).body;
  assert.equal(afterWeighting.project.analysisWeighting, "equal_channel");

  const feedback = await postAction({
    action: "interpret_feedback",
    text: "Проверяй источники и не используй кликбейтные заголовки",
    scope: "project",
  });
  assert.equal(feedback.response.status, 200);
  assert.equal(feedback.body.result.status, "pending");
  assert.ok(feedback.body.result.affectedAreas.includes("fact_check"));

  const confirmed = await postAction({
    action: "confirm_feedback",
    interpretationId: feedback.body.result.id,
  });
  assert.equal(confirmed.response.status, 200);
  assert.equal(confirmed.body.result.status, "confirmed");
  const afterFeedback = (await json("/api/projects/history")).body;
  assert.ok(
    afterFeedback.memory.rules.some(
      (rule) => rule.id === confirmed.body.result.ruleId && rule.enabled,
    ),
  );
  assert.equal(afterFeedback.costs.totals.costMicrounits, 0);

  const filtered = await request("/api/projects/history/export?kind=filtered");
  assert.equal(filtered.status, 200);
  assert.match(filtered.headers.get("content-type") ?? "", /^text\/csv\b/i);
  assert.match(
    filtered.headers.get("content-disposition") ?? "",
    /history-competitor-articles-filtered\.csv/i,
  );
  const rows = (await filtered.text()).trim().split(/\r?\n/u);
  assert.equal(rows.length, 318, "header plus 317 retained article rows expected");
});

test("medieval project is seeded separately and every mutation stays project-scoped", async () => {
  const projects = await json("/api/projects");
  assert.equal(projects.response.status, 200);
  assert.deepEqual(
    projects.body.projects.map((project) => project.id),
    ["history", "medieval"],
  );
  assert.equal(
    projects.body.projects.find((project) => project.id === "history")?.articleCount,
    1234,
  );
  assert.equal(
    projects.body.projects.find((project) => project.id === "medieval")?.articleCount,
    29,
  );

  const historyBefore = (await json("/api/projects/history")).body;
  const medievalBeforeResponse = await json("/api/projects/medieval");
  assert.equal(medievalBeforeResponse.response.status, 200);
  const medievalBefore = medievalBeforeResponse.body;

  assert.equal(medievalBefore.project.id, "medieval");
  assert.equal(medievalBefore.project.niche, "Средневековье");
  assert.equal(medievalBefore.corpus.catalogChannels, 185);
  assert.equal(medievalBefore.corpus.analyzedChannels, 4);
  assert.equal(medievalBefore.corpus.totalArticles, 29);
  assert.equal(medievalBefore.corpus.retainedArticles, 29);
  assert.equal(medievalBefore.contentPlan.length, 14);
  assert.equal(medievalBefore.dictionary.summary.headlineCount, 29);
  assert.ok(medievalBefore.dictionary.summary.entities.length > 0);
  assert.ok(medievalBefore.dictionary.summary.boosters.length > 0);
  assert.ok(medievalBefore.dictionary.summary.weakeners.length > 0);
  assert.ok(medievalBefore.dictionary.summary.formulas.length > 0);
  assert.equal(
    medievalBefore.contentPlan.find((item) => item.title.startsWith("Три версии"))?.formula,
    "три версии",
  );
  assert.ok(
    medievalBefore.contentPlan.some((item) => item.title.includes("специи стоили дорого")),
  );
  assert.equal(medievalBefore.brand.avatarOptions.length, 0);
  assert.equal(medievalBefore.brand.selectedAvatarKey, "text-only");
  assert.ok(
    medievalBefore.topicGroups.some((group) => group.label === "Быт и повседневность"),
  );
  assert.ok(
    medievalBefore.topicGroups.some((group) => group.label === "Рыцари, войны и оружие"),
  );

  const weighting = await postProjectAction("medieval", {
    action: "set_corpus_weighting",
    mode: "raw",
  });
  assert.equal(weighting.response.status, 200);
  assert.equal(weighting.body.projectId, "medieval");

  const calendar = await postProjectAction("medieval", {
    action: "save_calendar_item",
    item: {
      title: "Изоляционный тест Средневековья",
      status: "scheduled",
      publishAt: "2026-07-20T10:00:00.000Z",
      flags: ["fact_check"],
    },
  });
  assert.equal(calendar.response.status, 200);
  assert.match(calendar.body.result.id, /^medieval:calendar:/u);

  const feedback = await postProjectAction("medieval", {
    action: "interpret_feedback",
    text: "Всегда проверяй источники по Средневековью",
    scope: "project",
  });
  assert.equal(feedback.response.status, 200);
  assert.match(feedback.body.result.id, /^medieval:feedback:/u);
  const confirmed = await postProjectAction("medieval", {
    action: "confirm_feedback",
    interpretationId: feedback.body.result.id,
  });
  assert.equal(confirmed.response.status, 200);
  assert.match(confirmed.body.result.ruleId, /^medieval:rule:/u);

  const medievalAfter = (await json("/api/projects/medieval")).body;
  assert.equal(medievalAfter.project.analysisWeighting, "raw");
  assert.ok(
    medievalAfter.contentPlan.some((item) => item.id === calendar.body.result.id),
  );
  assert.ok(
    medievalAfter.memory.rules.some((rule) => rule.id === confirmed.body.result.ruleId),
  );

  const historyAfter = (await json("/api/projects/history")).body;
  assert.equal(historyAfter.corpus.snapshotId, historyBefore.corpus.snapshotId);
  assert.equal(historyAfter.corpus.totalArticles, historyBefore.corpus.totalArticles);
  assert.equal(historyAfter.corpus.retainedArticles, historyBefore.corpus.retainedArticles);
  assert.equal(historyAfter.project.name, historyBefore.project.name);
  assert.equal(historyAfter.project.analysisWeighting, historyBefore.project.analysisWeighting);
  assert.deepEqual(
    historyAfter.contentPlan.map((item) => item.id),
    historyBefore.contentPlan.map((item) => item.id),
  );
  assert.deepEqual(
    historyAfter.memory.rules.map((rule) => rule.id),
    historyBefore.memory.rules.map((rule) => rule.id),
  );

  const historyRule = historyBefore.memory.rules[0];
  const crossProjectRule = await postProjectAction("medieval", {
    action: "toggle_rule",
    ruleId: historyRule.id,
  });
  assert.equal(crossProjectRule.response.status, 404);
  assert.equal(crossProjectRule.body.error.code, "rule_not_found");

  const historyPlanItem = historyBefore.contentPlan[0];
  const crossProjectCalendar = await postProjectAction("medieval", {
    action: "save_calendar_item",
    item: {
      id: historyPlanItem.id,
      title: "Попытка изменить чужой проект",
      status: "idea",
    },
  });
  assert.equal(crossProjectCalendar.response.status, 404);
  assert.equal(crossProjectCalendar.body.error.code, "calendar_item_not_found");

  const medievalExport = await request(
    "/api/projects/medieval/export?kind=filtered",
  );
  assert.equal(medievalExport.status, 200);
  assert.match(
    medievalExport.headers.get("content-disposition") ?? "",
    /medieval-competitor-articles-filtered\.csv/iu,
  );
  assert.equal((await medievalExport.text()).trim().split(/\r?\n/u).length, 30);

  const unknown = await json("/api/projects/not-a-project");
  assert.equal(unknown.response.status, 404);
  assert.equal(unknown.body.error.code, "project_not_found");
});

test("medieval catalog imports update the broad base without replacing the reviewed corpus", async () => {
  const fixture = JSON.parse(
    await readFile(
      new URL("../data/seed/dzen-guru-history-channels.json", import.meta.url),
      "utf8",
    ),
  );
  const historyBefore = (await json("/api/projects/history")).body;
  const medievalBefore = (await json("/api/projects/medieval")).body;

  const imported = await postProjectAction("medieval", {
    action: "import_snapshot",
    channels: fixture.channels,
    sourceLabel: fixture.source,
    sourceUpdatedAt: fixture.sourceUpdatedAt,
    capturedAt: "2026-07-18T18:30:00.000Z",
  });

  assert.equal(imported.response.status, 200);
  assert.equal(imported.body.projectId, "medieval");
  assert.equal(imported.body.result.catalogChannels, 185);

  const medievalAfter = (await json("/api/projects/medieval")).body;
  assert.equal(medievalAfter.corpus.catalogChannels, 185);
  assert.equal(medievalAfter.corpus.snapshotId, medievalBefore.corpus.snapshotId);
  assert.equal(medievalAfter.corpus.totalArticles, 29);
  assert.equal(medievalAfter.corpus.retainedArticles, 29);

  const rejectedCsv = await postProjectAction("medieval", {
    action: "import_snapshot",
    csv: '"Канал";"Заголовок";"Ссылка";"Просмотры"\n"demo";"Новая строка";"https://dzen.ru/a/demo";"1000"',
  });
  assert.equal(rejectedCsv.response.status, 409);
  assert.equal(rejectedCsv.body.error.code, "medieval_article_import_requires_review");

  const historyAfter = (await json("/api/projects/history")).body;
  assert.equal(historyAfter.corpus.snapshotId, historyBefore.corpus.snapshotId);
  assert.equal(historyAfter.corpus.totalArticles, historyBefore.corpus.totalArticles);
  assert.equal(historyAfter.corpus.catalogChannels, historyBefore.corpus.catalogChannels);
});

test("medieval view filter regenerates dictionary statistics and exports atomically", async () => {
  const changed = await postProjectAction("medieval", {
    action: "set_filter",
    minimumViews: 10000,
    equalWeight: true,
  });
  assert.equal(changed.response.status, 200);
  assert.equal(changed.body.result.dictionaryRegenerated, true);

  const filtered = (await json("/api/projects/medieval")).body;
  assert.equal(filtered.corpus.retainedArticles, 10);
  assert.equal(filtered.dictionary.summary.headlineCount, 10);
  assert.equal(filtered.dictionary.summary.filterMinimumViews, 10000);

  const dictionary = await request(
    "/api/projects/medieval/export?kind=dictionary_txt",
  );
  assert.equal(dictionary.status, 200);
  assert.match(await dictionary.text(), /Активный фильтр: просмотры ≥ 10000/u);

  const restored = await postProjectAction("medieval", {
    action: "set_filter",
    minimumViews: 1000,
    equalWeight: true,
  });
  assert.equal(restored.response.status, 200);
  const afterRestore = (await json("/api/projects/medieval")).body;
  assert.equal(afterRestore.corpus.retainedArticles, 29);
  assert.equal(afterRestore.dictionary.summary.headlineCount, 29);
});

test("an authenticated/login response fails closed and preserves active data", async () => {
  const before = (await json("/api/projects/history")).body;
  const refresh = await postAction({ action: "refresh", force: true, limit: 1 });

  assert.equal(refresh.response.status, 502);
  assert.equal(refresh.body.ok, false);
  assert.equal(refresh.body.activeSnapshotPreserved, true);
  assert.equal(refresh.body.result.comparableMetricsExtracted, false);

  const after = (await json("/api/projects/history")).body;
  assert.equal(after.corpus.snapshotId, before.corpus.snapshotId);
  assert.equal(after.corpus.totalArticles, 1234);
  assert.equal(after.refresh.failClosed, true);
  assert.ok(after.refresh.lastError);
});

test("packages hosting metadata, migrations, and user-facing assets", async () => {
  const hosting = JSON.parse(
    await readFile(new URL("../dist/.openai/hosting.json", import.meta.url), "utf8"),
  );
  assert.equal(hosting.d1, "DB");

  const viteConfig = await readFile(
    new URL("../vite.config.ts", import.meta.url),
    "utf8",
  );
  const packageJson = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.match(viteConfig, /port:\s*5173/u);
  assert.match(viteConfig, /strictPort:\s*true/u);
  assert.equal(packageJson.scripts.dev, "vinext dev --port 5173");

  await Promise.all([
    access(new URL("../dist/.openai/drizzle/0000_redundant_star_brand.sql", import.meta.url)),
    access(new URL("../public/kanal-ai.ico", import.meta.url)),
    access(new URL("../public/kanal-ai.png", import.meta.url)),
    access(new URL("../public/og.png", import.meta.url)),
  ]);
});
