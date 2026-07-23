"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type SyncStatus =
  | "checking"
  | "syncing"
  | "ready"
  | "connected"
  | "connection_required"
  | "error";

type Channel = {
  id: string;
  name: string;
  url: string;
  niche?: string | null;
  status: SyncStatus;
  sourceLabel?: string;
  updatedAt: string;
  avatarUrl?: string | null;
};

type Snapshot = {
  subscribers?: number | null;
  views?: number | null;
  publications?: number | null;
  engagementRate?: number | null;
  capturedAt: string;
};

type ChannelEnvelope = {
  channel: Channel;
  sync: {
    status: SyncStatus;
    privateConnectionAvailable?: boolean;
    message?: string;
    startedAt?: string | null;
    finishedAt?: string | null;
  };
  latestSnapshot?: Snapshot | null;
  snapshots?: Snapshot[];
};

function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("ru-RU").format(value);
}

function formatPercent(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return `${new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 1,
  }).format(value)}%`;
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "ещё не обновлялась";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "нет данных";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function statusPresentation(status: SyncStatus) {
  const states: Record<
    SyncStatus,
    { label: string; tone: "ready" | "running" | "attention" | "failed" }
  > = {
    checking: { label: "Проверяем канал", tone: "running" },
    syncing: { label: "Загружаем статистику", tone: "running" },
    ready: { label: "Данные актуальны", tone: "ready" },
    connected: { label: "Профиль подключён", tone: "ready" },
    connection_required: {
      label: "Подключите профиль Дзена",
      tone: "attention",
    },
    error: { label: "Ошибка синхронизации", tone: "failed" },
  };
  return states[status];
}

export default function ExistingChannelWorkspace({
  channelId,
}: {
  channelId: string;
}) {
  const [data, setData] = useState<ChannelEnvelope | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/channels/${encodeURIComponent(channelId)}/stats`,
        { headers: { accept: "application/json" } },
      );
      const payload = (await response.json()) as ChannelEnvelope & {
        error?: { message?: string };
      };
      if (!response.ok || !payload.channel) {
        throw new Error(payload.error?.message || "Канал не найден.");
      }
      setData(payload);
      setLoadState("ready");
      setError("");
    } catch (requestError) {
      setLoadState("error");
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Не удалось загрузить канал.",
      );
    }
  }, [channelId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function synchronize() {
    setIsSyncing(true);
    setError("");
    try {
      const response = await fetch(
        `/api/channels/${encodeURIComponent(channelId)}/sync`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      const payload = (await response.json()) as ChannelEnvelope & {
        error?: { message?: string };
      };
      if (!response.ok || !payload.channel || !payload.sync) {
        throw new Error(
          payload.error?.message || "Не удалось обновить статистику.",
        );
      }
      setData((current) => ({
        ...payload,
        snapshots: payload.snapshots ?? current?.snapshots ?? [],
      }));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Не удалось обновить статистику.",
      );
    } finally {
      setIsSyncing(false);
    }
  }

  if (loadState === "loading") {
    return (
      <main className="managed-channel managed-channel--center">
        <span className="channel-import-spinner channel-import-spinner--dark" aria-hidden="true" />
        <strong>Загружаем канал и статистику…</strong>
      </main>
    );
  }

  if (loadState === "error" || !data) {
    return (
      <main className="managed-channel managed-channel--center">
        <span className="managed-channel__error-mark" aria-hidden="true">!</span>
        <h1>Канал не открылся</h1>
        <p>{error}</p>
        <div className="managed-channel__center-actions">
          <button className="button button--primary" type="button" onClick={() => void load()}>
            Повторить
          </button>
          <Link className="button button--secondary" href="/">Ко всем каналам</Link>
        </div>
      </main>
    );
  }

  const status = statusPresentation(data.sync.status);
  const hasPrivateConnection = data.sync.privateConnectionAvailable === true;
  const needsProfile = !hasPrivateConnection;
  const snapshot = data.latestSnapshot;

  return (
    <main className="managed-channel">
      <header className="managed-channel__topbar">
        <Link className="brand channels-dashboard__brand" href="/">
          <span className="brand-mark" aria-hidden="true"><i /><b /></span>
          <span>
            <strong>КАНАЛ/AI</strong>
            <small>Редакционная система</small>
          </span>
        </Link>
        <Link className="button button--secondary" href="/">← Все каналы</Link>
      </header>

      <section className="managed-channel__heading">
        <div>
          <span className="channels-dashboard__eyebrow">Подключённый Дзен-канал</span>
          <h1>{data.channel.name}</h1>
          <p>{data.channel.niche || "Ниша будет определена после анализа публикаций"}</p>
        </div>
        <div className="managed-channel__heading-actions">
          <span className={`managed-channel__status managed-channel__status--${status.tone}`}>
            <i aria-hidden="true" />
            {status.label}
          </span>
          <a
            className="button button--secondary"
            href={data.channel.url}
            rel="noreferrer"
            target="_blank"
          >
            Открыть в Дзене ↗
          </a>
        </div>
      </section>

      {error ? (
        <div className="managed-channel__inline-error" role="alert">
          <strong>Синхронизация не завершена</strong>
          <span>{error}</span>
        </div>
      ) : null}

      <section className="managed-channel__connection" aria-labelledby="connection-title">
        <div className="managed-channel__connection-copy">
          <span className="card-kicker">Два уровня данных</span>
          <h2 id="connection-title">
            {needsProfile
              ? "Публичный канал найден. Подключите профиль для полной статистики."
              : "Публичные данные и статистика кабинета подключены."}
          </h2>
          <p>
            {data.sync.message ||
              (needsProfile
                ? "Откройте авторизованный профиль Дзена в Proteus и повторите синхронизацию. До этого неизвестные показатели остаются пустыми."
                : "Система регулярно сохраняет снимки показателей и показывает изменения во времени.")}
          </p>
        </div>
        <ol className="managed-channel__steps">
          <li className="is-done">
            <span>1</span>
            <div>
              <strong>Публичные данные</strong>
              <small>URL и доступные показатели сохранены</small>
            </div>
          </li>
          <li className={needsProfile ? "is-current" : "is-done"}>
            <span>2</span>
            <div>
              <strong>Профиль Дзена</strong>
              <small>
                {needsProfile
                  ? "Требуется авторизованная сессия"
                  : "Авторизованная сессия доступна"}
              </small>
            </div>
          </li>
        </ol>
        <button
          className="button button--primary"
          disabled={isSyncing}
          onClick={synchronize}
          type="button"
        >
          {isSyncing ? (
            <>
              <span className="channel-import-spinner" aria-hidden="true" />
              Проверяем профиль…
            </>
          ) : needsProfile ? (
            "Проверить профиль и обновить"
          ) : (
            "Обновить статистику"
          )}
        </button>
      </section>

      <section className="managed-channel__stats" aria-labelledby="stats-title">
        <div className="managed-channel__section-header">
          <div>
            <span className="card-kicker">Последний снимок</span>
            <h2 id="stats-title">Статистика канала</h2>
          </div>
          <span>
            Обновлено: {formatDateTime(snapshot?.capturedAt ?? data.sync.finishedAt)}
          </span>
        </div>
        <div className="managed-channel__metric-grid">
          <article>
            <span>Подписчики</span>
            <strong>{formatNumber(snapshot?.subscribers)}</strong>
            <small>публичные данные</small>
          </article>
          <article className={needsProfile ? "is-locked" : ""}>
            <span>Публикации</span>
            <strong>{formatNumber(snapshot?.publications)}</strong>
            <small>{needsProfile ? "нужен профиль Дзена" : "данные кабинета"}</small>
          </article>
          <article className={needsProfile ? "is-locked" : ""}>
            <span>Просмотры</span>
            <strong>{formatNumber(snapshot?.views)}</strong>
            <small>{needsProfile ? "нужен профиль Дзена" : "данные кабинета"}</small>
          </article>
          <article className={needsProfile ? "is-locked" : ""}>
            <span>Вовлечённость</span>
            <strong>{formatPercent(snapshot?.engagementRate)}</strong>
            <small>{needsProfile ? "нужен профиль Дзена" : "данные кабинета"}</small>
          </article>
        </div>
        {needsProfile ? (
          <p className="managed-channel__unknown-note">
            «—» означает, что показатель ещё не получен. Мы не подставляем нули
            вместо отсутствующей статистики.
          </p>
        ) : null}
      </section>

      <section className="managed-channel__history" aria-labelledby="history-title">
        <div className="managed-channel__section-header">
          <div>
            <span className="card-kicker">Динамика</span>
            <h2 id="history-title">История обновлений</h2>
          </div>
          <span>{data.snapshots?.length ?? (snapshot ? 1 : 0)} снимков</span>
        </div>
        {data.snapshots?.length || snapshot ? (
          <div className="managed-channel__snapshot-list">
            {(data.snapshots?.length ? data.snapshots : snapshot ? [snapshot] : []).map(
              (item, index) => (
                <div key={`${item.capturedAt}:${index}`}>
                  <time>{formatDateTime(item.capturedAt)}</time>
                  <span>{formatNumber(item.subscribers)} подписчиков</span>
                  <span>{formatNumber(item.views)} просмотров</span>
                </div>
              ),
            )}
          </div>
        ) : (
          <div className="history-empty">
            Первый снимок появится после успешной синхронизации.
          </div>
        )}
      </section>
    </main>
  );
}
