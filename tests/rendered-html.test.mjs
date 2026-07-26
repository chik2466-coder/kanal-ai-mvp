import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { Miniflare } from "miniflare";

const workerPath = new URL("../dist/server/index.js", import.meta.url);
const serverRoot = fileURLToPath(new URL("../dist/server/", import.meta.url));
let worker;
let blockedOffsiteRedirectFetches = 0;
let blockedPassportRedirectFetches = 0;
let racePublicFetchGate = null;
let racePublicFetchEntered = null;

async function outboundFixture(request) {
  const url = new URL(request.url);
  if (url.hostname === "api.deepseek.com") {
    if (request.headers.get("authorization") !== "Bearer unit-test-deepseek-key") {
      return Response.json(
        { error: { type: "authentication_error" } },
        { status: 401 },
      );
    }
    const payload = await request.json();
    const userPrompt = payload.messages?.find(
      (message) => message.role === "user",
    )?.content;
    const corpus = JSON.parse(
      userPrompt.slice(userPrompt.lastIndexOf("\n\n") + 2),
    );
    const channelId = corpus.channels[0].id;
    return Response.json({
      id: "integration-request",
      model: payload.model,
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              executiveSummary: "Fixture analysis",
              clusters: [
                {
                  key: "fixture-topic",
                  label: "Fixture topic",
                  rationale: "Fixture rationale",
                  keywords: ["fixture"],
                  channelIds: [channelId],
                  opportunityScore: 75,
                  saturationScore: 35,
                },
              ],
              channelInsights: [
                {
                  channelId,
                  positioning: "Fixture positioning",
                  strengths: ["Fixture strength"],
                  weaknesses: ["Fixture weakness"],
                  repeatablePatterns: ["Fixture pattern"],
                },
              ],
              opportunities: [
                {
                  title: "Fixture opportunity",
                  rationale: "Fixture rationale",
                  evidence: ["Fixture evidence"],
                  competition: "medium",
                  potentialScore: 72,
                },
              ],
              risks: ["Fixture risk"],
              recommendedClusterKeys: ["fixture-topic"],
            }),
          },
        },
      ],
      usage: {
        prompt_tokens: 1_000,
        completion_tokens: 100,
        total_tokens: 1_100,
        prompt_cache_hit_tokens: 0,
        prompt_cache_miss_tokens: 1_000,
        completion_tokens_details: { reasoning_tokens: 20 },
      },
    });
  }

  return new Response(
    "<!doctype html><title>Login</title><a href=\"/login?reason=session\">Login</a>",
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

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
    bindings: {
      DEEPSEEK_API_KEY: "unit-test-deepseek-key",
      KANAL_AI_STATS_IMPORT_SECRET: "unit-test-private-stats-secret",
    },
    modulesRoot: serverRoot,
    modules: paths.map((path) => ({ type: "ESModule", path })),
    // A deterministic login page lets the refresh test prove that an
    // incomplete/authenticated source never replaces the active snapshot.
    outboundService: async (request) => {
      const url = new URL(request.url);
      if (url.hostname === "api.deepseek.com") {
        return outboundFixture(request);
      }
      if (url.hostname === "127.0.0.1") {
        blockedOffsiteRedirectFetches += 1;
        return new Response("internal endpoint must never be reached");
      }
      if (url.hostname === "sso.passport.yandex.ru") {
        blockedPassportRedirectFetches += 1;
        return new Response("passport endpoint must never be fetched");
      }
      if (url.pathname === "/redirect-offsite") {
        return new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1/private" },
        });
      }
      if (url.pathname === "/redirect-passport") {
        return new Response(null, {
          status: 302,
          headers: {
            location:
              "https://sso.passport.yandex.ru/push?retpath=https%3A%2F%2Fdzen.ru%2Fid%2Ffixture",
          },
        });
      }
      if (url.pathname === "/oversized-channel-page") {
        let chunks = 0;
        return new Response(
          new ReadableStream({
            pull(controller) {
              if (chunks >= 80) {
                controller.close();
                return;
              }
              chunks += 1;
              controller.enqueue(new Uint8Array(65_536).fill(65));
            },
          }),
          { headers: { "content-type": "text/html; charset=utf-8" } },
        );
      }
      if (
        url.pathname === "/test-public-channel" ||
        url.pathname === "/test-public-private-channel" ||
        url.pathname === "/race-public-channel"
      ) {
        if (url.pathname === "/race-public-channel" && racePublicFetchGate) {
          racePublicFetchEntered?.();
          await racePublicFetchGate;
        }
        return new Response(
          `<!doctype html>
           <html><head>
             <title>Verified history channel | Дзен</title>
             <link href="https://dzen.ru${url.pathname}" rel="canonical">
             <meta content="https://cdn.example.test/channel.png" property="og:image">
           </head><body>
             <script type="application/json">{"subscribersCount":${
               url.pathname === "/test-public-private-channel"
                 ? 0
                 : url.pathname === "/race-public-channel"
                   ? 11
                   : 3287
             }}</script>
           </body></html>`,
          { headers: { "content-type": "text/html; charset=utf-8", etag: '"public-v1"' } },
        );
      }
      return new Response(
        '<!doctype html><title>Войти</title><a href="/login?reason=session">Авторизация</a>',
        { headers: { "content-type": "text/html; charset=utf-8" } },
      );
    },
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
  assert.match(html, /Добавить существующий канал/);
  assert.match(html, /У меня уже есть канал в Дзене/);
  assert.match(html, /История для любознательных/);
  assert.match(html, /Средневековье без декораций/);
  assert.match(html, /href="\/projects\/history"/);
  assert.match(html, /href="\/projects\/medieval"/);
  assert.doesNotMatch(html, /Загружаем проект «История»/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Starter Project/i);
});

test("managed Dzen channels have a dedicated statistics workspace", async () => {
  const response = await request("/channels/demo-channel", {
    headers: { accept: "text/html" },
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Загружаем канал и статистику/);
  assert.doesNotMatch(html, /0 подписчик|0 просмотр/iu);

  const workspaceSource = await readFile(
    new URL("../app/channels/[channelId]/workspace.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    workspaceSource,
    /privateConnectionAvailable\s*===\s*true/u,
    "the UI must require an explicit private-connection signal",
  );
  assert.doesNotMatch(
    workspaceSource,
    /sync\.status\s*!==\s*["']connection_required["']/u,
    "an error status must never imply an authenticated cabinet",
  );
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

test("dashboard subscriber aggregate stays unknown until a snapshot has a value", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/aggregate-unknown-channel",
      name: "Unknown subscriber fixture",
    }),
  });
  assert.equal(imported.response.status, 201);
  assert.equal(imported.body.latestSnapshot, null);

  const dashboard = await request("/", { headers: { accept: "text/html" } });
  assert.equal(dashboard.status, 200);
  const html = await dashboard.text();
  assert.match(
    html,
    /channels-dashboard__totals[\s\S]*?<dt>Подписчики<\/dt><dd>—<\/dd>/u,
  );
  assert.doesNotMatch(
    html,
    /channels-dashboard__totals[\s\S]*?<dt>Подписчики<\/dt><dd>0<\/dd>/u,
  );
});

test("existing Dzen channels import as dynamic projects with provenance-safe statistics", async () => {
  const invalid = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://example.com/not-dzen" }),
  });
  assert.equal(invalid.response.status, 400);
  assert.equal(invalid.body.error.code, "invalid_channel_url");
  assert.equal(invalid.body.error.field, "url");

  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/test-public-channel?utm_source=acceptance",
      name: "My existing Dzen channel",
    }),
  });
  assert.equal(imported.response.status, 201);
  assert.equal(imported.body.channel.name, "My existing Dzen channel");
  assert.equal(imported.body.channel.url, "https://dzen.ru/test-public-channel");
  assert.equal(imported.body.channel.projectId, imported.body.channel.id);
  assert.equal(imported.body.channel.route, `/channels/${imported.body.channel.id}`);
  assert.equal(imported.body.channel.status, "connection_required");
  assert.equal(imported.body.sync.status, "connection_required");
  assert.equal(imported.body.sync.privateConnectionAvailable, false);
  assert.equal(imported.body.latestSnapshot.subscribers, 3287);
  assert.equal(imported.body.latestSnapshot.views, null);
  assert.equal(imported.body.latestSnapshot.publications, null);
  assert.equal(imported.body.latestSnapshot.engagementRate, null);
  assert.match(imported.body.sync.message, /Proteus/u);

  const dashboardWithKnownSubscribers = await request("/", {
    headers: { accept: "text/html" },
  });
  const dashboardHtml = await dashboardWithKnownSubscribers.text();
  assert.match(
    dashboardHtml,
    /channels-dashboard__totals[\s\S]*?<dt>Подписчики<\/dt><dd>3\s*287<\/dd>/u,
  );

  const channelId = imported.body.channel.id;
  const workspace = await request(imported.body.channel.route, {
    headers: { accept: "text/html" },
  });
  assert.equal(workspace.status, 200);
  assert.match(await workspace.text(), /Загружаем канал и статистику/u);

  const listed = await json("/api/channels");
  assert.equal(listed.response.status, 200);
  assert.equal(
    listed.body.channels.find((item) => item.channel.id === channelId)
      ?.latestSnapshot.subscribers,
    3287,
  );

  const dashboard = await json("/api/projects");
  assert.equal(
    dashboard.body.projects.some((project) => project.id === channelId),
    false,
    "imported channels have a dedicated list and must not produce a dead project card",
  );

  const stats = await json(`/api/channels/${channelId}/stats`);
  assert.equal(stats.response.status, 200);
  assert.equal(stats.body.snapshots.length, 1);
  assert.equal(stats.body.snapshots[0].provider, "public_dzen");
  assert.equal(stats.body.snapshots[0].completeness, "partial");

  const synced = await json(`/api/channels/${channelId}/sync`, { method: "POST" });
  assert.equal(synced.response.status, 200);
  assert.equal(synced.body.sync.status, "connection_required");
  assert.equal(synced.body.latestSnapshot.subscribers, 3287);

  const duplicate = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://www.dzen.ru/test-public-channel/" }),
  });
  assert.equal(duplicate.response.status, 409);
  assert.equal(duplicate.body.error.code, "channel_already_imported");
  assert.equal(duplicate.body.error.field, "url");
});

test("private Dzen statistics fail closed when authorization is unavailable", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/channel-requires-login",
      name: "Private cabinet channel",
    }),
  });
  assert.equal(imported.response.status, 201);
  assert.equal(imported.body.channel.status, "connection_required");
  assert.equal(imported.body.sync.status, "connection_required");
  assert.equal(imported.body.latestSnapshot, null);
  assert.match(imported.body.sync.message, /авторизац|Proteus/iu);

  const stats = await json(`/api/channels/${imported.body.channel.id}/stats`);
  assert.equal(stats.response.status, 200);
  assert.deepEqual(stats.body.snapshots, []);
  assert.equal(stats.body.latestSnapshot, null);
});

test("private Dzen snapshots require binding, remain idempotent, and preserve zero versus no-data", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/test-public-private-channel",
      name: "Private snapshot fixture",
    }),
  });
  assert.equal(imported.response.status, 201);
  const channelId = imported.body.channel.id;
  const dzenChannelId = imported.body.channel.dzenChannelId;
  assert.equal(imported.body.latestSnapshot.subscribers, 0);

  const bindingBody = {
    profileId: "proteus-profile-fixture",
    dzenChannelId,
    kanalChannelId: channelId,
  };
  const unauthorized = await json(
    `/api/channels/${channelId}/profile-binding`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "binding-unauthorized-1",
      },
      body: JSON.stringify(bindingBody),
    },
  );
  assert.equal(unauthorized.response.status, 401);
  assert.equal(unauthorized.body.error.code, "private_stats_unauthorized");

  const privateHeaders = (idempotencyKey) => ({
    "content-type": "application/json",
    "x-kanal-stats-secret": "unit-test-private-stats-secret",
    "idempotency-key": idempotencyKey,
  });
  const bound = await json(`/api/channels/${channelId}/profile-binding`, {
    method: "POST",
    headers: privateHeaders("binding-fixture-1"),
    body: JSON.stringify(bindingBody),
  });
  assert.equal(bound.response.status, 200);
  assert.equal(bound.body.idempotent, false);
  assert.equal(bound.body.profileBinding.bound, true);
  assert.equal(bound.body.sync.profileBound, true);
  assert.equal(bound.body.sync.privateConnectionAvailable, false);
  assert.doesNotMatch(
    JSON.stringify(bound.body),
    /unit-test-private-stats-secret|proteus-profile-fixture/u,
  );

  const collectedAt = new Date(Date.now() - 60_000).toISOString();
  const from = new Date(Date.parse(collectedAt) - 48 * 60 * 60 * 1_000).toISOString();
  const privateBody = {
    ...bindingBody,
    snapshot: {
      collectedAt,
      status: "ready",
      period: { kind: "realtime", hours: 48, from, to: collectedAt },
      subscribers: { state: "value", value: 0 },
      publications: { state: "value", value: 0 },
      realtime48h: { state: "value", total: 0, hours: 48 },
      monetization: {
        status: "not_connected",
        income: { state: "no_data", valueMinor: null, currency: "RUB" },
      },
      audience: { status: "no_data" },
      provenance: {
        source: "dzen_studio_visible_ui",
        collectorVersion: "integration-fixture",
        page: "combined",
      },
    },
  };
  const snapshotUrl =
    `/api/channels/${channelId}/private-stats/import`;
  const accepted = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-fixture-1"),
    body: JSON.stringify(privateBody),
  });
  assert.equal(accepted.response.status, 200);
  assert.equal(accepted.body.idempotent, false);
  assert.equal(accepted.body.sync.status, "ready");
  assert.equal(accepted.body.sync.privateConnectionAvailable, true);
  assert.equal(accepted.body.latestSnapshot.subscribers, 0);
  assert.equal(accepted.body.latestSnapshot.publications, 0);
  assert.equal(accepted.body.latestSnapshot.realtime48hTotal, 0);
  assert.equal(accepted.body.latestSnapshot.monetization.status, "not_connected");
  assert.equal(accepted.body.latestSnapshot.monetization.incomeMinorUnits, null);
  assert.equal(accepted.body.latestSnapshot.audienceStatus, "no_data");
  assert.equal(accepted.body.latestSnapshot.metricStates.income, "no_data");

  const replay = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-fixture-1"),
    body: JSON.stringify(privateBody),
  });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.idempotent, true);

  const conflictingReplay = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-fixture-1"),
    body: JSON.stringify({
      ...privateBody,
      snapshot: {
        ...privateBody.snapshot,
        subscribers: { state: "value", value: 1 },
      },
    }),
  });
  assert.equal(conflictingReplay.response.status, 409);
  assert.equal(conflictingReplay.body.error.code, "idempotency_key_reused");

  const rejectedRawBrowserData = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-fixture-raw-data"),
    body: JSON.stringify({ ...privateBody, cookies: "must-not-be-accepted" }),
  });
  assert.equal(rejectedRawBrowserData.response.status, 400);
  assert.equal(
    rejectedRawBrowserData.body.error.code,
    "invalid_private_stats_payload",
  );

  const publicSync = await json(`/api/channels/${channelId}/sync`, {
    method: "POST",
  });
  assert.equal(publicSync.response.status, 200);
  assert.equal(publicSync.body.sync.status, "ready");
  assert.equal(publicSync.body.latestSnapshot.publications, 0);
  assert.equal(publicSync.body.latestSnapshot.realtime48hTotal, 0);
  assert.equal(publicSync.body.latestSnapshot.monetization.status, "not_connected");
  assert.equal(publicSync.body.latestSnapshot.cabinetCollectedAt, collectedAt);
  assert.equal(
    publicSync.body.latestSnapshot.fieldFreshness.publications.provider,
    "proteus_session",
  );
  assert.equal(
    publicSync.body.latestSnapshot.fieldFreshness.publications.collectedAt,
    collectedAt,
  );
  assert.equal(
    publicSync.body.latestSnapshot.fieldFreshness.subscribers.provider,
    "public_dzen",
  );

  const unavailableAt = new Date().toISOString();
  const unavailable = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-unavailable-1"),
    body: JSON.stringify({
      ...privateBody,
      snapshot: {
        ...privateBody.snapshot,
        collectedAt: unavailableAt,
        status: "temporarily_unavailable",
        period: {
          kind: "realtime",
          hours: 48,
          from: new Date(
            Date.parse(unavailableAt) - 48 * 60 * 60 * 1_000,
          ).toISOString(),
          to: unavailableAt,
        },
        subscribers: { state: "no_data", value: null },
        publications: { state: "temporarily_unavailable", value: null },
        realtime48h: {
          state: "temporarily_unavailable",
          total: null,
          hours: 48,
        },
        monetization: {
          status: "no_data",
          income: { state: "no_data", valueMinor: null, currency: "RUB" },
        },
        audience: { status: "temporarily_unavailable" },
      },
    }),
  });
  assert.equal(unavailable.response.status, 200);
  assert.equal(unavailable.body.sync.status, "temporarily_unavailable");
  assert.equal(unavailable.body.latestSnapshot.subscribers, null);
  assert.equal(unavailable.body.latestSnapshot.publications, null);
  assert.equal(unavailable.body.latestSnapshot.realtime48hTotal, null);
  assert.equal(
    unavailable.body.latestSnapshot.metricStates.publications,
    "temporarily_unavailable",
  );
  assert.equal(unavailable.body.latestSnapshot.lastKnown.subscribers.value, 0);
  assert.equal(unavailable.body.latestSnapshot.lastKnown.publications.value, 0);
  assert.equal(
    unavailable.body.latestSnapshot.fieldFreshness.publications.collectedAt,
    unavailableAt,
  );
  assert.equal(unavailable.body.latestSnapshot.cabinetCollectedAt, unavailableAt);

  const older = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-older-1"),
    body: JSON.stringify(privateBody),
  });
  assert.equal(older.response.status, 409);
  assert.equal(older.body.error.code, "private_snapshot_not_newer");
  assert.equal(older.body.error.details.ignored, true);
  const olderReplay = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-older-1"),
    body: JSON.stringify(privateBody),
  });
  assert.equal(olderReplay.response.status, 409);
  assert.equal(olderReplay.body.error.code, "private_snapshot_not_newer");
  const equalTimestamp = await json(snapshotUrl, {
    method: "POST",
    headers: privateHeaders("private-snapshot-equal-1"),
    body: JSON.stringify({
      ...privateBody,
      snapshot: {
        ...privateBody.snapshot,
        collectedAt: unavailableAt,
      },
    }),
  });
  assert.equal(equalTimestamp.response.status, 409);
  assert.equal(equalTimestamp.body.error.code, "private_snapshot_not_newer");

  const stats = await json(`/api/channels/${channelId}/stats`);
  assert.equal(stats.body.snapshots.length, 4);
  assert.equal(stats.body.latestSnapshot.provider, "proteus_session");
  assert.equal(stats.body.latestSnapshot.publications, null);
  assert.equal(
    stats.body.latestSnapshot.audienceStatus,
    "temporarily_unavailable",
  );
  assert.equal(stats.body.sync.status, "temporarily_unavailable");
  assert.equal(stats.body.sync.lastSuccessAt, collectedAt);
  assert.equal(stats.body.latestSnapshot.cabinetCollectedAt, unavailableAt);
});

test("a delayed public sync cannot overwrite a concurrent private-ready state", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/race-public-channel",
      name: "Public/private race fixture",
    }),
  });
  assert.equal(imported.response.status, 201);
  const channelId = imported.body.channel.id;
  const dzenChannelId = imported.body.channel.dzenChannelId;
  const headers = (key) => ({
    "content-type": "application/json",
    "x-kanal-stats-secret": "unit-test-private-stats-secret",
    "idempotency-key": key,
  });
  const binding = {
    profileId: "proteus-race-profile",
    dzenChannelId,
    kanalChannelId: channelId,
  };
  const bound = await json(`/api/channels/${channelId}/profile-binding`, {
    method: "POST",
    headers: headers("race-binding-1"),
    body: JSON.stringify(binding),
  });
  assert.equal(bound.response.status, 200);

  let releasePublicFetch;
  racePublicFetchGate = new Promise((resolve) => {
    releasePublicFetch = resolve;
  });
  const publicFetchEntered = new Promise((resolve) => {
    racePublicFetchEntered = resolve;
  });
  const publicSyncPromise = json(`/api/channels/${channelId}/sync`, {
    method: "POST",
  });
  await publicFetchEntered;

  const collectedAt = new Date().toISOString();
  const privateImport = await json(
    `/api/channels/${channelId}/private-stats/import`,
    {
      method: "POST",
      headers: headers("race-private-snapshot-1"),
      body: JSON.stringify({
        ...binding,
        snapshot: {
          collectedAt,
          status: "ready",
          period: {
            kind: "realtime",
            hours: 48,
            from: new Date(
              Date.parse(collectedAt) - 48 * 60 * 60 * 1_000,
            ).toISOString(),
            to: collectedAt,
          },
          subscribers: { state: "value", value: 12 },
          publications: { state: "value", value: 4 },
          realtime48h: { state: "value", total: 9, hours: 48 },
          monetization: {
            status: "connected",
            income: { state: "value", valueMinor: 1234, currency: "RUB" },
          },
          audience: { status: "ready" },
          provenance: {
            source: "dzen_studio_visible_ui",
            collectorVersion: "race-fixture",
            page: "combined",
          },
        },
      }),
    },
  );
  assert.equal(privateImport.response.status, 200);
  assert.equal(privateImport.body.sync.status, "ready");

  releasePublicFetch();
  const publicSync = await publicSyncPromise;
  racePublicFetchGate = null;
  racePublicFetchEntered = null;
  assert.equal(publicSync.response.status, 200);
  assert.equal(publicSync.body.sync.status, "ready");
  assert.equal(publicSync.body.channel.status, "connected");
  assert.equal(publicSync.body.latestSnapshot.publications, 4);
  assert.equal(publicSync.body.latestSnapshot.realtime48hTotal, 9);
  assert.equal(
    publicSync.body.latestSnapshot.monetization.incomeMinorUnits,
    1234,
  );
  assert.equal(publicSync.body.latestSnapshot.cabinetCollectedAt, collectedAt);
});

test("public Dzen synchronization rejects offsite redirects before fetching them", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/redirect-offsite",
      name: "Redirect safety fixture",
    }),
  });

  assert.equal(imported.response.status, 201);
  assert.equal(imported.body.channel.status, "error");
  assert.equal(imported.body.sync.status, "error");
  assert.equal(imported.body.sync.privateConnectionAvailable, false);
  assert.equal(imported.body.latestSnapshot, null);
  assert.equal(blockedOffsiteRedirectFetches, 0);
});

test("Yandex Passport redirects request authorization without fetching the SSO host", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/redirect-passport",
      name: "Passport redirect fixture",
    }),
  });

  assert.equal(imported.response.status, 201);
  assert.equal(imported.body.channel.status, "connection_required");
  assert.equal(imported.body.sync.status, "connection_required");
  assert.equal(imported.body.sync.privateConnectionAvailable, false);
  assert.equal(imported.body.latestSnapshot, null);
  assert.match(imported.body.sync.message, /авторизац/iu);
  assert.equal(blockedPassportRedirectFetches, 0);
});

test("public Dzen synchronization stops reading chunked HTML at the byte limit", async () => {
  const imported = await json("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://dzen.ru/oversized-channel-page",
      name: "Response limit fixture",
    }),
  });

  assert.equal(imported.response.status, 201);
  assert.equal(imported.body.channel.status, "error");
  assert.equal(imported.body.sync.status, "error");
  assert.equal(imported.body.latestSnapshot, null);
  assert.match(imported.body.sync.message, /5 МБ/u);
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

test("DeepSeek competitor analysis uses the compact active corpus and persists provider usage", async () => {
  const analysis = await postProjectAction("medieval", {
    action: "analyze_competitors_ai",
    model: "deepseek-v4-pro",
  });

  assert.equal(analysis.response.status, 200);
  assert.equal(analysis.body.result.provider, "deepseek");
  assert.equal(analysis.body.result.model, "deepseek-v4-pro");
  assert.equal(analysis.body.result.analysis.clusters[0].key, "fixture-topic");
  assert.ok(analysis.body.result.corpus.channelCount > 0);
  assert.ok(analysis.body.result.corpus.articleCount <= 4_000);
  assert.deepEqual(analysis.body.result.usage, {
    inputTokens: 1_000,
    outputTokens: 100,
    totalTokens: 1_100,
    cachedInputTokens: 0,
    uncachedInputTokens: 1_000,
    reasoningTokens: 20,
  });
  assert.equal(analysis.body.result.cost.currency, "CNY");
  assert.equal(analysis.body.result.cost.costMicrounits, 3_600);

  const after = (await json("/api/projects/medieval")).body;
  const event = after.costs.events.find(
    (candidate) => candidate.action === "competitor_analysis",
  );
  assert.equal(event.provider, "deepseek");
  assert.equal(event.model, "deepseek-v4-pro");
  assert.equal(event.currency, "CNY");
  assert.equal(event.costMicrounits, 3_600);
  assert.doesNotMatch(JSON.stringify(event.metadata), /Fixture analysis/);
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
    access(new URL("../dist/.openai/drizzle/0002_lively_nebula.sql", import.meta.url)),
    access(new URL("../dist/.openai/drizzle/0003_private_dzen_stats.sql", import.meta.url)),
    access(new URL("../public/kanal-ai.ico", import.meta.url)),
    access(new URL("../public/kanal-ai.png", import.meta.url)),
    access(new URL("../public/og.png", import.meta.url)),
  ]);
});
