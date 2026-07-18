import catalogFixture from "../data/seed/dzen-guru-history-channels.json";
import projectFixture from "../data/seed/history/project.json";
import articlesCsv from "../data/seed/history/articles.csv?raw";
import contentPlanText from "../data/seed/history/content-plan.txt?raw";
import dictionaryMarkdown from "../data/seed/history/dictionary.md?raw";
import dictionaryText from "../data/seed/history/dictionary.txt?raw";

export const HISTORY_PROJECT_ID = "history";
export const HISTORY_SEED_SNAPSHOT_ID = "history-seed-2026-07-16";
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type SourceArticle = {
  channelSlug: string;
  title: string;
  url: string;
  views: number;
  publishedAt: string | null;
};

export type TopicKey =
  | "ussr"
  | "nineties"
  | "ancient_rome"
  | "world_war_ii"
  | "middle_ages"
  | "russian_empire"
  | "ancient_world"
  | "weapons"
  | "everyday_life"
  | "people"
  | "other";

export type ClassifiedArticle = SourceArticle & {
  id: string;
  externalId: string;
  channelId: string;
  topicKey: TopicKey;
  matchedTerms: string[];
  confidencePermille: number;
};

export type TopicSummary = {
  key: TopicKey;
  label: string;
  articleCount: number;
  qualifiedCount: number;
  totalViews: number;
  averageViews: number;
  maxViews: number;
  sortOrder: number;
  keywords: string[];
};

export type PlanItem = {
  order: number;
  title: string;
  formula: string;
  advice: string;
  factCheckStatus: string;
};

export type ChannelSeed = {
  id: string;
  slug: string;
  name: string;
  url: string;
  catalogRank: number | null;
  subscriberCount: number | null;
  views30d: number | null;
  sourceLabel: string;
  sourceUpdatedAt: string | null;
};

type TopicDefinition = {
  key: TopicKey;
  label: string;
  patterns: Array<{ term: string; expression: RegExp }>;
};

export const TOPIC_DEFINITIONS: TopicDefinition[] = [
  {
    key: "world_war_ii",
    label: "Вторая мировая война",
    patterns: makePatterns([
      ["Вторая мировая", "втор(?:ая|ой) миров"],
      ["Великая Отечественная", "велик(?:ая|ой) отечествен"],
      ["1941–1945", "\\b194[1-5]\\b"],
      ["Сталинград", "сталинград"],
      ["блокада", "блокад"],
      ["вермахт", "вермахт"],
      ["нацисты", "нацист"],
      ["Гитлер", "гитлер"],
    ]),
  },
  {
    key: "nineties",
    label: "90-е",
    patterns: makePatterns([
      ["90-е", "(?:90[-– ]?(?:е|х)|девяност)"],
      ["1990-е", "\\b199\\d\\b"],
      ["Ельцин", "ельцин"],
      ["перестройка", "перестройк"],
    ]),
  },
  {
    key: "ancient_rome",
    label: "Древний Рим",
    patterns: makePatterns([
      ["Древний Рим", "древн(?:ий|его) рим"],
      ["римляне", "римлян"],
      ["римский", "римск"],
      ["легион", "легион"],
      ["Цезарь", "цезар"],
      ["гладиатор", "гладиатор"],
    ]),
  },
  {
    key: "middle_ages",
    label: "Средневековье",
    patterns: makePatterns([
      ["Средневековье", "средневек"],
      ["рыцари", "рыцар"],
      ["крестоносцы", "крестонос"],
      ["викинги", "викинг"],
      ["феодалы", "феодал"],
      ["инквизиция", "инквизиц"],
    ]),
  },
  {
    key: "russian_empire",
    label: "Российская империя",
    patterns: makePatterns([
      ["Российская империя", "российск.{0,12}импер"],
      ["царская Россия", "царск"],
      ["Романовы", "романов"],
      ["Пётр I", "п[её]тр(?:а|у|ом)? i\\b"],
      ["Екатерина", "екатерин"],
      ["Николай II", "никола(?:й|я) ii\\b"],
      ["бояре", "бояр"],
      ["Пугачёв", "пугач[её]в"],
    ]),
  },
  {
    key: "ancient_world",
    label: "Древний мир",
    patterns: makePatterns([
      ["Древний мир", "древн"],
      ["Египет", "егип"],
      ["фараоны", "фараон"],
      ["шумеры", "шумер"],
      ["Вавилон", "вавилон"],
      ["скифы", "скиф"],
      ["Троя", "троян|троя\\b"],
      ["античность", "антич"],
      ["Спарта", "спарт"],
    ]),
  },
  {
    key: "ussr",
    label: "СССР",
    patterns: makePatterns([
      ["СССР", "ссср"],
      ["советский", "советск"],
      ["Сталин", "сталин"],
      ["Брежнев", "брежнев"],
      ["Хрущёв", "хрущ[её]в"],
      ["Ленин", "ленин"],
      ["большевики", "большевик"],
      ["космонавты", "космонавт"],
      ["Красная армия", "красн.{0,8}арми"],
    ]),
  },
  {
    key: "weapons",
    label: "Оружие",
    patterns: makePatterns([
      ["оружие", "оруж"],
      ["винтовка", "винтов"],
      ["пистолет", "пистолет"],
      ["автомат", "автомат"],
      ["танк", "танк"],
      ["самолёт", "самол[её]т"],
      ["штык", "штык"],
      ["меч", "меч(?:а|и|ом)?\\b"],
      ["доспехи", "доспех"],
      ["артиллерия", "артиллер"],
      ["ракета", "ракет"],
    ]),
  },
  {
    key: "everyday_life",
    label: "Быт",
    patterns: makePatterns([
      ["быт", "быт(?:а|у|ом)?\\b"],
      ["еда", "\\bел(?:и|а)|ед[ау]\\b|питани"],
      ["одежда", "одежд"],
      ["жильё", "жилищ|жиль[её]"],
      ["зарплата", "зарплат|жалован"],
      ["баня", "бан[яеи]"],
      ["привычки", "привыч"],
      ["семья", "семь[яеи]"],
      ["хлеб", "хлеб"],
    ]),
  },
  {
    key: "people",
    label: "Личности",
    patterns: makePatterns([
      ["биография", "биограф|жизнь .{0,40}(?:человека|писателя|актера|актёра|правителя)"],
      ["Наполеон", "наполеон"],
      ["Мэрилин Монро", "м[эе]рилин|монро"],
      ["Жуков", "жуков"],
      ["личность", "личност"],
      ["судьба", "судьб"],
    ]),
  },
  { key: "other", label: "Другое", patterns: [] },
];

function makePatterns(entries: Array<[string, string]>) {
  return entries.map(([term, source]) => ({
    term,
    expression: new RegExp(source, "iu"),
  }));
}

function normalizeForMatch(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("ru-RU");
}

export function classifyTitle(title: string): {
  topicKey: TopicKey;
  matchedTerms: string[];
  confidencePermille: number;
} {
  const normalized = normalizeForMatch(title);
  let best: { definition: TopicDefinition; terms: string[]; score: number } | null = null;

  for (const definition of TOPIC_DEFINITIONS) {
    if (definition.key === "other") continue;
    const terms = definition.patterns
      .filter(({ expression }) => expression.test(normalized))
      .map(({ term }) => term);
    if (terms.length === 0) continue;
    const score = terms.length;
    if (!best || score > best.score) best = { definition, terms, score };
  }

  if (!best) {
    return { topicKey: "other", matchedTerms: [], confidencePermille: 500 };
  }
  return {
    topicKey: best.definition.key,
    matchedTerms: best.terms,
    confidencePermille: Math.min(980, 780 + (best.terms.length - 1) * 70),
  };
}

export function parseCompetitorCsv(csv: string): SourceArticle[] {
  if (new TextEncoder().encode(csv).byteLength > 5_000_000) {
    throw new Error("CSV exceeds the 5 MB import limit.");
  }
  const rows = parseDelimitedRows(csv.replace(/^\uFEFF/, ""), ";");
  if (rows.length < 2) throw new Error("CSV must contain a header and at least one article.");
  if (rows.length > 20_001) throw new Error("CSV contains more than 20,000 articles.");

  const normalizedHeaders = rows[0].map(normalizeHeader);
  const channelIndex = findHeader(normalizedHeaders, ["канал", "channel"]);
  const titleIndex = findHeader(normalizedHeaders, ["заголовок", "title"]);
  const urlIndex = findHeader(normalizedHeaders, ["ссылка", "url"]);
  const viewsIndex = findHeader(normalizedHeaders, ["просмотры", "views"]);
  const publishedIndex = findOptionalHeader(normalizedHeaders, [
    "дата",
    "дата публикации",
    "published at",
    "published_at",
  ]);

  const seenUrls = new Set<string>();
  return rows.slice(1).map((row, index) => {
    const line = index + 2;
    const channelSlug = cleanText(row[channelIndex], 180, `channel at line ${line}`);
    const title = cleanText(row[titleIndex], 1_000, `title at line ${line}`);
    const url = cleanText(row[urlIndex], 2_000, `URL at line ${line}`);
    assertDzenArticleUrl(url, line);
    if (seenUrls.has(url)) throw new Error(`Duplicate article URL at line ${line}.`);
    seenUrls.add(url);

    const viewsRaw = row[viewsIndex]?.trim() ?? "";
    if (!/^\d+$/.test(viewsRaw)) throw new Error(`Invalid views at line ${line}.`);
    const views = Number(viewsRaw);
    if (!Number.isSafeInteger(views) || views < 0 || views > 2_000_000_000) {
      throw new Error(`Views are out of range at line ${line}.`);
    }

    let publishedAt: string | null = null;
    if (publishedIndex !== null && row[publishedIndex]?.trim()) {
      const parsed = new Date(row[publishedIndex].trim());
      if (Number.isNaN(parsed.valueOf())) throw new Error(`Invalid publication date at line ${line}.`);
      publishedAt = parsed.toISOString();
    }
    return { channelSlug, title, url, views, publishedAt };
  });
}

function parseDelimitedRows(input: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        value += character;
      }
      continue;
    }
    if (character === '"' && value.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      row.push(value);
      value = "";
    } else if (character === "\n") {
      row.push(value.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error("CSV has an unterminated quoted field.");
  if (value.length > 0 || row.length > 0) {
    row.push(value.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((candidate) => candidate.some((cell) => cell.trim().length > 0));
}

function normalizeHeader(value: string) {
  return normalizeForMatch(value).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function findHeader(headers: string[], choices: string[]) {
  const index = findOptionalHeader(headers, choices);
  if (index === null) throw new Error(`CSV is missing required column: ${choices[0]}.`);
  return index;
}

function findOptionalHeader(headers: string[], choices: string[]) {
  const normalizedChoices = choices.map(normalizeHeader);
  const index = headers.findIndex((header) => normalizedChoices.includes(header));
  return index < 0 ? null : index;
}

function cleanText(value: string | undefined, maximum: number, label: string) {
  const result = (value ?? "").normalize("NFKC").trim();
  if (!result) throw new Error(`Missing ${label}.`);
  if (result.length > maximum) throw new Error(`${label} exceeds ${maximum} characters.`);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(result)) {
    throw new Error(`${label} contains control characters.`);
  }
  return result;
}

function assertDzenArticleUrl(value: string, line: number) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid URL at line ${line}.`);
  }
  if (url.protocol !== "https:" || !/(^|\.)dzen\.ru$/iu.test(url.hostname) || !url.pathname.startsWith("/a/")) {
    throw new Error(`Only public https://dzen.ru/a/... article URLs are accepted (line ${line}).`);
  }
}

export function parseContentPlan(input: string): PlanItem[] {
  const lines = input.replace(/^\uFEFF/, "").split(/\r?\n/u);
  const items: PlanItem[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const title = lines[index].trim();
    if (!title || title.startsWith("КОНТЕНТ-ПЛАН") || title.startsWith("Дата:") || title.startsWith("Заголовков:") || /^=+$/u.test(title) || title.startsWith("Создано на")) continue;
    const formulaMatch = lines[index + 1]?.match(/^\s*Формула:\s*(.+)$/u);
    const adviceMatch = lines[index + 2]?.match(/^\s*Совет:\s*(.+)$/u);
    if (!formulaMatch || !adviceMatch) continue;
    items.push({
      order: items.length + 1,
      title,
      formula: formulaMatch[1].trim(),
      advice: adviceMatch[1].trim(),
      factCheckStatus: factCheckStatus(title),
    });
    index += 2;
  }
  if (items.length !== 14) throw new Error(`Expected 14 content-plan items, received ${items.length}.`);
  return items;
}

function factCheckStatus(title: string) {
  const normalized = normalizeForMatch(title);
  if (normalized.includes("ей 67") && normalized.includes("блокад")) return "blocked_chronology";
  if (normalized.includes("геморро")) return "required_disputed_claim";
  return "required";
}

export function channelId(projectId: string, slug: string) {
  return `${projectId}:channel:${slug.normalize("NFKC").toLocaleLowerCase("ru-RU")}`;
}

export function slugFromChannelUrl(value: string) {
  const url = new URL(value);
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "id" && parts[1]) return `id-${parts[1]}`;
  return parts.at(-1) ?? url.hostname;
}

export function externalArticleId(value: string) {
  const url = new URL(value);
  return url.pathname.split("/").filter(Boolean).at(-1) ?? value;
}

export function materializeArticles(
  sourceArticles: SourceArticle[],
  snapshotId: string,
): ClassifiedArticle[] {
  return sourceArticles.map((article) => {
    const classification = classifyTitle(article.title);
    const externalId = externalArticleId(article.url);
    return {
      ...article,
      id: `${snapshotId}:article:${externalId}`,
      externalId,
      channelId: channelId(HISTORY_PROJECT_ID, article.channelSlug),
      ...classification,
    };
  });
}

export function summarizeTopics(
  articles: ClassifiedArticle[],
  threshold: number,
): TopicSummary[] {
  return TOPIC_DEFINITIONS.map((definition, index) => {
    const matching = articles.filter((article) => article.topicKey === definition.key);
    const totalViews = matching.reduce((total, article) => total + article.views, 0);
    return {
      key: definition.key,
      label: definition.label,
      articleCount: matching.length,
      qualifiedCount: matching.filter((article) => article.views >= threshold).length,
      totalViews,
      averageViews: matching.length === 0 ? 0 : Math.round(totalViews / matching.length),
      maxViews: matching.reduce((maximum, article) => Math.max(maximum, article.views), 0),
      sortOrder: index + 1,
      keywords: definition.patterns.map(({ term }) => term),
    };
  });
}

export function summarizeChannels(articles: ClassifiedArticle[], threshold: number) {
  const slugs = [...new Set(articles.map((article) => article.channelSlug))];
  return slugs.map((slug) => {
    const matching = articles.filter((article) => article.channelSlug === slug);
    const views = matching.map((article) => article.views).sort((left, right) => left - right);
    const total = views.reduce((sum, value) => sum + value, 0);
    return {
      slug,
      channelId: channelId(HISTORY_PROJECT_ID, slug),
      articleCount: matching.length,
      averageViews: Math.round(total / matching.length),
      medianViews: Math.round(percentile(views, 0.5)),
      qualifiedCount: views.filter((value) => value >= threshold).length,
      maxViews: views.at(-1) ?? 0,
    };
  });
}

export function buildDictionarySummary(articles: ClassifiedArticle[], threshold: number) {
  const qualified = articles.filter((article) => article.views >= threshold);
  const sortedViews = qualified.map((article) => article.views).sort((left, right) => left - right);
  const totalViews = sortedViews.reduce((total, value) => total + value, 0);
  return {
    generatedFrom: "article headlines and observed view counts",
    caveat: "Popularity does not prove historical accuracy; every claim requires fact-checking.",
    headlineCount: qualified.length,
    minimumViews: sortedViews[0] ?? 0,
    maximumViews: sortedViews.at(-1) ?? 0,
    averageViews: qualified.length === 0 ? 0 : Math.round(totalViews / qualified.length),
    medianViews: Math.round(percentile(sortedViews, 0.5)),
    p25Views: Math.round(percentile(sortedViews, 0.25)),
    p75Views: Math.round(percentile(sortedViews, 0.75)),
    p90Views: Math.round(percentile(sortedViews, 0.9)),
    topicGroups: summarizeTopics(articles, threshold)
      .filter((topic) => topic.qualifiedCount > 0)
      .sort((left, right) => right.averageViews - left.averageViews),
  };
}

function percentile(sorted: number[], ratio: number) {
  if (sorted.length === 0) return 0;
  const position = (sorted.length - 1) * ratio;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

const DERIVED_PLAN_TEMPLATES: Record<TopicKey, Array<[string, string, string]>> = {
  ussr: [
    ["Почему привычная советская практика работала не так, как её помнят", "противоречие", "Начните с проверяемой цифры и отделите воспоминания от документа."],
    ["Один документ СССР, который меняет смысл известного события", "деталь", "Покажите источник и объясните границы вывода."],
  ],
  nineties: [
    ["Что на самом деле изменилось в быту россиян в 90-е", "до_и_после", "Сравните одинаковые показатели до и после, избегая ностальгических обобщений."],
    ["Почему один символ 90-х запомнили сильнее реальных цифр", "противоречие", "Сопоставьте массовое воспоминание со статистикой и источниками."],
  ],
  ancient_rome: [
    ["Как был устроен обычный день римского легионера", "быт", "Опирайтесь на археологию и первичные источники."],
    ["Что римляне делали иначе, чем показывают в кино", "миф", "Разберите три конкретных экранных штампа."],
  ],
  world_war_ii: [
    ["Одна цифра Второй мировой, которую часто приводят без контекста", "цифра", "Покажите методику подсчёта и диапазон оценок."],
    ["Почему известное решение военного командования остаётся спорным", "две_версии", "Дайте аргументы обеих историографических версий."],
  ],
  middle_ages: [
    ["Три мифа о Средневековье, которые не подтверждают источники", "число_факт", "Каждое опровержение свяжите с конкретным источником."],
    ["Как выглядел обычный день средневекового горожанина", "быт", "Не смешивайте страны и века в одном собирательном образе."],
  ],
  russian_empire: [
    ["Почему одна реформа Российской империи дала неожиданный результат", "результат", "Сопоставьте цель закона и измеримый итог."],
    ["Что платили за привычную вещь в Российской империи", "сравнение", "Переводите суммы осторожно и объясняйте метод сравнения."],
  ],
  ancient_world: [
    ["Семь изобретений Древнего мира, которыми пользуются до сих пор", "число_факт", "Для каждого пункта укажите датировку и археологическое свидетельство."],
    ["Почему один обычай Древнего мира кажется странным только сегодня", "смена_точки_зрения", "Объясните логику эпохи без модернизации прошлого."],
  ],
  weapons: [
    ["Почему это историческое оружие оказалось тупиковой ветвью", "результат", "Сравните назначение, стоимость и реальное применение."],
    ["Как одна деталь оружия меняла тактику целой армии", "деталь", "Покажите причинную связь, не приписывая всё одной технологии."],
  ],
  everyday_life: [
    ["Что ели люди этой эпохи каждый день, а не на пирах", "быт", "Разделяйте рацион сословий и регионов."],
    ["Сколько стоил обычный день человека в прошлом", "цифра", "Укажите цены, доходы и ограничения пересчёта."],
  ],
  people: [
    ["Привычка известного человека, которая повлияла на его решения", "личность", "Отделите свидетельства современников от поздних легенд."],
    ["Два решения исторической личности: почему одно помнят, а другое забыли", "сравнение", "Сравните последствия на одинаковом временном горизонте."],
  ],
  other: [
    ["Исторический факт, который меняет смысл после проверки источника", "проверка", "Покажите путь от популярной версии к первоисточнику."],
    ["Почему знакомая история оказалась сложнее школьного пересказа", "противоречие", "Не заменяйте один упрощённый миф другим."],
  ],
};

export function buildDerivedPlan(topics: TopicSummary[]): PlanItem[] {
  const ranked = [...topics].sort((left, right) => {
    if (right.qualifiedCount !== left.qualifiedCount) return right.qualifiedCount - left.qualifiedCount;
    return right.averageViews - left.averageViews;
  });
  const candidates = ranked.flatMap((topic) =>
    DERIVED_PLAN_TEMPLATES[topic.key].map(([title, formula, advice]) => ({
      title,
      formula,
      advice,
      topicWeight: topic.qualifiedCount,
    })),
  );
  return candidates.slice(0, 14).map((item, index) => ({
    order: index + 1,
    title: item.title,
    formula: item.formula,
    advice: item.advice,
    factCheckStatus: "required",
  }));
}

export function dictionarySummaryMarkdown(
  sourceLabel: string,
  summary: ReturnType<typeof buildDictionarySummary>,
) {
  const topicLines = summary.topicGroups
    .map(
      (topic, index) =>
        `${index + 1}. ${topic.label}: ${topic.qualifiedCount} заголовков, среднее ${topic.averageViews.toLocaleString("ru-RU")} просмотров.`,
    )
    .join("\n");
  return `# Словарь успеха: научно-популярная история

Источник: ${sourceLabel}

Фактически проанализировано заголовков: ${summary.headlineCount}.
Диапазон просмотров: ${summary.minimumViews.toLocaleString("ru-RU")}–${summary.maximumViews.toLocaleString("ru-RU")}.
Среднее: ${summary.averageViews.toLocaleString("ru-RU")}; медиана: ${summary.medianViews.toLocaleString("ru-RU")}.

## Тематические группы

${topicLines}

## Ограничение

${summary.caveat}
`;
}

export function serializeArticlesCsv(articles: Array<Pick<SourceArticle, "channelSlug" | "title" | "url" | "views" | "publishedAt">>) {
  const includeDate = articles.some((article) => article.publishedAt !== null);
  const header = includeDate
    ? ["Канал", "Заголовок", "Ссылка", "Просмотры", "Дата публикации"]
    : ["Канал", "Заголовок", "Ссылка", "Просмотры"];
  const rows = articles.map((article) => {
    const values: Array<string | number> = [article.channelSlug, article.title, article.url, article.views];
    if (includeDate) values.push(article.publishedAt ?? "");
    return values.map(csvCell).join(";");
  });
  return `\uFEFF${[header.map(csvCell).join(";"), ...rows].join("\r\n")}\r\n`;
}

function csvCell(value: string | number) {
  let text = String(value);
  if (/^[=+@-]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function serializeContentPlan(
  items: PlanItem[],
  nicheLabel = "Научно-популярная история",
) {
  const body = items
    .map((item) => `${item.title}\n   Формула: ${item.formula}\n   Совет: ${item.advice}`)
    .join("\n\n");
  return `КОНТЕНТ-ПЛАН: ${nicheLabel}\nЗаголовков: ${items.length}\n\n${body}\n`;
}

export async function sha256Hex(value: string | Uint8Array) {
  const input = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const stableBuffer = Uint8Array.from(input).buffer;
  const digest = await crypto.subtle.digest("SHA-256", stableBuffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function getSeedMaterial() {
  const sourceArticles = parseCompetitorCsv(articlesCsv);
  if (sourceArticles.length !== 1234) throw new Error(`Seed corpus integrity failure: ${sourceArticles.length} articles.`);
  const threshold = projectFixture.filter.minimumViews;
  const qualifiedCount = sourceArticles.filter((article) => article.views >= threshold).length;
  if (qualifiedCount !== 317) throw new Error(`Seed filter integrity failure: ${qualifiedCount} articles.`);

  const articles = materializeArticles(sourceArticles, HISTORY_SEED_SNAPSHOT_ID);
  const topics = summarizeTopics(articles, threshold);
  const dictionarySummary = buildDictionarySummary(articles, threshold);
  const plan = parseContentPlan(contentPlanText);
  const catalogChannels: ChannelSeed[] = catalogFixture.channels.map((channel) => {
    const slug = slugFromChannelUrl(channel.url);
    return {
      id: channelId(HISTORY_PROJECT_ID, slug),
      slug,
      name: channel.name,
      url: channel.url,
      catalogRank: channel.rank,
      subscriberCount: channel.subscribers,
      views30d: channel.views30d,
      sourceLabel: channel.source,
      sourceUpdatedAt: channel.sourceUpdatedAt,
    };
  });

  const bySlug = new Map(catalogChannels.map((channel) => [channel.slug, channel]));
  for (const article of articles) {
    if (!bySlug.has(article.channelSlug)) {
      const channel: ChannelSeed = {
        id: article.channelId,
        slug: article.channelSlug,
        name: article.channelSlug,
        url: `https://dzen.ru/${article.channelSlug}`,
        catalogRank: null,
        subscriberCount: null,
        views30d: null,
        sourceLabel: projectFixture.source.label,
        sourceUpdatedAt: projectFixture.source.catalogUpdatedAt,
      };
      catalogChannels.push(channel);
      bySlug.set(channel.slug, channel);
    }
  }

  return {
    project: projectFixture,
    sourceArticles,
    articles,
    topics,
    channelSummaries: summarizeChannels(articles, threshold),
    dictionarySummary,
    dictionaryMarkdown,
    dictionaryText,
    plan,
    catalogChannels,
    checksums: {
      articlesCsv: await sha256Hex(articlesCsv),
      dictionaryMarkdown: await sha256Hex(dictionaryMarkdown),
      contentPlan: await sha256Hex(contentPlanText),
    },
  };
}

export function getProjectFixture() {
  return projectFixture;
}
