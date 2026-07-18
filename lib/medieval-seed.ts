import { channelId, externalArticleId } from "./history-seed";

export const MEDIEVAL_PROJECT_ID = "medieval";
export const MEDIEVAL_SEED_SNAPSHOT_ID = "medieval-seed-2026-07-18";
export const MEDIEVAL_SOURCE_LABEL = "Dzen Guru 90-day exports, compact derived medieval selection";
export const MEDIEVAL_CAPTURED_AT = "2026-07-18T20:02:59+03:00";

export type MedievalTopicKey =
  | "daily_life"
  | "warfare"
  | "vikings"
  | "rus"
  | "steppe"
  | "church"
  | "dynasties"
  | "byzantium"
  | "knowledge";

export type MedievalSeedArticle = {
  id: string;
  externalId: string;
  channelId: string;
  channelSlug: string;
  title: string;
  url: string;
  views: number;
  publishedAt: null;
  topicKey: MedievalTopicKey;
  matchedTerms: string[];
  confidencePermille: number;
};

export type MedievalTopic = {
  key: MedievalTopicKey;
  label: string;
  description: string;
  keywords: string[];
};

type CompactArticle = [
  channelSlug: string,
  title: string,
  url: string,
  views: number,
  topicKey: MedievalTopicKey,
];

export const MEDIEVAL_TOPICS: MedievalTopic[] = [
  {
    key: "daily_life",
    label: "Быт и повседневность",
    description: "Гигиена, одежда, еда, цены и повседневный опыт людей Средневековья.",
    keywords: ["быт", "одежда", "соль", "специи", "замок", "гигиена"],
  },
  {
    key: "warfare",
    label: "Рыцари, войны и оружие",
    description: "Военная организация, оружие, крепости, рыцарство и важные сражения.",
    keywords: ["рыцарь", "меч", "армия", "крепость", "битва", "крестоносцы"],
  },
  {
    key: "vikings",
    label: "Викинги и Север",
    description: "Корабли, походы и военная культура скандинавского мира.",
    keywords: ["викинги", "драккар", "Сена", "Франкия"],
  },
  {
    key: "rus",
    label: "Средневековая Русь",
    description: "Русь, соседние народы, выбор веры и военная культура Восточной Европы.",
    keywords: ["Русь", "князь Владимир", "русские", "враги"],
  },
  {
    key: "steppe",
    label: "Монголы, половцы и степь",
    description: "Народы степи, их быт, происхождение и военное дело.",
    keywords: ["монголы", "половцы", "степь"],
  },
  {
    key: "church",
    label: "Церковь, вера и реликвии",
    description: "Монашество, реликвии и религиозные представления эпохи.",
    keywords: ["монахи", "Туринская плащаница", "вера", "грех"],
  },
  {
    key: "dynasties",
    label: "Династии и Столетняя война",
    description: "Капетинги, коронации, Жанна д'Арк и политические кризисы позднего Средневековья.",
    keywords: ["Капетинги", "Столетняя война", "Жанна д'Арк", "коронация"],
  },
  {
    key: "byzantium",
    label: "Византия и конец эпохи",
    description: "Восточная Римская империя и рубеж 1453 года.",
    keywords: ["Византия", "1453", "восточный Рим"],
  },
  {
    key: "knowledge",
    label: "Знания, технологии и мифы",
    description: "Алхимия, стремя и разбор привычных технологических мифов.",
    keywords: ["алхимик", "стремя", "технология", "миф"],
  },
];

const COMPACT_ARTICLES: CompactArticle[] = [
  ["worldlord", "Как мылись монголы без воды", "https://dzen.ru/a/aifzphWX8nxFoYds", 465828, "steppe"],
  ["worldlord", "Чем пахли женщины монголов", "https://dzen.ru/a/aiKDOIe3p0ciivS1", 76765, "steppe"],
  ["kingoffools", "Рыцарский меч, который не прижился: почему Русь пошла другим военным путем", "https://dzen.ru/a/aeQ28WDDxV2zzjL9", 65479, "warfare"],
  ["kingoffools", "Чьи рыцари считались лучшими?", "https://dzen.ru/a/actc3MoITQpFTwoG", 29429, "warfare"],
  ["kingoffools", "«Чёрная куча»: как рыцарь Флориан Гейер создал самый боеспособный отряд в истории немецкой Крестьянской войны", "https://dzen.ru/a/aeQyqA9cm0ccR0d5", 26998, "warfare"],
  ["kingoffools", "Дракон против дракона: почему викинги почти никогда не топили корабли, но всегда выходили победителями", "https://dzen.ru/a/actCc5IjRRRAyYfd", 26934, "vikings"],
  ["kingoffools", "Десятикратное сжатие: почему средневековые армии уступали античным по численности", "https://dzen.ru/a/ah-Od-g_NW6Wiyup", 18742, "warfare"],
  ["sergeytsvetkov.livejournal.com", "Происхождение половцев", "https://dzen.ru/a/afLdVFGUtWMPiGJx", 17631, "steppe"],
  ["kingoffools", "Тайна Жанны д'Арк: версия, которую историки не спешат отвергать", "https://dzen.ru/a/actY2QwHXmBvIhIg", 15921, "dynasties"],
  ["saturdaytrip", "Какие народы были первыми врагами русских до прихода монголо-татар и немцев?", "https://dzen.ru/a/aicgORYoJUFxJZyh", 11180, "rus"],
  ["kingoffools", "Нож, жир и щепотка белого безумия. Как соль построила зимний кошмар Средневековья", "https://dzen.ru/a/agGt9BUVayfxqcj1", 6533, "daily_life"],
  ["kingoffools", "Военное дело половцев", "https://dzen.ru/a/ai4xH7v8ZDKcKJFO", 6127, "steppe"],
  ["kingoffools", "Сколько стоил средневековый замок в пересчете на современные рубли", "https://dzen.ru/a/aknYkFrFY0Mv3OWx", 5897, "daily_life"],
  ["kingoffools", "Главный миф о монахах: почему их били и что такое «восьмой грех»", "https://dzen.ru/a/adHRUfM1wkwdvelU", 4332, "church"],
  ["kingoffools", "Главный миф о средневековой скромности: платье, которое называли «адскими вратами»", "https://dzen.ru/a/agAma4nV4xFggoxe", 3587, "daily_life"],
  ["kingoffools", "«Золотая башня» тевтонцев: зачем рыцари строили неприступные цитадели для уединения", "https://dzen.ru/a/aerajU7waHvUSY_o", 3359, "warfare"],
  ["sergeytsvetkov.livejournal.com", "Новости о Туринской плащанице", "https://dzen.ru/a/alfZMD9YCl2DBW8f", 3208, "church"],
  ["kingoffools", "Реймсская коронация 1328 года: как пресечение династии Капетингов проложило дорогу Столетней войне", "https://dzen.ru/a/ahpFgvuSMwTfJtEC", 2481, "dynasties"],
  ["kingoffools", "Главная лингвистическая ловушка: почему «хранитель одежды» в Средневековье пах отнюдь не лавандой", "https://dzen.ru/a/adyegn0JDDjE2BUm", 2390, "daily_life"],
  ["sergeytsvetkov.livejournal.com", "Византия, которой никогда не было. Как Запад отменил восточный Рим", "https://dzen.ru/a/aiehM-j3h2FwrLVP", 2186, "byzantium"],
  ["kingoffools", "«Проклятие Капетингов»: как личная драма и угасший род сделали неизбежной Столетнюю войну", "https://dzen.ru/a/aeSAfhAUI1kDvyxW", 2177, "dynasties"],
  ["kingoffools", "Иудейская Русь: почему князь Владимир не стал новым Моисеем и чем это грозило", "https://dzen.ru/a/ac3bnIC7InbmZAZd", 2074, "rus"],
  ["kingoffools", "1453: три битвы, которые положили конец эпохе неприступных крепостей", "https://dzen.ru/a/ae7icNB0MVV9qWrB", 2053, "byzantium"],
  ["kingoffools", "Типичная ошибка средневекового алхимика, которая стоила ему жизни", "https://dzen.ru/a/aeGSttU7AE96fZ-9", 1559, "knowledge"],
  ["kingoffools", "Петля, изменившая мир: спор о стремени, которое якобы создало рыцаря", "https://dzen.ru/a/aeGTlaYFtw5589sv", 1548, "knowledge"],
  ["kingoffools", "Драккары на Сене: первый большой рейд викингов вглубь Франкии", "https://dzen.ru/a/ajz-owB9WS1VS-Tb", 1535, "vikings"],
  ["kingoffools", "Не просто приправа: зачем средневековые европейцы везли специи через полмира", "https://dzen.ru/a/adm911FRBx1VGdoS", 1475, "daily_life"],
  ["kingoffools", "Почему в Средневековье зимой не воевали", "https://dzen.ru/a/aksNVduqyiEz9j1Q", 1452, "warfare"],
  ["kingoffools", "Битва при Трейдене: как языческая Литва встала на сторону христианской Риги против крестоносцев", "https://dzen.ru/a/ahzxktt9PjgaMjRu", 1258, "warfare"],
];

export const MEDIEVAL_CHANNELS = [
  ["stradayushcheye_srednevekovye", "Страдающее Средневековье"],
  ["worldlord", "WorldLord"],
  ["sergeytsvetkov.livejournal.com", "Сергей Цветков"],
  ["kingoffools", "Шут короля"],
  ["saturdaytrip", "Субботнее путешествие"],
] as const;

export const MEDIEVAL_PLAN = [
  ["Каких рыцарей современники считали лучшими — и по каким критериям", "сравнение источников", "Выбрать период и 3–4 независимых источника; отдельно обозначить пристрастность хронистов."],
  ["Во сколько обходился средневековый замок: разбор сохранившейся сметы", "документированная цифра", "Выбрать один объект, год и валюту; объяснить метод пересчёта без фиктивной точности."],
  ["Почему церковные запреты не остановили моду на пулены и эннены", "запрет и результат", "Не смешивать века и регионы; проверить, какие запреты действительно зафиксированы источниками."],
  ["Почему средневековые армии стали меньше античных", "причина и следствие", "Разобрать снабжение, управление и демографию."],
  ["Кем были половцы и почему их нельзя свести к образу кочевников-врагов", "смена точки зрения", "Показать происхождение, союзы и культурные связи."],
  ["Три версии тайны Жанны д'Арк — и что подтверждают документы", "три версии", "Маркировать гипотезы и дать проверяемые источники."],
  ["Что ели зимой в Средневековье и зачем была нужна соль", "повседневность", "Не смешивать регионы и сословия в один образ."],
  ["Почему специи стоили дорого: путь товара до средневекового рынка", "маршрут и цена", "Выбрать конкретный товар, период и маршрут; не переносить одну цену на всю Европу."],
  ["Почему одежда в Средневековье говорила о человеке больше паспорта", "деталь эпохи", "Разделить моду двора, города и деревни."],
  ["Как драккары дошли до Сены и изменили Франкию", "маршрут события", "Сопроводить хронологией и картой источников."],
  ["Почему 1453 год считают концом эпохи крепостей", "переломный момент", "Сравнить осадные технологии до и после события."],
  ["Что алхимики действительно открыли, пока искали невозможное", "миф и результат", "Не приписывать открытия одному человеку без подтверждения."],
  ["Создало ли стремя рыцаря: спор, который продолжается", "спорная версия", "Представить аргументы обеих историографических школ."],
  ["Как Капетинги проложили дорогу Столетней войне", "династическая цепочка", "Проверить родственные связи и даты по первичным справочникам."],
] as const;

export const MEDIEVAL_RULES = [
  ["Не копировать заголовки конкурентов", "Использовать наблюдаемую формулу спроса, но создавать самостоятельное редакционное обещание."],
  ["Не выдумывать факты", "Не выдумывать очевидцев, цитаты, цифры и причинные связи."],
  ["Факт отделять от версии", "Спорные трактовки явно маркировать и сопровождать проверяемыми источниками."],
  ["Проверять хронологию", "Даты, родственные связи и возможность личного свидетельства проверять до подготовки статьи."],
  ["Не смешивать эпохи и регионы", "Различия регионов, сословий и веков объяснять явно, а не объединять в один образ."],
  ["Не обещать тайны и секреты", "Слова «тайна» и «секрет» допустимы только при конкретном проверяемом предмете разбора."],
  ["Не использовать пустой кликбейт", "Заголовок обязан раскрывать обещание в первых трёх абзацах."],
] as const;

export const MEDIEVAL_BRAND = {
  name: "Средневековье без декораций",
  description:
    "Как люди Средневековья жили, воевали, торговали и верили. Разбираем источники, проверяем известные мифы и объясняем далёкую эпоху через конкретные вещи, решения и судьбы — без выдуманных сенсаций.",
};

export function getMedievalSeedArticles(): MedievalSeedArticle[] {
  return COMPACT_ARTICLES.map(([channelSlug, title, url, views, topicKey]) => {
    const externalId = externalArticleId(url);
    const topic = MEDIEVAL_TOPICS.find((item) => item.key === topicKey);
    return {
      id: `${MEDIEVAL_SEED_SNAPSHOT_ID}:article:${externalId}`,
      externalId,
      channelId: channelId(MEDIEVAL_PROJECT_ID, channelSlug),
      channelSlug,
      title,
      url,
      views,
      publishedAt: null,
      topicKey,
      matchedTerms: topic?.keywords.filter((term) =>
        title.toLocaleLowerCase("ru-RU").includes(term.toLocaleLowerCase("ru-RU")),
      ) ?? [],
      confidencePermille: 1000,
    };
  });
}

export function getMedievalDictionarySummary(minimumViews = 1000) {
  const sourceArticles = getMedievalSeedArticles();
  const articles = sourceArticles.filter((article) => article.views >= minimumViews);
  const views = articles.map((article) => article.views).sort((left, right) => left - right);
  const average = views.length
    ? Math.round(views.reduce((sum, value) => sum + value, 0) / views.length)
    : 0;
  const entitySummary = (id: string, fragments: string[]) => {
    const matching = articles.filter((article) =>
      fragments.some((fragment) => article.title.toLocaleLowerCase("ru-RU").includes(fragment)),
    );
    return {
      id,
      count: matching.length,
      avgViews: matching.length
        ? Math.round(matching.reduce((total, article) => total + article.views, 0) / matching.length)
        : 0,
    };
  };
  return {
    generatedFrom: `${articles.length} of 29 manually reviewed medieval headlines at ≥${minimumViews} observed views`,
    filterMinimumViews: minimumViews,
    caveat: "Популярность заголовка не подтверждает историческую точность; каждый тезис требует фактчекинга.",
    headlineCount: articles.length,
    minimumViews: views[0] ?? 0,
    maximumViews: views.at(-1) ?? 0,
    averageViews: average,
    medianViews: percentile(views, 0.5),
    p25Views: percentile(views, 0.25),
    p75Views: percentile(views, 0.75),
    p90Views: percentile(views, 0.9),
    entities: [
      {
        ...entitySummary("mongols", ["монгол"]),
        label: "Монголы и повседневность",
        detail: "Два заголовка дают крупнейший выброс корпуса; переносить этот результат на другие народы нельзя.",
      },
      {
        ...entitySummary("knights", ["рыцар", "меч", "стрем"]),
        label: "Рыцари, оружие и военная репутация",
        detail: "Работают сравнение, конкретный предмет и критерий превосходства.",
      },
      {
        ...entitySummary("steppe", ["половц", "кочев", "степ"]),
        label: "Половцы и степные народы",
        detail: "Прямой справочный запрос может быть востребован, но нуждается в контексте происхождения и связей.",
      },
    ],
    boosters: [
      {
        id: "specific-question",
        label: "Конкретный вопрос о повседневности",
        detail: "Вопрос должен обещать проверяемый ответ, а не сенсацию без источника.",
      },
      {
        id: "comparison",
        label: "Сравнение систем или решений",
        detail: "Нужно заранее назвать критерий сравнения и период.",
      },
      {
        id: "documented-number",
        label: "Документированная цена или масштаб",
        detail: "Число работает только вместе с объектом, датой и методом пересчёта.",
      },
    ],
    weakeners: [
      {
        id: "unknown-toponym",
        label: "Малоизвестное событие без контекста",
        detail: "Один топоним или дата не объясняют читателю, почему событие важно.",
      },
      {
        id: "academic-noun",
        label: "Энциклопедическое название без вопроса",
        detail: "Тема может быть сильной, но заголовку нужен конкретный исследовательский конфликт.",
      },
      {
        id: "unsupported-sensation",
        label: "Неподтверждённая сенсация",
        detail: "Она повышает риск недоверия и блокируется редакционным quality gate.",
      },
    ],
    formulas: [
      {
        id: "how-without-resource",
        label: "Как [люди] делали [действие] без [ресурс]",
        detail: "Использовать только если отсутствие ресурса и практика подтверждены источниками.",
      },
      {
        id: "documented-cost",
        label: "Во сколько обходился [объект]: разбор документа",
        detail: "Вместо эффектной современной суммы показать исходную смету и диапазон.",
      },
      {
        id: "ban-and-practice",
        label: "Почему [запрет] не остановил [практику]",
        detail: "Указать регион, век, автора запрета и свидетельства реальной практики.",
      },
    ],
    topicGroups: MEDIEVAL_TOPICS.map((topic) => {
      const matching = articles.filter((article) => article.topicKey === topic.key);
      const total = matching.reduce((sum, article) => sum + article.views, 0);
      return {
        id: topic.key,
        key: topic.key,
        label: topic.label,
        detail: topic.description,
        articleCount: matching.length,
        qualifiedCount: matching.length,
        averageViews: matching.length ? Math.round(total / matching.length) : 0,
      };
    }).filter((topic) => topic.articleCount > 0),
  };
}

export function getMedievalDictionaryMarkdown(minimumViews = 1000) {
  const summary = getMedievalDictionarySummary(minimumViews);
  const clusters = summary.topicGroups
    .map((topic) => `- ${topic.label}: ${topic.articleCount} заголовков, в среднем ${topic.averageViews} просмотров`)
    .join("\n");
  return `# Словарь успеха: Средневековье\n\nАктивный фильтр: просмотры ≥ ${minimumViews}. В расчёт вошло ${summary.headlineCount} из 29 редакционно проверенных заголовков.\n\nАВАТАР: мужчины и женщины 25–55 лет, которым нужна история без школьной скуки, но с фактами и понятными причинно-следственными связями.\n\n## Вывод\n\nЛучше всего работают конкретная деталь быта, парадокс и знакомый миф, который разбирается по источникам. Самый крупный выброс связан с повседневностью монголов, поэтому его нельзя механически переносить на все темы. В исходной выборке 23 из 29 релевантных публикаций принадлежат одному каналу — это обязательное ограничение анализа.\n\n## Тематические кластеры\n\n${clusters}\n\n## Редакционные правила\n\n- обещание заголовка раскрывается в первых трёх абзацах;\n- эпоха, регион и сословие всегда названы явно;\n- версия отделена от установленного факта;\n- даты и спорные цифры сопровождаются источниками;\n- заголовки конкурентов не копируются;\n- один вирусный заголовок не считается доказательством устойчивого спроса.\n`;
}

function percentile(sorted: number[], ratio: number) {
  if (!sorted.length) return 0;
  const position = (sorted.length - 1) * ratio;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return Math.round(sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower));
}
