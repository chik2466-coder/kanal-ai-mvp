import Link from "next/link";
import { redirect } from "next/navigation";

import { getProjectSummaries } from "../lib/project-list";

function formatNumber(value: number) {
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

function formatStatus(value: string) {
  const labels: Record<string, string> = {
    active: "Активен",
    ready: "Готов к работе",
    research: "Исследование",
    draft: "Черновик",
  };
  return labels[value] ?? "В работе";
}

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  const requestedProject = (await searchParams).project;
  if (requestedProject === "history" || requestedProject === "medieval") {
    redirect(`/projects/${requestedProject}`);
  }

  const projects = await getProjectSummaries();
  const articleCount = projects.reduce((total, project) => total + project.articleCount, 0);
  const competitorCount = projects.reduce(
    (total, project) => total + project.competitorCount,
    0,
  );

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
        <span className="channels-dashboard__count">
          {projects.length} {projects.length === 1 ? "канал" : "канала"}
        </span>
      </header>

      <section className="channels-dashboard__hero" aria-labelledby="dashboard-title">
        <div>
          <span className="channels-dashboard__eyebrow">Панель управления</span>
          <h1 id="dashboard-title">Все каналы</h1>
          <p>
            Выберите канал, чтобы продолжить исследование ниши, работу с конкурентами,
            контент-планом и памятью проекта.
          </p>
        </div>
        <dl className="channels-dashboard__totals" aria-label="Сводка по всем каналам">
          <div><dt>Проекты</dt><dd>{projects.length}</dd></div>
          <div><dt>Конкуренты</dt><dd>{formatNumber(competitorCount)}</dd></div>
          <div><dt>Материалы базы</dt><dd>{formatNumber(articleCount)}</dd></div>
        </dl>
      </section>

      <section className="channel-card-grid" aria-label="Каналы">
        {projects.map((project, index) => (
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
                Канал {String(index + 1).padStart(2, "0")}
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
                Открыть канал
              </Link>
            </div>
          </article>
        ))}
      </section>

      <aside className="channels-dashboard__next" aria-label="Создание нового канала">
        <span className="channels-dashboard__next-mark" aria-hidden="true">+</span>
        <div>
          <strong>Новый канал</strong>
          <p>Мастер создания будет следующим рабочим этапом MVP.</p>
        </div>
        <span className="channels-dashboard__next-state">В очереди</span>
      </aside>
    </main>
  );
}
