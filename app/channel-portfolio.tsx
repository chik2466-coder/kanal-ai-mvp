"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";

type ProjectSummary = {
  id: string;
  slug: string;
  name: string;
  niche: string;
  status: string;
  sourceLabel: string;
  updatedAt: string;
  competitorCount: number;
  articleCount: number;
  qualifiedCount: number;
  planCount: number;
};

type ChannelSyncStatus =
  | "checking"
  | "syncing"
  | "ready"
  | "connected"
  | "stale"
  | "temporarily_unavailable"
  | "connection_required"
  | "error";

type ImportedChannel = {
  id: string;
  name: string;
  url: string;
  niche?: string | null;
  status: ChannelSyncStatus;
  sourceLabel?: string;
  updatedAt: string;
  route?: string;
  avatarUrl?: string | null;
  latestSnapshot?: ChannelSnapshot | null;
};

type ChannelSnapshot = {
  subscribers?: number | null;
  views?: number | null;
  publications?: number | null;
  engagementRate?: number | null;
  capturedAt: string;
};

type ImportResponse = {
  channel: Omit<ImportedChannel, "latestSnapshot"> & { projectId?: string };
  sync: {
    status: ChannelSyncStatus;
    message?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
  };
  latestSnapshot?: ChannelSnapshot | null;
};

type ChannelListItem = {
  channel: Omit<ImportedChannel, "latestSnapshot">;
  sync: ImportResponse["sync"];
  latestSnapshot?: ChannelSnapshot | null;
};

type ErrorResponse = {
  error?: {
    code?: string;
    message?: string;
    field?: "url" | "name";
  };
};

function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("ru-RU").format(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "нет данных";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function channelWord(value: number) {
  const mod100 = value % 100;
  const mod10 = value % 10;
  if (mod100 >= 11 && mod100 <= 14) return "каналов";
  if (mod10 === 1) return "канал";
  if (mod10 >= 2 && mod10 <= 4) return "канала";
  return "каналов";
}

function formatStatus(value: string) {
  const labels: Record<string, string> = {
    active: "Активен",
    ready: "Готов к работе",
    research: "Исследование",
    draft: "Черновик",
  };
  return labels[value] ?? "В работе";
}

function importedStatus(status: ChannelSyncStatus) {
  const values: Record<
    ChannelSyncStatus,
    { label: string; tone: "ready" | "running" | "attention" | "failed" }
  > = {
    checking: { label: "Проверяем канал", tone: "running" },
    syncing: { label: "Обновляем данные", tone: "running" },
    ready: { label: "Статистика обновлена", tone: "ready" },
    connected: { label: "Канал подключён", tone: "ready" },
    stale: { label: "Данные устарели", tone: "attention" },
    temporarily_unavailable: {
      label: "Дзен временно недоступен",
      tone: "attention",
    },
    connection_required: { label: "Подключите профиль Дзена", tone: "attention" },
    error: { label: "Ошибка синхронизации", tone: "failed" },
  };
  return values[status];
}

function validateDzenUrl(value: string) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLocaleLowerCase();
    const isDzen = hostname === "dzen.ru" || hostname === "www.dzen.ru";
    if (!isDzen || parsed.protocol !== "https:") {
      return "Укажите HTTPS-ссылку на канал в dzen.ru.";
    }
    if (parsed.pathname === "/" || !parsed.pathname) {
      return "Нужна ссылка на конкретный канал, а не на главную страницу Дзена.";
    }
    return "";
  } catch {
    return "Проверьте ссылку — она должна начинаться с https://.";
  }
}

export default function ChannelPortfolio({
  initialProjects,
  initialChannels,
}: {
  initialProjects: ProjectSummary[];
  initialChannels: ChannelListItem[];
}) {
  const [importedChannels, setImportedChannels] = useState<ImportedChannel[]>(
    initialChannels.map((item) => ({
      ...item.channel,
      status: item.sync.status,
      route: item.channel.route || `/channels/${item.channel.id}`,
      latestSnapshot: item.latestSnapshot ?? null,
    })),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [formState, setFormState] = useState<"idle" | "checking" | "success" | "error">(
    "idle",
  );
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<ImportResponse | null>(null);

  const totalChannels = initialProjects.length + importedChannels.length;
  const articleCount = initialProjects.reduce(
    (total, project) => total + project.articleCount,
    0,
  );
  const competitorCount = initialProjects.reduce(
    (total, project) => total + project.competitorCount,
    0,
  );
  const subscribers = useMemo(
    () => {
      const knownValues = importedChannels
        .map((channel) => channel.latestSnapshot?.subscribers)
        .filter((value): value is number => value !== null && value !== undefined);
      return knownValues.length
        ? knownValues.reduce((total, value) => total + value, 0)
        : null;
    },
    [importedChannels],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && formState !== "checking") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formState, isOpen]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/channels", { headers: { accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as {
          channels?: ChannelListItem[];
        };
      })
      .then((payload) => {
        if (cancelled || !payload?.channels) return;
        setImportedChannels(
          payload.channels.map((item) => ({
            ...item.channel,
            status: item.sync.status,
            route: item.channel.route || `/channels/${item.channel.id}`,
            latestSnapshot: item.latestSnapshot ?? null,
          })),
        );
      })
      .catch(() => {
        // Existing project cards remain usable if the managed-channel endpoint
        // is temporarily unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function openImporter() {
    setFormState("idle");
    setFieldError("");
    setSubmitError("");
    setResult(null);
    setIsOpen(true);
  }

  function resetImporter() {
    setUrl("");
    setName("");
    setFieldError("");
    setSubmitError("");
    setResult(null);
    setFormState("idle");
  }

  async function importChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedUrl = url.trim();
    const validationError = validateDzenUrl(normalizedUrl);
    if (validationError) {
      setFieldError(validationError);
      return;
    }

    setFieldError("");
    setSubmitError("");
    setFormState("checking");

    try {
      const response = await fetch("/api/channels", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: normalizedUrl,
          ...(name.trim() ? { name: name.trim() } : {}),
        }),
      });
      const payload = (await response.json()) as ImportResponse & ErrorResponse;
      if (!response.ok || !payload.channel || !payload.sync) {
        const message =
          payload.error?.message ??
          "Не удалось проверить канал. Попробуйте ещё раз.";
        if (payload.error?.field === "url") setFieldError(message);
        else setSubmitError(message);
        setFormState("error");
        return;
      }

      const imported: ImportedChannel = {
        ...payload.channel,
        status: payload.sync.status,
        route:
          payload.channel.route ??
          (payload.channel.projectId
            ? `/projects/${payload.channel.projectId}`
            : `/channels/${payload.channel.id}`),
        latestSnapshot: payload.latestSnapshot ?? null,
      };
      setImportedChannels((current) => [
        imported,
        ...current.filter((channel) => channel.id !== imported.id),
      ]);
      setResult(payload);
      setFormState("success");
    } catch {
      setSubmitError(
        "Сервис проверки сейчас недоступен. Введённые данные сохранены — повторите попытку.",
      );
      setFormState("error");
    }
  }

  return (
    <main className="channels-dashboard">
      <header className="channels-dashboard__topbar">
        <Link className="brand channels-dashboard__brand" href="/">
          <span className="brand-mark" aria-hidden="true"><i /><b /></span>
          <span>
            <strong>КАНАЛ/AI</strong>
            <small>Редакционная система</small>
          </span>
          <em>LIVE</em>
        </Link>
        <div className="channels-dashboard__top-actions">
          <span className="channels-dashboard__count">
            {totalChannels} {channelWord(totalChannels)}
          </span>
          <button className="button button--primary" type="button" onClick={openImporter}>
            <span aria-hidden="true">+</span>
            Добавить существующий канал
          </button>
        </div>
      </header>

      <section className="channels-dashboard__hero" aria-labelledby="dashboard-title">
        <div>
          <span className="channels-dashboard__eyebrow">Панель управления</span>
          <h1 id="dashboard-title">Все каналы</h1>
          <p>
            Подключите уже работающий канал или выберите проект, чтобы продолжить
            исследование ниши, анализ конкурентов и работу с контент-планом.
          </p>
          <button
            className="button button--secondary channels-dashboard__hero-action"
            type="button"
            onClick={openImporter}
          >
            У меня уже есть канал в Дзене
          </button>
        </div>
        <dl className="channels-dashboard__totals" aria-label="Сводка по всем каналам">
          <div><dt>Каналы</dt><dd>{totalChannels}</dd></div>
          <div><dt>Конкуренты</dt><dd>{formatNumber(competitorCount)}</dd></div>
          <div>
            <dt>{importedChannels.length ? "Подписчики" : "Материалы базы"}</dt>
            <dd>{formatNumber(importedChannels.length ? subscribers : articleCount)}</dd>
          </div>
        </dl>
      </section>

      <section className="channel-card-grid" aria-label="Каналы">
        {importedChannels.map((channel) => {
          const status = importedStatus(channel.status);
          return (
            <article className="channel-card channel-card--connected" key={`channel:${channel.id}`}>
              <div className="channel-card__header">
                <span className="channel-card__mark" aria-hidden="true">
                  {channel.name.trim().charAt(0).toLocaleUpperCase("ru-RU") || "Д"}
                </span>
                <span className={`channel-card__status channel-card__status--${status.tone}`}>
                  <i aria-hidden="true" />
                  {status.label}
                </span>
              </div>
              <div className="channel-card__body">
                <span className="channel-card__number">Подключённый Дзен-канал</span>
                <h2>{channel.name}</h2>
                <p>{channel.niche || "Ниша определится после первой синхронизации"}</p>
              </div>
              <dl className="channel-card__metrics">
                <div>
                  <dt>Подписчики</dt>
                  <dd>{formatNumber(channel.latestSnapshot?.subscribers)}</dd>
                </div>
                <div>
                  <dt>Просмотры</dt>
                  <dd>{formatNumber(channel.latestSnapshot?.views)}</dd>
                </div>
                <div>
                  <dt>Публикации</dt>
                  <dd>{formatNumber(channel.latestSnapshot?.publications)}</dd>
                </div>
              </dl>
              <div className="channel-card__footer">
                <span>
                  {channel.latestSnapshot
                    ? `Статистика на ${formatDate(channel.latestSnapshot.capturedAt)}`
                    : "Ожидает первую синхронизацию"}
                  <small>{channel.sourceLabel || channel.url}</small>
                </span>
                <Link className="button button--primary" href={channel.route || `/channels/${channel.id}`}>
                  Открыть канал
                </Link>
              </div>
            </article>
          );
        })}

        {initialProjects.map((project, index) => (
          <article className="channel-card" key={project.id}>
            <div className="channel-card__header">
              <span className="channel-card__mark" aria-hidden="true">
                {project.name.trim().charAt(0).toLocaleUpperCase("ru-RU")}
              </span>
              <span className="channel-card__status">
                <i aria-hidden="true" />
                {formatStatus(project.status)}
              </span>
            </div>
            <div className="channel-card__body">
              <span className="channel-card__number">
                Проект {String(index + 1).padStart(2, "0")}
              </span>
              <h2>{project.name}</h2>
              <p>{project.niche}</p>
            </div>
            <dl className="channel-card__metrics">
              <div><dt>Конкуренты</dt><dd>{formatNumber(project.competitorCount)}</dd></div>
              <div><dt>Корпус</dt><dd>{formatNumber(project.articleCount)}</dd></div>
              <div><dt>Темы</dt><dd>{formatNumber(project.planCount)}</dd></div>
            </dl>
            <div className="channel-card__footer">
              <span>
                Обновлён {formatDate(project.updatedAt)}
                <small>{project.sourceLabel}</small>
              </span>
              <Link className="button button--primary" href={`/projects/${project.id}`}>
                Открыть проект
              </Link>
            </div>
          </article>
        ))}
      </section>

      <aside className="channels-dashboard__next" aria-label="Создание нового канала">
        <span className="channels-dashboard__next-mark" aria-hidden="true">+</span>
        <div>
          <strong>Создать новый канал</strong>
          <p>Выбор ниши, анализ конкурентов и подготовка оформления с нуля.</p>
        </div>
        <span className="channels-dashboard__next-state">В очереди</span>
      </aside>

      {isOpen ? (
        <div
          className="channel-import-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && formState !== "checking") {
              setIsOpen(false);
            }
          }}
        >
          <section
            aria-describedby="channel-import-description"
            aria-labelledby="channel-import-title"
            aria-modal="true"
            className="channel-import-modal"
            role="dialog"
          >
            <button
              aria-label="Закрыть"
              className="channel-import-modal__close"
              disabled={formState === "checking"}
              onClick={() => setIsOpen(false)}
              type="button"
            >
              ×
            </button>

            {formState === "success" && result ? (
              <div className="channel-import-result" role="status">
                <span className="channel-import-result__mark" aria-hidden="true">✓</span>
                <span className="modal-kicker">Канал добавлен</span>
                <h2 id="channel-import-title">{result.channel.name}</h2>
                <p id="channel-import-description">
                  {result.sync.status === "connection_required"
                    ? result.sync.message ||
                      "Публичные данные сохранены. Подключите профиль Дзена, чтобы загрузить приватную статистику кабинета."
                    : result.sync.message ||
                      "Первая статистика сохранена и будет обновляться автоматически."}
                </p>
                <div className="channel-import-result__actions">
                  <Link
                    className="button button--primary"
                    href={
                      result.channel.route ??
                      (result.channel.projectId
                        ? `/projects/${result.channel.projectId}`
                        : `/channels/${result.channel.id}`)
                    }
                  >
                    Перейти к каналу
                  </Link>
                  <button className="button button--secondary" type="button" onClick={resetImporter}>
                    Добавить ещё
                  </button>
                </div>
              </div>
            ) : (
              <>
                <span className="modal-kicker">Импорт работающего канала</span>
                <h2 id="channel-import-title">Добавить канал из Дзена</h2>
                <p id="channel-import-description">
                  Вставьте публичную ссылку. Мы проверим канал, сохраним его в панели
                  и запустим загрузку доступной статистики.
                </p>

                <form className="channel-import-form" onSubmit={importChannel}>
                  <label htmlFor="existing-channel-url">
                    Ссылка на канал
                    <input
                      aria-describedby={fieldError ? "existing-channel-url-error" : undefined}
                      aria-invalid={Boolean(fieldError)}
                      autoComplete="url"
                      autoFocus
                      disabled={formState === "checking"}
                      id="existing-channel-url"
                      onChange={(event) => {
                        setUrl(event.target.value);
                        if (fieldError) setFieldError("");
                      }}
                      placeholder="https://dzen.ru/id/..."
                      required
                      type="url"
                      value={url}
                    />
                  </label>
                  {fieldError ? (
                    <p className="field-error" id="existing-channel-url-error">
                      {fieldError}
                    </p>
                  ) : null}

                  <label htmlFor="existing-channel-name">
                    Название
                    <small>необязательно — попробуем определить автоматически</small>
                    <input
                      autoComplete="off"
                      disabled={formState === "checking"}
                      id="existing-channel-name"
                      maxLength={120}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Например, Хроники Средневековья"
                      type="text"
                      value={name}
                    />
                  </label>

                  <div className="channel-import-form__note">
                    <strong>Что произойдёт</strong>
                    <span>Проверим ссылку → создадим карточку → подтянем статистику</span>
                  </div>

                  {submitError ? (
                    <div className="channel-import-form__error" role="alert">
                      <strong>Канал пока не добавлен</strong>
                      <span>{submitError}</span>
                    </div>
                  ) : null}

                  <button
                    className="button button--primary button--full"
                    disabled={formState === "checking"}
                    type="submit"
                  >
                    {formState === "checking" ? (
                      <>
                        <span className="channel-import-spinner" aria-hidden="true" />
                        Проверяем канал и подключаем статистику…
                      </>
                    ) : formState === "error" ? (
                      "Повторить проверку"
                    ) : (
                      "Добавить и загрузить статистику"
                    )}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
