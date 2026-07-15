"use client";

import { useEffect, useMemo, useState } from "react";

import { readAgentMemory, writeAgentMemory } from "./agent-memory.mjs";

type Section =
  | "overview"
  | "research"
  | "competitors"
  | "identity"
  | "content"
  | "plan"
  | "analytics"
  | "memory";

type FeedbackScope = "current" | "project" | "global";

const navItems: Array<{ id: Section; label: string; mark: string }> = [
  { id: "overview", label: "Обзор", mark: "О" },
  { id: "research", label: "Исследование", mark: "И" },
  { id: "competitors", label: "Конкуренты", mark: "К" },
  { id: "identity", label: "Оформление", mark: "Ф" },
  { id: "content", label: "Контент", mark: "Т" },
  { id: "plan", label: "Контент-план", mark: "П" },
  { id: "analytics", label: "Статистика", mark: "С" },
  { id: "memory", label: "Память", mark: "М" },
];

const niches = [
  {
    id: "garden",
    title: "Дача, сад и огород",
    score: 92,
    growth: "+18%",
    demand: "Высокий",
    competition: "Средняя",
    channels: 121,
    reason:
      "Спрос растёт два сезона подряд, а быстрорастущие каналы ещё не заняли все практические подниши.",
  },
  {
    id: "home",
    title: "Загородный дом",
    score: 87,
    growth: "+12%",
    demand: "Высокий",
    competition: "Высокая",
    channels: 184,
    reason:
      "Большая аудитория и дорогая реклама, но понадобится более узкое позиционирование.",
  },
  {
    id: "plants",
    title: "Комнатные растения",
    score: 84,
    growth: "+23%",
    demand: "Средний",
    competition: "Низкая",
    channels: 68,
    reason:
      "Быстрый рост и низкая конкуренция, однако сезонный доход ниже, чем в дачной тематике.",
  },
  {
    id: "repair",
    title: "Ремонт своими руками",
    score: 80,
    growth: "+7%",
    demand: "Высокий",
    competition: "Высокая",
    channels: 243,
    reason:
      "Стабильный спрос, но для входа нужны сильная экспертиза и собственные фотографии.",
  },
  {
    id: "simple-life",
    title: "Разумный быт",
    score: 76,
    growth: "+15%",
    demand: "Средний",
    competition: "Средняя",
    channels: 96,
    reason:
      "Подходит для широкой аудитории, но сложнее сформулировать уникальное обещание канала.",
  },
];

const competitorGroups = [
  {
    id: "leaders",
    label: "Лидеры",
    accent: "neutral",
    summary: "Крупнейшие каналы с устойчивым охватом",
    views: "6,8 млн",
    growth: "+2,1%",
    er: "3,4%",
    frequency: "5,8 / нед",
    confidence: 89,
    channels: ["Семена Алтая", "Дачные истории", "Огород без хлопот"],
  },
  {
    id: "growth",
    label: "Быстрорастущие",
    accent: "signal",
    summary: "Темы востребованы, но ещё не перегреты",
    views: "4,2 млн",
    growth: "+18,7%",
    er: "6,2%",
    frequency: "4,4 / нед",
    confidence: 96,
    channels: ["Иванова Наука", "Книга растений", "Умная грядка"],
  },
  {
    id: "stable",
    label: "Устойчивые",
    accent: "blue",
    summary: "Ровная аудитория и предсказуемые форматы",
    views: "3,1 млн",
    growth: "+6,4%",
    er: "4,8%",
    frequency: "3,9 / нед",
    confidence: 91,
    channels: ["Сад по-взрослому", "Живая земля", "Дача круглый год"],
  },
  {
    id: "opportunity",
    label: "Новые возможности",
    accent: "warm",
    summary: "Небольшие каналы с сильными отдельными темами",
    views: "1,7 млн",
    growth: "+31,2%",
    er: "8,1%",
    frequency: "2,7 / нед",
    confidence: 82,
    channels: ["Северный огород", "Почва и урожай", "Тихая дача"],
  },
];

const nameVariants = [
  {
    name: "Земля знает",
    description:
      "Практичный канал о саде и огороде: проверяем советы, объясняем причины и выращиваем без лишних затрат.",
    fit: 94,
  },
  {
    name: "Урожай без мифов",
    description:
      "Разбираем популярные дачные советы и оставляем только то, что действительно помогает растениям.",
    fit: 91,
  },
  {
    name: "Сезон по науке",
    description:
      "Понятные решения для дачи: от подготовки почвы до хранения урожая. Факты вместо догадок.",
    fit: 87,
  },
];

const contentStrategies = [
  {
    id: "trust",
    label: "Доверие через пользу",
    score: 94,
    note: "Лучший старт для нового канала",
    articles: [
      "Почему рассада вытягивается даже под лампой: 5 причин",
      "Три ошибки при подготовке почвы, которые снижают урожай",
      "Проверили 12 советов о подкормке — работают только четыре",
    ],
  },
  {
    id: "season",
    label: "Сезонный рывок",
    score: 88,
    note: "Максимум актуального спроса",
    articles: [
      "Что обязательно успеть в саду до конца июля",
      "Клубника после урожая: обрезать или оставить",
      "Как спасти томаты от жары без ежедневного полива",
    ],
  },
  {
    id: "myths",
    label: "Разбор мифов",
    score: 85,
    note: "Сильнее выделяет канал",
    articles: [
      "Зола подходит не всем растениям: кому она вредит",
      "Нужно ли перекапывать огород осенью — разбираем по типам почвы",
      "Почему народные средства не всегда безопаснее магазинных",
    ],
  },
];

const initialRules = [
  {
    id: 1,
    title: "Не использовать кликбейт",
    detail: "Запрещены слова «шок», «сенсация», «вы не поверите».",
    scope: "Проект",
    enabled: true,
  },
  {
    id: 2,
    title: "Короткие абзацы",
    detail: "Не более 3–4 предложений в одном абзаце.",
    scope: "Автор статей",
    enabled: true,
  },
  {
    id: 3,
    title: "Объяснять причины",
    detail: "После каждого совета давать понятное обоснование.",
    scope: "Проект",
    enabled: true,
  },
  {
    id: 4,
    title: "Изображения без текста",
    detail: "Не добавлять надписи и коллажи на обложки.",
    scope: "Изображения",
    enabled: false,
  },
];

const calendarItems = [
  { day: 16, label: "Рассада", status: "Готово", tone: "ready" },
  { day: 18, label: "Почва", status: "Пишется", tone: "running" },
  { day: 21, label: "Подкормка", status: "Идея", tone: "waiting" },
  { day: 23, label: "Клубника", status: "Идея", tone: "waiting" },
  { day: 25, label: "Полив", status: "Идея", tone: "waiting" },
];

function ScoreRing({ value, small = false }: { value: number; small?: boolean }) {
  return (
    <div
      className={`score-ring ${small ? "score-ring--small" : ""}`}
      style={{ "--score": `${value * 3.6}deg` } as React.CSSProperties}
      aria-label={`Оценка ${value} из 100`}
    >
      <span>{value}</span>
    </div>
  );
}

function Status({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`status status--${tone}`}>{children}</span>;
}

export default function Home() {
  const [active, setActive] = useState<Section>("overview");
  const [mobileNav, setMobileNav] = useState(false);
  const [interest, setInterest] = useState("Дача, сад и огород");
  const [selectedNiche, setSelectedNiche] = useState("garden");
  const [researching, setResearching] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState("growth");
  const [channelName, setChannelName] = useState(nameVariants[0].name);
  const [channelDescription, setChannelDescription] = useState(
    nameVariants[0].description,
  );
  const [selectedAvatar, setSelectedAvatar] = useState(1);
  const [avatarPrompt, setAvatarPrompt] = useState(
    "Минималистичный знак листа и линии почвы, спокойный зелёный, тёплый кремовый фон, без текста, хорошо читается в маленьком круге",
  );
  const [selectedStrategy, setSelectedStrategy] = useState("trust");
  const [articleOpen, setArticleOpen] = useState(false);
  const [articleTitle, setArticleTitle] = useState(
    contentStrategies[0].articles[0],
  );
  const [articleText, setArticleText] = useState(
    "Рассада редко вытягивается по одной причине. Обычно одновременно не хватает света, слишком жарко и растения стоят тесно. Поэтому просто опустить лампу ниже недостаточно — сначала нужно определить, какой фактор сильнее всего влияет именно сейчас.\n\nПервый сигнал — расстояние между листьями. Если междоузлия длинные, а стебель тонкий, растение расходует запас питания на поиск света. Проверьте не только яркость лампы, но и длительность освещения: большинству овощных культур требуется 12–14 часов равномерного света.\n\nВторая причина — температура. При 24–26 °C рост ускоряется, а корневая система не успевает развиваться. После появления всходов температуру полезно временно снизить на 3–5 градусов. Это не останавливает растение, а помогает ему расти пропорционально.",
  );
  const [selectedImage, setSelectedImage] = useState(2);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackScope, setFeedbackScope] = useState<FeedbackScope>("project");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("2026-07-16T10:00");
  const [agentRules, setAgentRules] = useState(initialRules);
  const [feedbackCount, setFeedbackCount] = useState(12);
  const [feedbackHistory, setFeedbackHistory] = useState<
    Array<{ id: number; text: string; scope: string }>
  >([]);
  const [agentMemoryHydrated, setAgentMemoryHydrated] = useState(false);
  const [toast, setToast] = useState("");
  const [cost, setCost] = useState(186.42);
  const [tokens, setTokens] = useState(482700);

  const chosenNiche = useMemo(
    () => niches.find((item) => item.id === selectedNiche) ?? niches[0],
    [selectedNiche],
  );
  const chosenGroup = useMemo(
    () =>
      competitorGroups.find((item) => item.id === selectedGroup) ??
      competitorGroups[1],
    [selectedGroup],
  );
  const chosenStrategy = useMemo(
    () =>
      contentStrategies.find((item) => item.id === selectedStrategy) ??
      contentStrategies[0],
    [selectedStrategy],
  );

  useEffect(() => {
    // Effects do not run during SSR, so the server and first client render use
    // the same defaults. Persisted memory is applied only after hydration.
    const timer = window.setTimeout(() => {
      try {
        const persisted = readAgentMemory(window.localStorage);
        if (persisted) {
          setFeedbackCount(persisted.feedbackCount);
          setAgentRules(persisted.agentRules);
          setFeedbackHistory(persisted.feedbackHistory);
        }
      } catch {
        // Accessing the localStorage property itself can be forbidden by the
        // browser before the storage adapter receives a call.
      } finally {
        setAgentMemoryHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    // Do not overwrite an existing payload with SSR defaults before the read
    // effect has had a chance to hydrate it.
    if (!agentMemoryHydrated) return;
    try {
      writeAgentMemory(window.localStorage, {
        feedbackCount,
        agentRules,
        feedbackHistory,
      });
    } catch {
      // Restricted browser contexts may throw when localStorage is accessed.
    }
  }, [agentMemoryHydrated, feedbackCount, agentRules, feedbackHistory]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };

  const charge = (amount: number, tokenAmount: number, message: string) => {
    setCost((value) => Number((value + amount).toFixed(2)));
    setTokens((value) => value + tokenAmount);
    showToast(message);
  };

  const navigate = (section: Section) => {
    setActive(section);
    setMobileNav(false);
    setArticleOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const runResearch = () => {
    setResearching(true);
    window.setTimeout(() => {
      setResearching(false);
      charge(8.7, 18400, "Исследование обновлено: изучен 121 канал");
    }, 1100);
  };

  const applyVariant = (index: number) => {
    setChannelName(nameVariants[index].name);
    setChannelDescription(nameVariants[index].description);
    showToast("Вариант применён к оформлению канала");
  };

  const addFeedback = () => {
    const text = feedbackText.trim();
    if (!text) return;
    const scopeLabel =
      feedbackScope === "current"
        ? "только к текущему результату"
        : feedbackScope === "project"
          ? "ко всему проекту"
          : "ко всем проектам";
    const ruleScope =
      feedbackScope === "current"
        ? "Текущий результат"
        : feedbackScope === "project"
          ? "Проект"
          : "Все проекты";
    if (feedbackScope !== "current") {
      setAgentRules((items) => [
        {
          id: Math.max(0, ...items.map((item) => item.id)) + 1,
          title: text,
          detail: "Добавлено из подтверждённого замечания пользователя.",
          scope: ruleScope,
          enabled: true,
        },
        ...items,
      ]);
    }
    setFeedbackCount((value) => value + 1);
    setFeedbackHistory((items) => [
      { id: Date.now(), text, scope: ruleScope },
      ...items,
    ]);
    showToast(`Замечание сохранено ${scopeLabel}`);
    setFeedbackText("");
    setFeedbackOpen(false);
  };

  const scheduleArticle = () => {
    setScheduleOpen(false);
    showToast("Публикация добавлена в контент-план (демо)");
  };

  const renderPageHeader = (
    eyebrow: string,
    title: string,
    description: string,
    action?: React.ReactNode,
  ) => (
    <header className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action ? <div className="page-heading__action">{action}</div> : null}
    </header>
  );

  const renderOverview = () => (
    <>
      {renderPageHeader(
        "Проект · Земля знает",
        "Канал готов к запуску на 68%",
        "Исследование завершено. Следующее решение — утвердить оформление и запустить первые три статьи.",
        <button className="button button--primary" onClick={() => navigate("identity")}>
          Продолжить оформление <span aria-hidden="true">→</span>
        </button>,
      )}

      <section className="launch-track" aria-label="Этапы запуска канала">
        {[
          ["01", "Ниша", "Готово"],
          ["02", "Конкуренты", "Готово"],
          ["03", "Канал", "Сейчас"],
          ["04", "Первые статьи", "Далее"],
        ].map(([num, label, state], index) => (
          <button
            key={label}
            className={`launch-step ${index < 2 ? "is-done" : ""} ${index === 2 ? "is-active" : ""}`}
            onClick={() =>
              navigate(
                index === 0
                  ? "research"
                  : index === 1
                    ? "competitors"
                    : index === 2
                      ? "identity"
                      : "content",
              )
            }
          >
            <span className="launch-step__num">{num}</span>
            <span>
              <strong>{label}</strong>
              <small>{state}</small>
            </span>
          </button>
        ))}
      </section>

      <div className="dashboard-grid">
        <section className="card card--feature span-8 next-decision">
          <div className="card-kicker card-kicker--inverse">Следующее решение</div>
          <div className="next-decision__body">
            <div>
              <h2>Утвердить название и визуальный стиль</h2>
              <p>
                Подготовлены 3 названия, 3 описания и 4 визуальных направления на
                основе быстрорастущих конкурентов.
              </p>
            </div>
            <div className="decision-score">
              <span>Лучший вариант</span>
              <strong>94</strong>
              <small>из 100</small>
            </div>
          </div>
          <div className="evidence-row">
            <span>121 канал</span>
            <span>68 430 публикаций</span>
            <span>данные от 15 июля</span>
          </div>
        </section>

        <aside className="card card--result span-4 ai-brief">
          <div className="card-kicker">Редакционное заключение</div>
          <h2>Зайдите через доказательный контент</h2>
          <p>
            В нише много советов без объяснений. Формат «проверяем и объясняем»
            даст каналу заметное отличие.
          </p>
          <button className="text-button" onClick={() => setFeedbackOpen(true)}>
            Сделать замечание
          </button>
        </aside>

        {[
          ["Просмотры ниши", "63,8 млн", "+18% за 90 дней"],
          ["Активные каналы", "121", "17 растут быстро"],
          ["Потенциал", "9,2 / 10", "уверенность 92%"],
          ["Бюджет запуска", "186,42 ₽", "из 3 000 ₽"],
        ].map(([label, value, delta]) => (
          <div className="card metric-card span-3" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{delta}</small>
          </div>
        ))}

        <section className="card span-8">
          <div className="card-header">
            <div>
              <div className="card-kicker">Производство</div>
              <h2>Очередь задач</h2>
            </div>
            <Status tone="running">2 процесса</Status>
          </div>
          <div className="task-list">
            <div className="task-row">
              <span className="task-index">01</span>
              <div className="task-row__copy">
                <strong>Анализ конкурентов</strong>
                <span>20 каналов · 90 дней</span>
              </div>
              <Status tone="ready">Готово</Status>
              <span className="task-cost">41,80 ₽</span>
            </div>
            <div className="task-row">
              <span className="task-index">02</span>
              <div className="task-row__copy">
                <strong>Формирование Project Brain</strong>
                <span>Стратегия, аудитория, правила</span>
              </div>
              <Status tone="ready">Готово</Status>
              <span className="task-cost">18,20 ₽</span>
            </div>
            <div className="task-row">
              <span className="task-index">03</span>
              <div className="task-row__copy">
                <strong>Упаковка канала</strong>
                <span>Ожидает вашего выбора</span>
              </div>
              <Status tone="attention">Нужно решение</Status>
              <span className="task-cost">≈ 24 ₽</span>
            </div>
            <div className="task-row">
              <span className="task-index">04</span>
              <div className="task-row__copy">
                <strong>Первые три статьи</strong>
                <span>Запустятся после оформления</span>
              </div>
              <Status tone="waiting">Ожидает</Status>
              <span className="task-cost">≈ 410 ₽</span>
            </div>
          </div>
        </section>

        <aside className="card span-4 cost-panel">
          <div className="card-kicker">Расходы проекта</div>
          <div className="cost-total">
            <strong>{cost.toLocaleString("ru-RU")} ₽</strong>
            <span>6,2% бюджета</span>
          </div>
          <div className="budget-bar"><span style={{ width: "6.2%" }} /></div>
          <div className="cost-breakdown">
            <div><span>Аналитика</span><strong>84,20 ₽</strong></div>
            <div><span>Стратегия</span><strong>56,40 ₽</strong></div>
            <div><span>Оформление</span><strong>45,82 ₽</strong></div>
          </div>
          <button className="button button--secondary button--full" onClick={() => navigate("analytics")}>
            Открыть детализацию
          </button>
        </aside>
      </div>
    </>
  );

  const renderResearch = () => (
    <>
      {renderPageHeader(
        "Шаг 1 из 4",
        "Исследование рынка",
        "Система сравнивает спрос, рост, конкуренцию и сложность производства контента — не только предполагаемый доход.",
        <button className="button button--secondary" onClick={runResearch} disabled={researching}>
          {researching ? "Изучаем 121 канал…" : "Обновить исследование · ≈ 8,70 ₽"}
        </button>,
      )}

      <section className="research-control card">
        <label htmlFor="interest">Что вам интересно</label>
        <div className="search-row">
          <input
            id="interest"
            value={interest}
            onChange={(event) => setInterest(event.target.value)}
            placeholder="Например: сад, автомобили, история"
          />
          <button className="button button--primary" onClick={runResearch} disabled={researching || !interest.trim()}>
            {researching ? "Анализируем…" : "Найти перспективные ниши"}
          </button>
        </div>
        <div className="quick-tags" aria-label="Популярные интересы">
          {["Дача", "Дом", "Автомобили", "Финансы", "История"].map((tag) => (
            <button key={tag} onClick={() => setInterest(tag)}>{tag}</button>
          ))}
        </div>
      </section>

      <div className="section-intro">
        <div>
          <h2>Пять перспективных направлений</h2>
          <p>Данные обновлены 15 июля в 10:40 · выборка 2 146 каналов</p>
        </div>
        <span className="data-health"><i /> Качество данных: высокое</span>
      </div>

      <div className="niche-list">
        {niches.map((niche, index) => (
          <article
            className={`niche-card ${selectedNiche === niche.id ? "is-selected" : ""}`}
            key={niche.id}
          >
            <button
              className="niche-card__select"
              aria-pressed={selectedNiche === niche.id}
              onClick={() => setSelectedNiche(niche.id)}
              aria-label={`Выбрать нишу ${niche.title}`}
            >
              <span className="rank">{String(index + 1).padStart(2, "0")}</span>
              <div className="niche-main">
                <div className="niche-title-row">
                  <h3>{niche.title}</h3>
                  {index === 0 ? <span className="recommended">Рекомендуем</span> : null}
                </div>
                <p>{niche.reason}</p>
              </div>
              <div className="niche-metrics">
                <div><span>Рост</span><strong>{niche.growth}</strong></div>
                <div><span>Спрос</span><strong>{niche.demand}</strong></div>
                <div><span>Конкуренция</span><strong>{niche.competition}</strong></div>
                <div><span>Каналов</span><strong>{niche.channels}</strong></div>
              </div>
              <ScoreRing value={niche.score} small />
            </button>
          </article>
        ))}
      </div>

      <div className="selection-footer card">
        <div>
          <span>Выбрано направление</span>
          <strong>{chosenNiche.title}</strong>
          <small>Уверенность рекомендации: {chosenNiche.score}%</small>
        </div>
        <button className="button button--primary" onClick={() => navigate("competitors")}>
          Найти 20 конкурентов <span aria-hidden="true">→</span>
        </button>
      </div>
    </>
  );

  const renderCompetitors = () => (
    <>
      {renderPageHeader(
        "Шаг 2 из 4",
        "Конкурентное поле",
        "20 каналов распределены по роли в рынке. Для стратегии важны не только крупнейшие, но и те, кто растёт прямо сейчас.",
        <div className="header-meta"><span>90 дней</span><span>8 422 публикации</span></div>,
      )}

      <section className="recommendation-banner">
        <div className="recommendation-banner__score">96</div>
        <div>
          <span>Рекомендация системы</span>
          <h2>Выберите группу «Быстрорастущие»</h2>
          <p>
            Их средний рост в 9 раз выше лидеров, а ER почти вдвое больше. Это лучший источник новых тем и форматов.
          </p>
        </div>
        <button className="text-button" onClick={() => setFeedbackOpen(true)}>Сделать замечание</button>
      </section>

      <div className="competitor-grid">
        {competitorGroups.map((group) => (
          <article
            className={`competitor-card competitor-card--${group.accent} ${selectedGroup === group.id ? "is-selected" : ""}`}
            key={group.id}
          >
            <div className="competitor-card__head">
              <div>
                <span className="card-number">0{competitorGroups.indexOf(group) + 1}</span>
                <h2>{group.label}</h2>
                <p>{group.summary}</p>
              </div>
              <ScoreRing value={group.confidence} small />
            </div>
            <div className="group-metrics">
              <div><span>Просмотры / 30д</span><strong>{group.views}</strong></div>
              <div><span>Рост</span><strong>{group.growth}</strong></div>
              <div><span>ER</span><strong>{group.er}</strong></div>
              <div><span>Публикации</span><strong>{group.frequency}</strong></div>
            </div>
            <div className="channel-stack">
              {group.channels.map((channel, index) => (
                <div className="channel-line" key={channel}>
                  <span className={`channel-avatar channel-avatar--${index + 1}`}>{channel.slice(0, 1)}</span>
                  <strong>{channel}</strong>
                  <small>{index === 0 ? "+24%" : index === 1 ? "+17%" : "+12%"}</small>
                </div>
              ))}
              <span className="more-channels">+ ещё 2 канала</span>
            </div>
            <button
              className={`button button--full ${selectedGroup === group.id ? "button--selected" : "button--secondary"}`}
              onClick={() => setSelectedGroup(group.id)}
            >
              {selectedGroup === group.id ? "Группа выбрана" : "Выбрать группу"}
            </button>
          </article>
        ))}
      </div>

      <section className="evidence-card card">
        <div>
          <div className="card-kicker">Почему этот выбор</div>
          <h2>{chosenGroup.label}: доказательства</h2>
        </div>
        <div className="evidence-grid">
          <div><strong>{chosenGroup.growth}</strong><span>средний рост аудитории</span></div>
          <div><strong>{chosenGroup.er}</strong><span>вовлечённость публикаций</span></div>
          <div><strong>14</strong><span>тем с растущим спросом</span></div>
          <div><strong>6 недель</strong><span>до следующей проверки</span></div>
        </div>
        <button className="button button--primary" onClick={() => navigate("identity")}>
          Использовать для стратегии <span aria-hidden="true">→</span>
        </button>
      </section>
    </>
  );

  const renderIdentity = () => (
    <>
      {renderPageHeader(
        "Шаг 3 из 4",
        "Оформление канала",
        "Название, описание и визуальный стиль опираются на выбранную позицию: практические советы с понятным объяснением причин.",
        <button
          className="button button--secondary"
          onClick={() => charge(14, 9200, "Подготовлены новые варианты оформления")}
        >
          Ещё 3 варианта · ≈ 14 ₽
        </button>,
      )}

      <div className="identity-layout">
        <section className="identity-main">
          <div className="section-intro section-intro--compact">
            <div><h2>Название и описание</h2><p>Выберите вариант или отредактируйте итог вручную.</p></div>
          </div>
          <div className="variant-list">
            {nameVariants.map((variant, index) => (
              <article className={`variant-card ${channelName === variant.name ? "is-selected" : ""}`} key={variant.name}>
                <div className="variant-card__score"><strong>{variant.fit}</strong><span>совпадение</span></div>
                <div className="variant-card__copy">
                  <h3>{variant.name}</h3>
                  <p>{variant.description}</p>
                </div>
                <button className="button button--secondary" onClick={() => applyVariant(index)}>
                  {channelName === variant.name ? "Используется" : "Применить"}
                </button>
              </article>
            ))}
          </div>

          <div className="editor-card card">
            <div className="card-header">
              <div><div className="card-kicker">Итоговый вариант</div><h2>Редактирование</h2></div>
              <span className="autosave">Все изменения сохранены</span>
            </div>
            <label htmlFor="channel-name">Название <small>{channelName.length}/33</small></label>
            <input id="channel-name" maxLength={33} value={channelName} onChange={(event) => setChannelName(event.target.value)} />
            <label htmlFor="channel-description">Описание <small>{channelDescription.length}/300</small></label>
            <textarea id="channel-description" maxLength={300} rows={4} value={channelDescription} onChange={(event) => setChannelDescription(event.target.value)} />
          </div>
        </section>

        <aside className="visual-style card">
          <div className="card-header">
            <div><div className="card-kicker">Визуальный стиль</div><h2>Аватар канала</h2></div>
            <Status tone="ready">4 варианта</Status>
          </div>
          <div className="avatar-grid" role="radiogroup" aria-label="Варианты аватара">
            {[1, 2, 3, 4].map((avatar) => (
              <button
                className={`avatar-option avatar-option--${avatar} ${selectedAvatar === avatar ? "is-selected" : ""}`}
                key={avatar}
                onClick={() => setSelectedAvatar(avatar)}
                role="radio"
                aria-checked={selectedAvatar === avatar}
                aria-label={`Выбрать вариант аватара ${avatar}`}
              >
                <span className="avatar-art"><i /><b /></span>
                <small>Вариант {avatar}</small>
              </button>
            ))}
          </div>
          <label htmlFor="avatar-prompt">Промпт изображения</label>
          <textarea id="avatar-prompt" rows={5} value={avatarPrompt} onChange={(event) => setAvatarPrompt(event.target.value)} />
          <div className="prompt-meta"><span>Модель: Image Pro</span><span>≈ 9 ₽ / 4 варианта</span></div>
          <button className="button button--secondary button--full" onClick={() => charge(9, 0, "Сгенерированы четыре новых аватара")}>
            Перегенерировать аватар
          </button>

          <div className="channel-preview">
            <div className={`preview-avatar avatar-option--${selectedAvatar}`}><i /><b /></div>
            <div><strong>{channelName || "Название канала"}</strong><p>{channelDescription || "Описание канала"}</p></div>
          </div>
        </aside>
      </div>

      <div className="selection-footer card">
        <div><span>Оформление готово</span><strong>{channelName}</strong><small>Можно изменить позже в настройках проекта</small></div>
        <button className="button button--primary" onClick={() => navigate("content")}>
          Перейти к первым статьям <span aria-hidden="true">→</span>
        </button>
      </div>
    </>
  );

  const renderArticleEditor = () => (
    <>
      <button className="back-button" onClick={() => setArticleOpen(false)}>← Назад к первым статьям</button>
      {renderPageHeader(
        "Статья 1 из 3 · Черновик",
        "Редактор статьи",
        "Текст, рекомендации, изображения и проверка качества находятся в одном рабочем пространстве.",
        <div className="header-actions">
          <button className="button button--secondary" onClick={() => showToast("Черновик сохранён")}>Сохранить</button>
          <button className="button button--primary" onClick={() => setScheduleOpen(true)}>Запланировать</button>
        </div>,
      )}

      <div className="article-workspace">
        <section className="article-editor card">
          <label htmlFor="article-title">Заголовок</label>
          <textarea id="article-title" className="title-editor" rows={2} value={articleTitle} onChange={(event) => setArticleTitle(event.target.value)} />
          <div className="editor-toolbar" aria-label="Панель форматирования">
            <button aria-label="Полужирный">B</button><button aria-label="Курсив">I</button><button>H2</button><button>Список</button><span />
            <small>{articleText.length} знаков · 4 мин чтения</small>
          </div>
          <textarea
            aria-label="Текст статьи"
            className="body-editor"
            value={articleText}
            onChange={(event) => setArticleText(event.target.value)}
          />
        </section>

        <aside className="editor-insights">
          <section className="card quality-card">
            <div className="card-header"><div><div className="card-kicker">Проверка качества</div><h2>91 из 100</h2></div><ScoreRing value={91} small /></div>
            {[["Структура", 94], ["Стиль проекта", 92], ["Доказательность", 87], ["Кликбейт", 100]].map(([label, value]) => (
              <div className="quality-line" key={String(label)}><span>{label}</span><i><b style={{ width: `${value}%` }} /></i><strong>{value}</strong></div>
            ))}
          </section>
          <section className="card insight-card">
            <div className="card-kicker">Рекомендация редактора</div>
            <h3>Добавьте конкретный пример режима освещения</h3>
            <p>У конкурентов практические схемы увеличивают медианное дочитывание на 12–17%.</p>
            <div className="insight-evidence"><span>3 источника</span><span>уверенность 88%</span></div>
            <button className="button button--primary button--full" onClick={() => {
              setArticleText((value) => `${value}\n\nПрактическая схема: включайте лампу в 7:00 и выключайте в 21:00, оставляя растениям полноценную ночь.`);
              charge(1.4, 1400, "Рекомендация применена к статье");
            }}>Применить рекомендацию · 1,40 ₽</button>
            <button className="text-button" onClick={() => setFeedbackOpen(true)}>Сделать замечание</button>
          </section>
        </aside>
      </div>

      <section className="image-section card">
        <div className="card-header">
          <div><div className="card-kicker">Изображения статьи</div><h2>Выберите обложку</h2></div>
          <button className="button button--secondary" onClick={() => charge(12, 0, "Созданы четыре новых изображения")}>Ещё 4 варианта · ≈ 12 ₽</button>
        </div>
        <div className="article-image-grid" role="radiogroup" aria-label="Варианты обложки статьи">
          {[1, 2, 3, 4].map((image) => (
            <button
              className={`article-image article-image--${image} ${selectedImage === image ? "is-selected" : ""}`}
              key={image}
              onClick={() => setSelectedImage(image)}
              role="radio"
              aria-checked={selectedImage === image}
            >
              <span className="plant-scene"><i /><b /><em /></span>
              {image === 2 ? <span className="image-choice">Рекомендуем · 93</span> : <span className="image-choice">Вариант {image}</span>}
            </button>
          ))}
        </div>
        <div className="image-rationale"><strong>Почему вариант 2:</strong> крупный объект, естественный свет и нет текста — такой формат чаще получают высокий CTR в выбранной группе конкурентов.</div>
      </section>
    </>
  );

  const renderContent = () => {
    if (articleOpen) return renderArticleEditor();
    return (
      <>
        {renderPageHeader(
          "Шаг 4 из 4",
          "Первые три статьи",
          "Каждый блок решает отдельную задачу запуска. После выбора система подготовит план, тексты и изображения.",
          <div className="generation-estimate"><span>Прогноз цикла</span><strong>≈ 410 ₽ · 12–18 минут</strong></div>,
        )}

        <div className="strategy-grid">
          {contentStrategies.map((strategy, index) => (
            <article className={`strategy-card ${selectedStrategy === strategy.id ? "is-selected" : ""}`} key={strategy.id}>
              <div className="strategy-head">
                <span className="card-number">0{index + 1}</span>
                <ScoreRing value={strategy.score} small />
              </div>
              <h2>{strategy.label}</h2>
              <p>{strategy.note}</p>
              <ol>
                {strategy.articles.map((article) => <li key={article}><span>{article}</span><small>{index === 0 ? "Высокий потенциал" : "Актуальная тема"}</small></li>)}
              </ol>
              <button
                className={`button button--full ${selectedStrategy === strategy.id ? "button--selected" : "button--secondary"}`}
                onClick={() => {
                  setSelectedStrategy(strategy.id);
                  setArticleTitle(strategy.articles[0]);
                }}
              >
                {selectedStrategy === strategy.id ? "Стратегия выбрана" : "Выбрать стратегию"}
              </button>
            </article>
          ))}
        </div>

        <section className="production-preview card">
          <div className="card-header">
            <div><div className="card-kicker">Очередь после запуска</div><h2>{chosenStrategy.label}</h2></div>
            <Status tone="attention">Ожидает подтверждения</Status>
          </div>
          <div className="production-flow">
            {["Планы статей", "Написание", "Проверка", "4 изображения", "Предпросмотр"].map((step, index) => (
              <div key={step}><span>{index + 1}</span><strong>{step}</strong><small>{index === 0 ? "≈ 12 ₽" : index === 1 ? "≈ 330 ₽" : index === 3 ? "≈ 36 ₽" : "≈ 8 ₽"}</small></div>
            ))}
          </div>
          <div className="production-actions">
            <div><span>Исполнитель текста</span><strong>Claude Opus · 3 статьи</strong></div>
            <button className="button button--primary" onClick={() => {
              charge(128.6, 146000, "Первая статья готова к редактированию");
              setArticleOpen(true);
            }}>Запустить и открыть статью 1</button>
          </div>
        </section>
      </>
    );
  };

  const renderPlan = () => (
    <>
      {renderPageHeader(
        "Редакционный календарь",
        "Контент-план",
        "Темы, производство и публикации в одном календаре. Перетаскивание будет подключено после MVP.",
        <button className="button button--primary" onClick={() => navigate("content")}>Добавить статью</button>,
      )}
      <div className="plan-summary">
        <div><span>В работе</span><strong>2</strong></div><div><span>Запланировано</span><strong>1</strong></div><div><span>Опубликовано</span><strong>0</strong></div><div><span>Свободные слоты</span><strong>7</strong></div>
      </div>
      <section className="calendar-card card">
        <div className="calendar-header"><button aria-label="Предыдущий месяц">←</button><h2>Июль 2026</h2><button aria-label="Следующий месяц">→</button><span /><button className="view-switch is-active">Календарь</button><button className="view-switch">Список</button></div>
        <div className="week-row">{["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar-grid">
          {Array.from({ length: 35 }, (_, index) => {
            const day = index - 1;
            const item = calendarItems.find((entry) => entry.day === day);
            return (
              <div className={`calendar-day ${day < 1 || day > 31 ? "is-muted" : ""} ${day === 15 ? "is-today" : ""}`} key={index}>
                <span>{day < 1 ? (day === 0 ? 30 : 29) : day > 31 ? day - 31 : day}</span>
                {item ? <button className={`calendar-event calendar-event--${item.tone}`} onClick={() => navigate("content")}><strong>{item.label}</strong><small>{item.status}</small></button> : null}
              </div>
            );
          })}
        </div>
      </section>
      <section className="card upcoming-list">
        <div className="card-header"><div><div className="card-kicker">Ближайшее</div><h2>Публикации и задачи</h2></div></div>
        {calendarItems.slice(0, 3).map((item) => <div className="upcoming-row" key={item.day}><span>Июл<br/><strong>{item.day}</strong></span><div><strong>{item.label === "Рассада" ? articleTitle : item.label}</strong><small>10:00 · Дзен</small></div><Status tone={item.tone}>{item.status}</Status><button className="text-button" onClick={() => navigate("content")}>Открыть</button></div>)}
      </section>
    </>
  );

  const renderAnalytics = () => (
    <>
      {renderPageHeader(
        "Демо-данные",
        "Статистика и экономика",
        "После подключения канала здесь появятся фактические данные Дзена. Сейчас показан сценарий рабочего интерфейса.",
        <div className="header-meta"><span>Обновление каждый час</span></div>,
      )}
      <div className="analytics-kpis">
        {[['Просмотры', '—', 'Ждём первую публикацию'], ['Дочитывания', '—', 'Ждём данные'], ['Подписчики', '0', 'Новый канал'], ['API-расходы', `${cost.toLocaleString('ru-RU')} ₽`, '+ 0 ₽ дохода']].map(([label,value,detail]) => <div className="card" key={label}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>)}
      </div>
      <div className="dashboard-grid">
        <section className="card span-8 chart-card">
          <div className="card-header"><div><div className="card-kicker">Прогноз после запуска</div><h2>Публикации и накопительный охват</h2></div><select aria-label="Период"><option>30 дней</option><option>90 дней</option></select></div>
          <div className="chart-area">
            {[18, 24, 20, 36, 42, 39, 55, 66, 61, 78, 85, 92].map((height, index) => <div key={index} style={{ height: `${height}%` }}><span>{index % 3 === 0 ? `${index + 1}` : ""}</span></div>)}
          </div>
          <div className="chart-legend"><span><i className="legend-blue" /> Осторожный сценарий</span><span><i className="legend-green" /> Целевой сценарий</span><small>Прогноз не является гарантией результата</small></div>
        </section>
        <aside className="card span-4 model-costs">
          <div className="card-kicker">Стоимость по ролям</div><h2>{cost.toLocaleString('ru-RU')} ₽ всего</h2>
          {[['Исследование', 45, '84,20 ₽'], ['Стратегия', 30, '56,40 ₽'], ['Оформление', 25, '45,82 ₽']].map(([label,width,value]) => <div className="cost-role" key={String(label)}><div><span>{label}</span><strong>{value}</strong></div><i><b style={{ width: `${width}%` }} /></i></div>)}
          <div className="token-box"><span>Текстовые токены</span><strong>{tokens.toLocaleString('ru-RU')}</strong><small>Входящие и исходящие</small></div>
        </aside>
        <section className="card span-12 decision-table">
          <div className="card-header"><div><div className="card-kicker">Журнал расходов</div><h2>Операции</h2></div><button className="button button--secondary">Экспорт CSV</button></div>
          <div className="table-scroll"><table><thead><tr><th>Операция</th><th>Роль</th><th>Модель</th><th>Токены</th><th>Стоимость</th><th>Статус</th></tr></thead><tbody>
            <tr><td>Анализ 20 конкурентов</td><td>Аналитик</td><td>Reasoning Pro</td><td>128 400</td><td>41,80 ₽</td><td><Status tone="ready">Готово</Status></td></tr>
            <tr><td>Стратегия канала</td><td>Стратег</td><td>Reasoning Pro</td><td>86 200</td><td>28,60 ₽</td><td><Status tone="ready">Готово</Status></td></tr>
            <tr><td>Название и описание</td><td>Упаковка</td><td>Fast Mini</td><td>18 900</td><td>6,40 ₽</td><td><Status tone="ready">Готово</Status></td></tr>
          </tbody></table></div>
        </section>
      </div>
    </>
  );

  const renderMemory = () => (
    <>
      {renderPageHeader(
        "Project Brain",
        "Память и правила",
        "Единый источник истины для всех skills. Каждое правило имеет область действия, историю и возможность отката.",
        <button className="button button--primary" onClick={() => setFeedbackOpen(true)}>Добавить правило</button>,
      )}
      <div className="memory-overview">
        <div className="card"><span>Активных правил</span><strong>{agentRules.filter((rule) => rule.enabled).length}</strong><small>{agentRules.filter((rule) => !rule.enabled).length} отключено</small></div>
        <div className="card"><span>Замечаний учтено</span><strong>{feedbackCount}</strong><small>за весь проект</small></div>
        <div className="card"><span>Skills используют</span><strong>7</strong><small>одну память</small></div>
      </div>
      <div className="memory-layout">
        <section className="card rules-card">
          <div className="card-header"><div><div className="card-kicker">Изученные предпочтения</div><h2>Правила проекта</h2></div><Status tone="ready">Синхронизировано</Status></div>
          <div className="rules-list">
            {agentRules.map((rule) => (
              <div className={`rule-row ${!rule.enabled ? "is-disabled" : ""}`} key={rule.id}>
                <button
                  className={`switch ${rule.enabled ? "is-on" : ""}`}
                  role="switch"
                  aria-checked={rule.enabled}
                  aria-label={`${rule.enabled ? "Отключить" : "Включить"} правило ${rule.title}`}
                  onClick={() => setAgentRules((items) => items.map((item) => item.id === rule.id ? { ...item, enabled: !item.enabled } : item))}
                ><span /></button>
                <div><strong>{rule.title}</strong><p>{rule.detail}</p><small>{rule.scope}</small></div>
                <button className="rule-edit" onClick={() => showToast("Редактор правила будет добавлен после MVP")}>Изменить</button>
              </div>
            ))}
          </div>
        </section>
        <aside className="card memory-log">
          <div className="card-kicker">История обучения</div><h2>Последние изменения</h2>
          {feedbackHistory.map((item) => <div className="timeline-item" key={item.id}><span>Только что · {item.scope}</span><strong>{item.text}</strong><p>Источник: подтверждённое замечание пользователя.</p></div>)}
          <div className="timeline-item"><span>Сегодня · 10:42</span><strong>Добавлено правило о кликбейте</strong><p>Источник: замечание к варианту заголовка.</p></div>
          <div className="timeline-item"><span>Сегодня · 10:18</span><strong>Обновлён портрет аудитории</strong><p>На основе 20 каналов и 8 422 публикаций.</p></div>
          <div className="timeline-item"><span>Сегодня · 09:56</span><strong>Создан стиль изображений</strong><p>Спокойные цвета, естественный свет, без текста.</p></div>
          <button className="button button--secondary button--full">Показать всю историю</button>
        </aside>
      </div>
    </>
  );

  const currentTitle = navItems.find((item) => item.id === active)?.label ?? "Обзор";

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "is-open" : ""}`}>
        <div className="brand">
          <span className="brand-mark"><i /><b /></span>
          <div><strong>КАНАЛ/AI</strong><small>Редакционная система</small></div>
          <em>MVP</em>
        </div>

        <button className="project-switcher" aria-label="Выбрать проект">
          <span className="project-avatar">З</span>
          <span><strong>Земля знает</strong><small>Запуск · 68%</small></span>
          <i aria-hidden="true">⌄</i>
        </button>

        <nav aria-label="Основная навигация">
          <span className="nav-label">Рабочее пространство</span>
          {navItems.map((item) => (
            <button className={active === item.id ? "is-active" : ""} key={item.id} onClick={() => navigate(item.id)}>
              <span className="nav-mark">{item.mark}</span><span>{item.label}</span>
              {item.id === "content" ? <small>3</small> : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="budget-mini">
            <div><span>Бюджет июля</span><strong>{cost.toLocaleString("ru-RU")} / 3 000 ₽</strong></div>
            <i><b style={{ width: `${Math.min((cost / 3000) * 100, 100)}%` }} /></i>
          </div>
          <button className="support-button"><span className="nav-mark">?</span><span>Помощь и обратная связь</span></button>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileNav((value) => !value)} aria-label="Открыть меню">{mobileNav ? "×" : "≡"}</button>
          <div className="breadcrumb"><span>Земля знает</span><i>/</i><strong>{currentTitle}</strong></div>
          <div className="topbar-actions">
            <span className="save-state"><i /> Все изменения сохранены</span>
            <div className="live-cost"><span>Сегодня</span><strong>{cost.toLocaleString("ru-RU")} ₽</strong></div>
            <button className="notification" aria-label="Уведомления"><span>2</span></button>
            <button className="user-menu" aria-label="Меню пользователя">АК</button>
          </div>
        </header>

        <main className="page">
          {active === "overview" ? renderOverview() : null}
          {active === "research" ? renderResearch() : null}
          {active === "competitors" ? renderCompetitors() : null}
          {active === "identity" ? renderIdentity() : null}
          {active === "content" ? renderContent() : null}
          {active === "plan" ? renderPlan() : null}
          {active === "analytics" ? renderAnalytics() : null}
          {active === "memory" ? renderMemory() : null}
        </main>
      </div>

      {feedbackOpen ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFeedbackOpen(false); }}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
            <button className="modal-close" onClick={() => setFeedbackOpen(false)} aria-label="Закрыть">×</button>
            <div className="modal-kicker">Обратная связь системе</div>
            <h2 id="feedback-title">Что нужно изменить?</h2>
            <p>Мы покажем, как поняли замечание, и сохраним его только после подтверждения.</p>
            <label htmlFor="feedback">Ваше замечание</label>
            <textarea id="feedback" autoFocus rows={5} value={feedbackText} onChange={(event) => setFeedbackText(event.target.value)} placeholder="Например: делай заголовки спокойнее и не используй восклицательные знаки" />
            <fieldset>
              <legend>Где применять</legend>
              {[
                ["current", "Только здесь", "Текущий результат"],
                ["project", "Для канала", "Все следующие материалы"],
                ["global", "Везде", "Все будущие проекты"],
              ].map(([value, label, note]) => (
                <label className={`scope-option ${feedbackScope === value ? "is-selected" : ""}`} key={value}>
                  <input type="radio" name="scope" value={value} checked={feedbackScope === value} onChange={() => setFeedbackScope(value as FeedbackScope)} />
                  <span><strong>{label}</strong><small>{note}</small></span>
                </label>
              ))}
            </fieldset>
            {feedbackText.trim() ? <div className="understanding"><span>Как я понял</span><p>Буду учитывать формулировку «{feedbackText.trim()}» в выбранной области и покажу затронутые правила перед постоянным изменением.</p></div> : null}
            <div className="modal-actions"><button className="button button--secondary" onClick={() => setFeedbackOpen(false)}>Отмена</button><button className="button button--primary" onClick={addFeedback} disabled={!feedbackText.trim()}>Сохранить замечание</button></div>
          </section>
        </div>
      ) : null}

      {scheduleOpen ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setScheduleOpen(false); }}>
          <section className="modal modal--compact" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
            <button className="modal-close" onClick={() => setScheduleOpen(false)} aria-label="Закрыть">×</button>
            <div className="modal-kicker">Публикация · демо</div>
            <h2 id="schedule-title">Запланировать статью</h2>
            <p>В MVP действие добавит публикацию в локальный контент-план и не отправит её в Дзен.</p>
            <label htmlFor="publish-date">Дата и время</label>
            <input id="publish-date" type="datetime-local" value={scheduleDate} onChange={(event) => setScheduleDate(event.target.value)} />
            <div className="publish-checks"><div><span>✓</span><p><strong>Проверки пройдены</strong><small>Стиль, структура, ограничения проекта</small></p></div><div><span>✓</span><p><strong>Изображение выбрано</strong><small>Вариант {selectedImage} · без текста</small></p></div></div>
            <div className="modal-actions"><button className="button button--secondary" onClick={() => setScheduleOpen(false)}>Отмена</button><button className="button button--primary" onClick={scheduleArticle}>Добавить в план</button></div>
          </section>
        </div>
      ) : null}

      {toast ? <div className="toast" role="status" aria-live="polite"><span>✓</span>{toast}</div> : null}
    </div>
  );
}
