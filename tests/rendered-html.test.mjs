import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

import {
  AGENT_MEMORY_SCHEMA_VERSION,
  AGENT_MEMORY_STORAGE_KEY,
  parseAgentMemory,
  readAgentMemory,
  writeAgentMemory,
} from "../app/agent-memory.mjs";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the KANAL AI product shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="ru">/i);
  assert.match(html, /<title>КАНАЛ\/AI — редакционная система для Дзена<\/title>/i);
  assert.match(html, /Канал готов к запуску на 68%/);
  assert.match(html, /Исследование/);
  assert.match(html, /Конкуренты/);
  assert.match(html, /Контент-план/);
  assert.match(html, /Память/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Starter Project/i);
});

test("persists versioned agent memory and fails safely on bad storage data", () => {
  const values = new Map();
  const storage = {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
  const memory = {
    feedbackCount: 13,
    agentRules: [
      {
        id: 7,
        title: "Без кликбейта",
        detail: "Подтверждено пользователем",
        scope: "Проект",
        enabled: true,
      },
    ],
    feedbackHistory: [
      { id: 1700000000000, text: "Пиши короче", scope: "Проект" },
    ],
  };

  assert.equal(writeAgentMemory(storage, memory), true);
  const raw = values.get(AGENT_MEMORY_STORAGE_KEY);
  assert.equal(JSON.parse(raw).version, AGENT_MEMORY_SCHEMA_VERSION);
  assert.deepEqual(readAgentMemory(storage), memory);

  assert.equal(parseAgentMemory("not json"), null);
  assert.equal(
    parseAgentMemory(JSON.stringify({ ...JSON.parse(raw), version: 999 })),
    null,
  );
  values.set(AGENT_MEMORY_STORAGE_KEY, JSON.stringify({ version: 1 }));
  assert.equal(readAgentMemory(storage), null);

  const blockedStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
  };
  assert.equal(readAgentMemory(blockedStorage), null);
  assert.equal(writeAgentMemory(blockedStorage, memory), false);
});

test("keeps product metadata, launcher assets, and MVP interactions", async () => {
  const [page, layout, packageJson, readme, launcher, silentLauncher, shortcutInstaller] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../README.md", import.meta.url), "utf8"),
    readFile(new URL("../launch-kanal-ai.cmd", import.meta.url), "utf8"),
    readFile(new URL("../launch-kanal-ai.vbs", import.meta.url), "utf8"),
    readFile(new URL("../install-kanal-shortcut.ps1", import.meta.url), "utf8"),
  ]);

  assert.match(page, /^"use client";/);
  assert.match(page, /setFeedbackOpen\(true\)/);
  assert.match(page, /setAgentRules\(\(items\) => \[/);
  assert.match(page, /setFeedbackHistory/);
  assert.match(page, /readAgentMemory\(window\.localStorage\)/);
  assert.match(page, /writeAgentMemory\(window\.localStorage/);
  assert.match(page, /if \(!agentMemoryHydrated\) return/);
  assert.match(page, /Добавлено из подтверждённого замечания пользователя/);
  assert.match(page, /setScheduleOpen\(true\)/);
  assert.match(page, /Project Brain/);
  assert.match(page, /Запустить и открыть статью 1/);
  assert.match(layout, /lang="ru"/);
  assert.match(layout, /kanal-ai\.ico/);
  assert.match(layout, /og\.png/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(readme, /Быстрый запуск в Windows/);
  assert.match(launcher, /npm(?:\.cmd)? run dev/);
  assert.match(launcher, /proteus-ui\.cmd/i);
  assert.match(launcher, /PROTEUS_KANAL_AI_URL/);
  assert.match(launcher, /Content -match '<title>\[\^<\]\+\/AI'/);
  assert.match(silentLauncher, /launch-kanal-ai\.cmd/i);
  assert.match(silentLauncher, /shell\.Run\(.+0, True\)/);
  assert.match(silentLauncher, /MsgBox/);
  assert.match(shortcutInstaller, /KANAL AI\.lnk/);

  await Promise.all([
    access(new URL("../public/kanal-ai.ico", import.meta.url)),
    access(new URL("../public/kanal-ai.png", import.meta.url)),
    access(new URL("../public/og.png", import.meta.url)),
  ]);
});
