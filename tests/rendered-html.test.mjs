import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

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

test("keeps product metadata, launcher assets, and MVP interactions", async () => {
  const [page, layout, packageJson, readme, launcher] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../README.md", import.meta.url), "utf8"),
    readFile(new URL("../launch-kanal-ai.cmd", import.meta.url), "utf8"),
  ]);

  assert.match(page, /^"use client";/);
  assert.match(page, /setFeedbackOpen\(true\)/);
  assert.match(page, /setScheduleOpen\(true\)/);
  assert.match(page, /Project Brain/);
  assert.match(page, /Запустить и открыть статью 1/);
  assert.match(layout, /lang="ru"/);
  assert.match(layout, /kanal-ai\.ico/);
  assert.match(layout, /og\.png/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(readme, /Быстрый запуск в Windows/);
  assert.match(launcher, /npm run dev/);

  await Promise.all([
    access(new URL("../public/kanal-ai.ico", import.meta.url)),
    access(new URL("../public/kanal-ai.png", import.meta.url)),
    access(new URL("../public/og.png", import.meta.url)),
  ]);
});
