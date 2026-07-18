"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";

type ProjectId = "history" | "medieval";

const projectOptions: Array<{ id: ProjectId; label: string; niche: string; mark: string }> = [
  { id: "history", label: "История для любознательных", niche: "Научно-популярная история", mark: "И" },
  { id: "medieval", label: "Средневековье без декораций", niche: "Средневековье", mark: "С" },
];

function projectUrl(projectId: ProjectId) {
  return `/api/projects/${projectId}`;
}

function actionsUrl(projectId: ProjectId) {
  return `/api/projects/${projectId}/actions`;
}

function exportUrl(projectId: ProjectId) {
  return `/api/projects/${projectId}/export`;
}

type Section =
  | "overview"
  | "research"
  | "competitors"
  | "corpus"
  | "dictionary"
  | "plan"
  | "brand"
  | "memory";

type UnknownRecord = Record<string, unknown>;

type ProjectInfo = {
  id: string;
  slug: string;
  title: string;
  status: string;
};

type NicheInfo = {
  name: string;
  description: string;
  decision: string;
  source: string;
  updatedAt: string;
  nextRefreshAt: string;
  potentialScore: number;
  estimatedIncomeRub: number;
  monthlyGrowthRate: number;
};

type RefreshInfo = {
  status: string;
  lastSuccess: string;
  lastAttempt: string;
  nextDue: string;
  lastError: string;
  blockedAuth: boolean;
};

type Article = {
  id: string;
  title: string;
  url: string;
  views: number;
  channel: string;
  topicKey: string;
  topicLabel: string;
};

type Channel = {
  id: string;
  name: string;
  url: string;
  topic: string;
  articleCount: number;
  totalViews: number;
  share: number;
  analyzed: boolean;
  topArticles: Article[];
};

type TopicGroup = {
  id: string;
  name: string;
  description: string;
  channels: Channel[];
};

type CorpusInfo = {
  archiveCount: number;
  rawCount: number;
  filteredCount: number;
  minViews: number;
  windowDays: number;
  analyzedChannels: number;
  weighting: "observed" | "equal";
  imbalanceWarning: string;
  dominantShare: number;
  articles: Article[];
};

type DictionaryEntry = {
  id: string;
  label: string;
  detail: string;
  count?: number;
  avgViews?: number;
};

type DictionaryInfo = {
  version: string;
  generatedAt: string;
  audience: string;
  summary: string;
  stats: {
    headlineCount: number;
    minimumViews: number;
    maximumViews: number;
    averageViews: number;
    medianViews: number;
    p25Views: number;
    p75Views: number;
    p90Views: number;
  };
  entities: DictionaryEntry[];
  clusters: DictionaryEntry[];
  boosters: DictionaryEntry[];
  weakeners: DictionaryEntry[];
  formulas: DictionaryEntry[];
};

type PlanItem = {
  id: string;
  title: string;
  formula: string;
  advice: string;
  status: string;
  publishAt: string;
  flags: string[];
  sourceOrder: number | null;
};

type BrandInfo = {
  name: string;
  description: string;
  avatarUrl: string;
  avatarPrompt: string;
  selectedAvatarKey: string;
  avatarOptions: Array<{ key: string; url: string; label: string }>;
  updatedAt: string;
};

type MemoryRule = {
  id: string;
  text: string;
  detail: string;
  scope: string;
  enabled: boolean;
  createdAt: string;
};

type CostEvent = {
  id: string;
  operation: string;
  model: string;
  tokens: number;
  cost: number;
  createdAt: string;
};

type ProteusBinding = {
  profileId: string;
  profileName: string;
  personaId: string;
  channelId: string;
  channelUrl: string;
  expectedAccount: string;
  status: string;
};

type ProjectData = {
  project: ProjectInfo;
  niche: NicheInfo;
  refresh: RefreshInfo;
  corpus: CorpusInfo;
  topicGroups: TopicGroup[];
  competitorCatalog: { total: number; channels: Channel[] };
  dictionary: DictionaryInfo;
  contentPlan: { items: PlanItem[] };
  brand: BrandInfo;
  memory: { rules: MemoryRule[] };
  costs: { currency: string; total: number; events: CostEvent[] };
  exports: Record<string, string>;
  proteus: ProteusBinding | null;
};

type Interpretation = {
  id: string;
  summary: string;
  proposedRules: string[];
};

const navItems: Array<{ id: Section; label: string; mark: string }> = [
  { id: "overview", label: "Обзор", mark: "О" },
  { id: "research", label: "Исследование", mark: "И" },
  { id: "competitors", label: "Конкуренты", mark: "К" },
  { id: "corpus", label: "Корпус", mark: "Д" },
  { id: "dictionary", label: "Словарь", mark: "С" },
  { id: "plan", label: "Контент-план", mark: "П" },
  { id: "brand", label: "Оформление", mark: "Ф" },
  { id: "memory", label: "Память / расходы", mark: "М" },
];

function asRecord(value: unknown): UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function number(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function boolean(value: unknown): boolean {
  return value === true || value === "true" || value === 1;
}

function firstValue(records: UnknownRecord[], keys: string[]): unknown {
  for (const record of records) {
    for (const key of keys) {
      if (record[key] !== undefined && record[key] !== null) return record[key];
    }
  }
  return undefined;
}

function parseArticle(value: unknown, index: number): Article {
  const item = asRecord(value);
  const topic = asRecord(item.topic);
  return {
    id: text(item.id) || text(item.url) || `article-${index}`,
    title: text(item.title) || text(item.headline),
    url: text(item.url) || text(item.link),
    views: number(item.views),
    channel: text(item.channel) || text(item.channelName) || text(item.channelSlug),
    topicKey: text(item.topicKey) || text(topic.key),
    topicLabel: text(item.topicLabel) || text(topic.label),
  };
}

function parseChannel(value: unknown, index: number): Channel {
  const item = asRecord(value);
  const topArticles = asArray(item.topArticles ?? item.topHeadlines ?? item.articles)
    .map(parseArticle)
    .filter((article) => article.title);
  const rawShare = number(item.share ?? item.sharePct ?? item.corpusShare);
  return {
    id: text(item.id) || text(item.slug) || text(item.url) || `channel-${index}`,
    name: text(item.name) || text(item.title) || text(item.slug),
    url: text(item.url) || text(item.link),
    topic: text(item.topic) || text(item.group),
    articleCount: number(item.articleCount ?? item.articlesCount),
    totalViews: number(item.totalViews ?? item.views),
    share: rawShare > 0 && rawShare <= 1 ? rawShare * 100 : rawShare,
    analyzed: boolean(item.analyzed ?? item.inCorpus),
    topArticles,
  };
}

function parseDictionaryEntry(value: unknown, index: number): DictionaryEntry {
  if (typeof value === "string") {
    return { id: `entry-${index}`, label: value, detail: "" };
  }
  const item = asRecord(value);
  return {
    id: text(item.id) || text(item.slug) || `entry-${index}`,
    label: text(item.label) || text(item.name) || text(item.title) || text(item.text),
    detail: text(item.detail) || text(item.description) || text(item.example),
    count:
      item.count === undefined && item.qualifiedCount === undefined
        ? undefined
        : number(item.count ?? item.qualifiedCount),
    avgViews:
      item.avgViews === undefined && item.averageViews === undefined
        ? undefined
        : number(item.avgViews ?? item.averageViews),
  };
}

function parsePlanItem(value: unknown, index: number): PlanItem {
  const item = asRecord(value);
  const title = text(item.title);
  const flags = asArray(item.flags ?? item.riskFlags).map(text).filter(Boolean);
  if (text(item.factCheckStatus) && text(item.factCheckStatus) !== "verified") {
    flags.push("fact_check");
  }
  if (/\b\d{2,3}\b.*(?:блокад|очевид|свидетел)|(?:блокад|очевид|свидетел).*\b\d{2,3}\b/iu.test(title)) {
    flags.push("chronology");
  }
  return {
    id: text(item.id) || `plan-${index}`,
    title,
    formula: text(item.formula),
    advice: text(item.advice) || text(item.recommendation),
    status: text(item.status),
    publishAt: text(item.publishAt) || text(item.scheduledAt),
    flags: [...new Set(flags)],
    sourceOrder:
      item.order === null || item.sourceOrder === null
        ? null
        : item.order === undefined && item.sourceOrder === undefined
          ? null
          : number(item.order ?? item.sourceOrder),
  };
}

function parseProjectPayload(value: unknown, requestedProjectId: ProjectId): ProjectData {
  const envelope = asRecord(value);
  const root = asRecord(envelope.data ?? envelope);
  const projectNode = asRecord(root.project);
  const sources = [root, projectNode];
  const projectMeta = Object.keys(projectNode).length ? projectNode : root;
  const nicheNode = asRecord(firstValue(sources, ["niche", "research"]));
  const refreshNode = asRecord(firstValue(sources, ["refresh", "refreshStatus", "sync"]));
  const corpusNode = asRecord(firstValue(sources, ["corpus", "dataset"]));
  const competitorsNode = asRecord(firstValue(sources, ["competitors"]));
  const dictionaryNode = asRecord(firstValue(sources, ["dictionary", "successDictionary"]));
  const planRaw = firstValue(sources, ["contentPlan", "plan"]);
  const planNode = asRecord(planRaw);
  const brandNode = asRecord(firstValue(sources, ["brand", "branding"]));
  const memoryNode = asRecord(firstValue(sources, ["memory", "projectBrain"]));
  const costsNode = asRecord(firstValue(sources, ["costs", "costLedger"]));
  const catalogNode = asRecord(firstValue(sources, ["competitorCatalog", "catalog"]));
  const topicGroupsRaw =
    firstValue(sources, ["topicGroups", "competitorGroups"]) ??
    competitorsNode.topicGroups ??
    competitorsNode.groups ?? [];
  const catalogRaw =
    (Array.isArray(firstValue(sources, ["competitorCatalog"]))
      ? firstValue(sources, ["competitorCatalog"])
      : undefined) ??
    catalogNode.channels ?? competitorsNode.catalog ?? corpusNode.channels;
  const articles = asArray(corpusNode.articles ?? corpusNode.topArticles)
    .map(parseArticle)
    .filter((article) => article.title);
  const catalogChannels = asArray(catalogRaw).map(parseChannel).filter((channel) => channel.name);
  const analyzedChannels = asArray(corpusNode.analyzedChannelStats)
    .map(parseChannel)
    .filter((channel) => channel.name);
  const channelLookup = new Map<string, Channel>();
  for (const channel of [...catalogChannels, ...analyzedChannels]) {
    channelLookup.set(channel.id, channel);
    const record = asRecord(asArray(catalogRaw).find((candidate) => {
      const raw = asRecord(candidate);
      return text(raw.slug) === channel.id || text(raw.id) === channel.id;
    }));
    if (text(record.slug)) channelLookup.set(text(record.slug), channel);
  }
  const parsedTopicGroups = asArray(topicGroupsRaw).map((value, index) => {
    const group = asRecord(value);
    const key = text(group.key) || text(group.id) || `group-${index}`;
    const matching = articles.filter((article) => article.topicKey === key);
    const grouped = new Map<string, Article[]>();
    for (const article of matching) {
      const items = grouped.get(article.channel) ?? [];
      items.push(article);
      grouped.set(article.channel, items);
    }
    const derivedChannels = [...grouped.entries()]
      .map(([slug, channelArticles], channelIndex) => {
        const known = channelLookup.get(slug);
        const totalViews = channelArticles.reduce((sum, article) => sum + article.views, 0);
        return {
          id: known?.id || slug || `${key}-channel-${channelIndex}`,
          name: known?.name || slug,
          url: known?.url || `https://dzen.ru/${slug}`,
          topic: text(group.label) || text(group.name),
          articleCount: channelArticles.length,
          totalViews,
          share: articles.length ? (channelArticles.length / articles.length) * 100 : 0,
          analyzed: true,
          topArticles: [...channelArticles].sort((left, right) => right.views - left.views).slice(0, 3),
        } satisfies Channel;
      })
      .filter((channel) => channel.name);
    return {
      id: key,
      name: text(group.label) || text(group.name) || key,
      description: text(group.description) || text(group.summary),
      channels: derivedChannels.length
        ? derivedChannels
        : asArray(group.channels).map(parseChannel).filter((channel) => channel.name),
    } satisfies TopicGroup;
  }).filter((group) => group.name);
  const dictionarySummary = asRecord(dictionaryNode.summary);
  const dictionaryMarkdown = text(dictionaryNode.rawMarkdown);
  const audienceMatch = dictionaryMarkdown.match(/^АВАТАР:\s*(.+)$/imu);
  const imbalanceNode = asRecord(corpusNode.imbalance);
  const dominantNode = asRecord(imbalanceNode.dominantChannel);
  const events = asArray(costsNode.events).map((value, index) => {
    const item = asRecord(value);
    const inputTokens = number(item.inputTokens);
    const outputTokens = number(item.outputTokens);
    return {
      id: text(item.id) || `cost-${index}`,
      operation: text(item.operation) || text(item.label) || text(item.action),
      model: text(item.model),
      tokens: number(item.tokens) || inputTokens + outputTokens,
      cost: item.costMicrounits === undefined
        ? number(item.cost ?? item.amount)
        : number(item.costMicrounits) / 1_000_000,
      createdAt: text(item.createdAt) || text(item.timestamp),
    };
  });
  const proteusNode = asRecord(projectNode.proteus ?? firstValue(sources, ["proteus", "browserProfile"]));
  const exportsRaw = firstValue(sources, ["exports"]);
  const exportMap: Record<string, string> = {};
  if (Array.isArray(exportsRaw)) {
    for (const value of exportsRaw) {
      const descriptor = asRecord(value);
      const kind = text(descriptor.kind);
      if (kind && descriptor.available === true) {
        exportMap[kind] = `${exportUrl(requestedProjectId)}?kind=${encodeURIComponent(kind)}`;
      }
    }
  } else {
    for (const [kind, url] of Object.entries(asRecord(exportsRaw))) {
      if (typeof url === "string") exportMap[kind] = url;
    }
  }
  const projectId = text(projectMeta.id) || text(projectMeta.slug);
  const projectTitle = text(projectMeta.title) || text(projectMeta.name);

  if (!projectId || !projectTitle) {
    throw new Error("API проекта не вернул обязательные поля project.id и project.title.");
  }
  const selectedAvatarKey = text(brandNode.selectedAvatarKey) || "avatar-selected";
  const avatarOptions = asArray(brandNode.avatarOptions).map((value, index) => {
    const option = asRecord(value);
    const key = text(option.key) || `avatar-${index + 1}`;
    const publicName = key === "avatar-selected"
      ? "avatar-1-selected.jpg"
      : key === "avatar-2" || key === "avatar-3" || key === "avatar-4"
        ? `${key}.jpg`
        : text(option.fileName);
    return {
      key,
      url:
        text(option.url) ||
        (requestedProjectId === "history" && publicName
          ? `/downloads/history/${publicName}`
          : ""),
      label: text(option.label) || `Вариант ${index + 1}`,
    };
  }).filter((option) => option.url);
  const selectedAvatar = avatarOptions.find((option) => option.key === selectedAvatarKey);

  return {
    project: {
      id: projectId,
      slug: text(projectMeta.slug),
      title: projectTitle,
      status: text(projectMeta.status),
    },
    niche: {
      name: text(nicheNode.name) || text(nicheNode.title) || text(nicheNode.label) || text(projectNode.niche),
      description: text(nicheNode.description) || text(nicheNode.caveat),
      decision: text(nicheNode.decision) || text(nicheNode.rationale),
      source: text(nicheNode.source) || text(corpusNode.sourceLabel) || text(projectNode.sourceLabel),
      updatedAt: text(nicheNode.updatedAt) || text(nicheNode.collectedAt) || text(corpusNode.fetchedAt),
      nextRefreshAt: text(nicheNode.nextRefreshAt) || text(corpusNode.nextRefreshAt),
      potentialScore: number(nicheNode.potentialScore),
      estimatedIncomeRub: number(nicheNode.estimatedIncomeRub),
      monthlyGrowthRate: number(nicheNode.monthlyGrowthRate),
    },
    refresh: {
      status: text(refreshNode.status),
      lastSuccess: text(refreshNode.lastSuccess) || text(refreshNode.lastSuccessAt),
      lastAttempt: text(refreshNode.lastAttempt) || text(refreshNode.lastAttemptAt),
      nextDue: text(refreshNode.nextDue) || text(refreshNode.nextRefreshAt) || text(refreshNode.dueAt),
      lastError: text(refreshNode.lastError) || text(refreshNode.error),
      blockedAuth:
        boolean(refreshNode.blockedAuth ?? refreshNode.requiresAuth) ||
        /auth|login|session|авториз/iu.test(text(refreshNode.lastError) || text(refreshNode.error)),
    },
    corpus: {
      archiveCount: number(asRecord(corpusNode.provenance).sourceCorpusArticles),
      rawCount: number(corpusNode.rawCount ?? corpusNode.totalCount ?? corpusNode.totalArticles),
      filteredCount: number(corpusNode.filteredCount ?? corpusNode.retainedArticles),
      minViews: number(corpusNode.minViews ?? corpusNode.viewThreshold ?? corpusNode.minimumViews ?? asRecord(projectNode.filter).minimumViews),
      windowDays: number(corpusNode.windowDays ?? corpusNode.periodDays ?? asRecord(corpusNode.provenance).corpusWindowDays),
      analyzedChannels: number(
        corpusNode.analyzedChannels ?? competitorsNode.analyzedCount,
      ),
      weighting:
        text(corpusNode.weighting) === "equal" || text(imbalanceNode.activeWeighting) === "equal_channel"
          ? "equal"
          : "observed",
      imbalanceWarning: text(imbalanceNode.warning),
      dominantShare: number(dominantNode.share) * (number(dominantNode.share) <= 1 ? 100 : 1),
      articles,
    },
    topicGroups: parsedTopicGroups,
    competitorCatalog: {
      total: number(catalogNode.total ?? competitorsNode.catalogTotal ?? corpusNode.catalogChannels) || catalogChannels.length,
      channels: catalogChannels,
    },
    dictionary: {
      version: text(dictionaryNode.version) || String(number(corpusNode.version) || ""),
      generatedAt: text(dictionaryNode.generatedAt) || text(corpusNode.fetchedAt),
      audience: text(dictionaryNode.audience) || text(dictionaryNode.avatar) || text(audienceMatch?.[1]),
      summary: text(dictionaryNode.summary) || text(dictionarySummary.caveat) || text(dictionaryNode.caveat),
      stats: {
        headlineCount: number(dictionarySummary.headlineCount),
        minimumViews: number(dictionarySummary.minimumViews),
        maximumViews: number(dictionarySummary.maximumViews),
        averageViews: number(dictionarySummary.averageViews),
        medianViews: number(dictionarySummary.medianViews),
        p25Views: number(dictionarySummary.p25Views),
        p75Views: number(dictionarySummary.p75Views),
        p90Views: number(dictionarySummary.p90Views),
      },
      entities: asArray(dictionaryNode.entities).map(parseDictionaryEntry).filter((item) => item.label),
      clusters: asArray(dictionaryNode.clusters ?? dictionarySummary.topicGroups).map(parseDictionaryEntry).filter((item) => item.label),
      boosters: asArray(dictionaryNode.boosters).map(parseDictionaryEntry).filter((item) => item.label),
      weakeners: asArray(dictionaryNode.weakeners).map(parseDictionaryEntry).filter((item) => item.label),
      formulas: asArray(dictionaryNode.formulas ?? dictionaryNode.constructions)
        .map(parseDictionaryEntry)
        .filter((item) => item.label),
    },
    contentPlan: {
      items: asArray(Array.isArray(planRaw) ? planRaw : planNode.items ?? planNode.topics).map(parsePlanItem).filter((item) => item.title),
    },
    brand: {
      name: text(brandNode.name),
      description: text(brandNode.description),
      avatarUrl: selectedAvatar?.url || text(brandNode.avatarUrl) || text(brandNode.avatar) || exportMap.brand_avatar || "",
      avatarPrompt: text(brandNode.avatarPrompt) || text(brandNode.prompt),
      selectedAvatarKey,
      avatarOptions,
      updatedAt: text(brandNode.updatedAt),
    },
    memory: {
      rules: asArray(memoryNode.rules).map((value, index) => {
        const item = asRecord(value);
        return {
          id: text(item.id) || `rule-${index}`,
          text: text(item.text) || text(item.title),
          detail: text(item.detail),
          scope: text(item.scope),
          enabled: item.enabled !== false,
          createdAt: text(item.createdAt),
        };
      }),
    },
    costs: {
      currency: text(costsNode.currency) || "RUB",
      total: costsNode.total === undefined
        ? asRecord(costsNode.totals).costMicrounits === undefined
          ? events.reduce((sum, event) => sum + event.cost, 0)
          : number(asRecord(costsNode.totals).costMicrounits) / 1_000_000
        : number(costsNode.total),
      events,
    },
    exports: exportMap,
    proteus: Object.keys(proteusNode).length
      ? {
          profileId: text(proteusNode.profileId) || text(proteusNode.id),
          profileName: text(proteusNode.profileName) || text(proteusNode.name),
          personaId: text(proteusNode.personaId),
          channelId: text(proteusNode.channelId),
          channelUrl: text(proteusNode.channelUrl),
          expectedAccount: text(proteusNode.expectedAccount),
          status: text(proteusNode.status),
        }
      : null,
  };
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("ru-RU").format(value);
}

function formatMoney(value: number, currency: string): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: currency || "RUB",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function toDateTimeLocal(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

async function readJson(response: Response): Promise<unknown> {
  const type = response.headers.get("content-type") ?? "";
  const body = type.includes("application/json")
    ? await response.json()
    : await response.text();
  if (!response.ok) {
    const record = asRecord(body);
    const message =
      text(record.error) ||
      text(asRecord(record.error).message) ||
      text(record.message);
    throw new Error(message || `Сервер вернул HTTP ${response.status}.`);
  }
  return body;
}

function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action ? <div className="page-heading__action">{action}</div> : null}
    </header>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="history-empty">{children}</div>;
}

function DictionaryList({
  title,
  items,
}: {
  title: string;
  items: DictionaryEntry[];
}) {
  return (
    <section className="card history-dictionary-card">
      <div className="card-kicker">{title}</div>
      {items.length ? (
        <ul className="history-evidence-list">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.label}</strong>
                {item.detail ? <p>{item.detail}</p> : null}
              </div>
              {item.count !== undefined || item.avgViews !== undefined ? (
                <span>
                  {item.count !== undefined ? `${formatNumber(item.count)}×` : ""}
                  {item.avgViews !== undefined
                    ? ` · ${formatNumber(item.avgViews)} просм.`
                    : ""}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>Раздел ещё не сформирован из корпуса.</EmptyState>
      )}
    </section>
  );
}

export default function Home() {
  const [projectId, setProjectId] = useState<ProjectId>("history");
  const [projectReady, setProjectReady] = useState(false);
  const [active, setActive] = useState<Section>("overview");
  const [mobileNav, setMobileNav] = useState(false);
  const [data, setData] = useState<ProjectData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogLimit, setCatalogLimit] = useState(30);
  const [minimumViewsDraft, setMinimumViewsDraft] = useState(1000);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackScope, setFeedbackScope] = useState("project");
  const [interpretation, setInterpretation] = useState<Interpretation | null>(null);
  const [brandDraft, setBrandDraft] = useState<BrandInfo>({
    name: "",
    description: "",
    avatarUrl: "",
    avatarPrompt: "",
    selectedAvatarKey: "",
    avatarOptions: [],
    updatedAt: "",
  });
  const [planDraft, setPlanDraft] = useState<PlanItem>({
    id: "",
    title: "",
    formula: "",
    advice: "",
    status: "idea",
    publishAt: "",
    flags: [],
    sourceOrder: null,
  });
  const [proteusDraft, setProteusDraft] = useState({
    profileId: "",
    expectedAccount: "",
    channelUrl: "",
  });

  const activeProjectRef = useRef<ProjectId>("history");
  const loadGenerationRef = useRef(0);
  const loadControllerRef = useRef<AbortController | null>(null);
  const mutationGenerationRef = useRef(0);
  const mutationControllerRef = useRef<AbortController | null>(null);
  const writeInFlightRef = useRef(false);

  const loadProject = useCallback(async (requestedProjectId: ProjectId, quiet = false) => {
    const generation = ++loadGenerationRef.current;
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;
    const isCurrentRequest = () =>
      !controller.signal.aborted &&
      generation === loadGenerationRef.current &&
      requestedProjectId === activeProjectRef.current;

    if (!isCurrentRequest()) return;
    if (quiet) setReloading(true);
    else setLoading(true);
    setLoadError("");
    try {
      const response = await fetch(projectUrl(requestedProjectId), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
      const payload = await readJson(response);
      if (!isCurrentRequest()) return;
      const parsed = parseProjectPayload(payload, requestedProjectId);
      if (parsed.project.id !== requestedProjectId) {
        throw new Error("Сервер вернул данные другого проекта.");
      }
      setData(parsed);
      setBrandDraft(parsed.brand);
      setMinimumViewsDraft(parsed.corpus.minViews);
      setProteusDraft({
        profileId: parsed.proteus?.profileId || "",
        expectedAccount: parsed.proteus?.expectedAccount || "",
        channelUrl: parsed.proteus?.channelUrl || "",
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (isCurrentRequest()) {
        setLoadError(error instanceof Error ? error.message : "Не удалось загрузить проект.");
      }
    } finally {
      if (isCurrentRequest()) {
        setLoading(false);
        setReloading(false);
      }
      if (loadControllerRef.current === controller) {
        loadControllerRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const requested = new URL(window.location.href).searchParams.get("project");
      if (requested === "medieval" || requested === "history") {
        activeProjectRef.current = requested;
        setProjectId(requested);
      }
      setProjectReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!projectReady) return;
    activeProjectRef.current = projectId;
    const timer = window.setTimeout(() => void loadProject(projectId), 0);
    return () => {
      window.clearTimeout(timer);
      loadControllerRef.current?.abort();
    };
  }, [loadProject, projectId, projectReady]);

  useEffect(() => () => {
    loadControllerRef.current?.abort();
    mutationControllerRef.current?.abort();
  }, []);

  const postAction = useCallback(async (
    requestedProjectId: ProjectId,
    payload: UnknownRecord,
    signal?: AbortSignal,
  ): Promise<unknown> => {
    const response = await fetch(actionsUrl(requestedProjectId), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    return readJson(response);
  }, []);

  const runProjectWrite = useCallback(async (
    name: string,
    fallbackError: string,
    operation: (
      requestedProjectId: ProjectId,
      signal: AbortSignal,
      isCurrent: () => boolean,
    ) => Promise<void>,
  ) => {
    if (writeInFlightRef.current) return;

    const requestedProjectId = activeProjectRef.current;
    const generation = ++mutationGenerationRef.current;
    const controller = new AbortController();
    mutationControllerRef.current = controller;
    writeInFlightRef.current = true;
    const isCurrent = () =>
      !controller.signal.aborted &&
      generation === mutationGenerationRef.current &&
      requestedProjectId === activeProjectRef.current;

    setBusyAction(name);
    setActionError("");
    setNotice("");
    try {
      await operation(requestedProjectId, controller.signal, isCurrent);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (isCurrent()) {
        setActionError(error instanceof Error ? error.message : fallbackError);
      }
    } finally {
      if (generation === mutationGenerationRef.current) {
        writeInFlightRef.current = false;
        setBusyAction("");
      }
      if (mutationControllerRef.current === controller) {
        mutationControllerRef.current = null;
      }
    }
  }, []);

  const mutateAndReload = useCallback(
    async (name: string, payload: UnknownRecord, success: string) => {
      await runProjectWrite(
        name,
        "Действие не выполнено.",
        async (requestedProjectId, signal, isCurrent) => {
          await postAction(requestedProjectId, payload, signal);
          await loadProject(requestedProjectId, true);
          if (isCurrent()) setNotice(success);
        },
      );
    },
    [loadProject, postAction, runProjectWrite],
  );

  const navigate = (section: Section) => {
    setActive(section);
    setMobileNav(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const switchProject = (nextProjectId: ProjectId) => {
    if (nextProjectId === projectId || writeInFlightRef.current) return;
    activeProjectRef.current = nextProjectId;
    loadControllerRef.current?.abort();
    loadGenerationRef.current += 1;
    setData(null);
    setLoading(true);
    setLoadError("");
    setActionError("");
    setNotice("");
    setInterpretation(null);
    setFeedbackText("");
    setFeedbackScope("project");
    setCatalogQuery("");
    setCatalogLimit(30);
    setPlanDraft({
      id: "",
      title: "",
      formula: "",
      advice: "",
      status: "idea",
      publishAt: "",
      flags: [],
      sourceOrder: null,
    });
    setActive("overview");
    setProjectId(nextProjectId);
    const url = new URL(window.location.href);
    if (nextProjectId === "history") url.searchParams.delete("project");
    else url.searchParams.set("project", nextProjectId);
    window.history.replaceState({}, "", url);
  };

  const exportHref = (kind: string) => data?.exports[kind] || "";

  const refreshProject = () => {
    void runProjectWrite(
      "refresh",
      "Источник не проверен.",
      async (requestedProjectId, signal, isCurrent) => {
        let response: UnknownRecord;
        try {
          response = asRecord(
            await postAction(
              requestedProjectId,
              { action: "refresh", force: true },
              signal,
            ),
          );
        } catch (error) {
          await loadProject(requestedProjectId, true);
          throw error;
        }
        const result = asRecord(response.result);
        await loadProject(requestedProjectId, true);
        if (!isCurrent()) return;
        setNotice(
          result.skipped === true
            ? "Проверка выполнена: источник ещё не требует обновления."
            : "Проверка источника завершена. Актуальный статус показан в журнале обновления.",
        );
      },
    );
  };

  const importSnapshot = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    await runProjectWrite(
      "import_snapshot",
      "Импорт не выполнен.",
      async (requestedProjectId, signal, isCurrent) => {
        if (file.size > 15 * 1024 * 1024) {
          throw new Error("Файл больше 15 МБ. Разделите экспорт и повторите импорт.");
        }
        const fileText = await file.text();
        if (signal.aborted) return;
        if (!fileText.trim()) throw new Error("Выбранный файл пуст.");
        const isCatalogJson = file.name.toLocaleLowerCase("ru-RU").endsWith(".json") || file.type === "application/json";
        if (isCatalogJson) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(fileText);
          } catch {
            throw new Error("JSON не разобран. Проверьте синтаксис экспортированного файла.");
          }
          const catalog = asRecord(parsed);
          if (!Array.isArray(catalog.channels)) {
            throw new Error("JSON должен содержать массив channels.");
          }
          await postAction(requestedProjectId, {
            action: "import_snapshot",
            channels: catalog.channels,
            sourceLabel: text(catalog.sourceLabel) || text(catalog.source) || "Dzen Guru manual export",
            sourceUpdatedAt: text(catalog.sourceUpdatedAt),
            capturedAt: new Date().toISOString(),
          }, signal);
        } else {
          await postAction(requestedProjectId, {
            action: "import_snapshot",
            csvText: fileText,
            source: "Dzen Guru manual export",
            fileName: file.name,
          }, signal);
        }
        await loadProject(requestedProjectId, true);
        if (!isCurrent()) return;
        setNotice(
          isCatalogJson
            ? "Каталог конкурентов синхронизирован; последний успешный корпус сохранён без изменений."
            : "CSV импортирован и сохранён как новая версия корпуса.",
        );
      },
    );
    input.value = "";
  };

  const interpretFeedback = async (event: FormEvent) => {
    event.preventDefault();
    const clean = feedbackText.trim();
    if (!clean) return;
    await runProjectWrite(
      "interpret_feedback",
      "Замечание не интерпретировано.",
      async (requestedProjectId, signal, isCurrent) => {
        const response = asRecord(
          await postAction(requestedProjectId, {
            action: "interpret_feedback",
            text: clean,
            scope: feedbackScope,
          }, signal),
        );
        const result = asRecord(
          response.interpretation ??
          asRecord(response.data).interpretation ??
          response.result ??
          response,
        );
        const proposedRules = asArray(result.proposedRules ?? result.rules).map((item) => {
          if (typeof item === "string") return item;
          const record = asRecord(item);
          return text(record.text) || text(record.title);
        }).filter(Boolean);
        if (!proposedRules.length && text(result.interpretedDetail)) {
          proposedRules.push(text(result.interpretedDetail));
        }
        const affectedAreas = asArray(result.affectedAreas).map(text).filter(Boolean);
        if (affectedAreas.length) proposedRules.push(`Затронутые области: ${affectedAreas.join(", ")}.`);
        const parsed: Interpretation = {
          id: text(result.id),
          summary: text(result.summary) || text(result.interpretedTitle),
          proposedRules,
        };
        if (!parsed.id || !parsed.summary) {
          throw new Error("Сервер не вернул интерпретацию для подтверждения.");
        }
        if (isCurrent()) setInterpretation(parsed);
      },
    );
  };

  const confirmFeedback = async () => {
    if (!interpretation) return;
    const interpretationId = interpretation.id;
    await runProjectWrite(
      "confirm_feedback",
      "Правило не сохранено.",
      async (requestedProjectId, signal, isCurrent) => {
        await postAction(requestedProjectId, {
          action: "confirm_feedback",
          interpretationId,
        }, signal);
        await loadProject(requestedProjectId, true);
        if (!isCurrent()) return;
        setInterpretation(null);
        setFeedbackText("");
        setNotice("Правило подтверждено и сохранено в памяти проекта.");
      },
    );
  };

  const saveBrand = (event: FormEvent) => {
    event.preventDefault();
    void mutateAndReload(
      "save_brand",
      {
        action: "save_brand",
        name: brandDraft.name.trim(),
        description: brandDraft.description.trim(),
        selectedAvatarKey: brandDraft.selectedAvatarKey,
        avatarPrompt: brandDraft.avatarPrompt.trim(),
      },
      "Оформление сохранено в проекте.",
    );
  };

  const savePlanItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const publishAt = String(form.get("publishAt") ?? "");
    const editableFlags = new Set(
      form.getAll("riskFlag").map((value) => String(value)),
    );
    const preservedFlags = planDraft.flags.filter(
      (flag) => flag !== "chronology" && flag !== "fact_check",
    );
    void mutateAndReload(
      "save_calendar_item",
      {
        action: "save_calendar_item",
        item: {
          id: planDraft.id || undefined,
          title: String(form.get("title") ?? "").trim(),
          formula: String(form.get("formula") ?? "").trim(),
          advice: String(form.get("advice") ?? "").trim(),
          status: String(form.get("status") ?? "idea"),
          publishAt: publishAt
            ? new Date(publishAt).toISOString()
            : null,
          flags: [...new Set([...preservedFlags, ...editableFlags])],
        },
      },
      "Позиция контент-плана сохранена.",
    );
  };

  const saveCorpusFilter = (event: FormEvent) => {
    event.preventDefault();
    void mutateAndReload(
      "set_filter",
      {
        action: "set_filter",
        minimumViews: minimumViewsDraft,
        equalWeight: data?.corpus.weighting === "equal",
      },
      "Фильтр сохранён, производные показатели пересчитаны.",
    );
  };

  const saveProteusBinding = (event: FormEvent) => {
    event.preventDefault();
    void mutateAndReload(
      "save_proteus_binding",
      {
        action: "save_proteus_binding",
        binding: {
          profileId: proteusDraft.profileId.trim() || null,
          expectedAccount: proteusDraft.expectedAccount.trim() || null,
          channelUrl: proteusDraft.channelUrl.trim() || null,
        },
      },
      "Привязка Proteus сохранена в проекте.",
    );
  };

  const matchingCatalog = useMemo(() => {
    if (!data) return [];
    const query = catalogQuery.trim().toLocaleLowerCase("ru-RU");
    const channels = query
      ? data.competitorCatalog.channels.filter((channel) =>
          `${channel.name} ${channel.topic}`.toLocaleLowerCase("ru-RU").includes(query),
        )
      : data.competitorCatalog.channels;
    return channels;
  }, [catalogQuery, data]);
  const filteredCatalog = matchingCatalog.slice(0, catalogLimit);

  if (loading && !data) {
    const loadingProject = projectId === "history" ? "История" : "Средневековье";
    return (
      <main className="history-state-page" aria-busy="true">
        <div className="history-spinner" aria-hidden="true" />
        <h1>{`Загружаем проект «${loadingProject}»`}</h1>
        <p>Получаем сохранённый корпус, словарь, план и оформление.</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="history-state-page">
        <span className="history-state-mark" aria-hidden="true">!</span>
        <h1>Проект не загрузился</h1>
        <p role="alert">{loadError || "API вернул пустой ответ."}</p>
        <button className="button button--primary" onClick={() => void loadProject(projectId)}>
          Повторить
        </button>
      </main>
    );
  }

  const renderOverview = () => {
    const stages = [
      ["Исследование", Boolean(data.niche.name)],
      ["Конкуренты", data.topicGroups.length > 0],
      ["Корпус", data.corpus.rawCount > 0],
      ["Словарь", data.dictionary.entities.length + data.dictionary.clusters.length > 0],
      ["14 тем", data.contentPlan.items.length === 14],
      ["Оформление", Boolean(data.brand.name && (projectId === "medieval" || data.brand.avatarUrl))],
    ] as const;
    return (
      <>
        <PageHeader
          eyebrow="Сохранённый проект"
          title={data.project.title}
          description="Один проверяемый путь от фактического корпуса Dzen Guru до оформления исторического канала. Все значения ниже пришли из API проекта."
          action={
            <button className="button button--primary" onClick={() => void refreshProject()} disabled={busyAction === "refresh"}>
              {busyAction === "refresh" ? "Проверяем…" : "Проверить источник"}
            </button>
          }
        />
        <div className="history-kpis">
          <div className="card"><span>Каталог каналов</span><strong>{formatNumber(data.competitorCatalog.total)}</strong><small>не смешан с корпусом</small></div>
          <div className="card"><span>Проанализировано</span><strong>{formatNumber(data.corpus.analyzedChannels)}</strong><small>канала в текущем snapshot</small></div>
          {data.corpus.archiveCount > data.corpus.rawCount ? <div className="card"><span>Собрано в архиве</span><strong>{formatNumber(data.corpus.archiveCount)}</strong><small>статей до редакторского отбора</small></div> : null}
          <div className="card"><span>Raw-корпус</span><strong>{formatNumber(data.corpus.rawCount)}</strong><small>статей до фильтра</small></div>
          <div className="card"><span>После фильтра</span><strong>{formatNumber(data.corpus.filteredCount)}</strong><small>от {formatNumber(data.corpus.minViews)} просмотров</small></div>
        </div>
        <div className="history-overview-grid">
          <section className="card history-stage-card">
            <div className="card-header"><div><div className="card-kicker">Готовность данных</div><h2>Этапы проекта</h2></div></div>
            <ol>
              {stages.map(([label, ready], index) => (
                <li key={label}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{label}</strong>
                  <em className={ready ? "is-ready" : "is-waiting"}>{ready ? "Готово" : "Нет данных"}</em>
                </li>
              ))}
            </ol>
          </section>
          <section className="card history-source-card">
            <div className="card-kicker">Последний успешный snapshot</div>
            <h2>{data.niche.source || "Источник не указан"}</h2>
            <dl>
              <div><dt>Успешно</dt><dd>{formatDate(data.refresh.lastSuccess || data.niche.updatedAt)}</dd></div>
              <div><dt>Последняя попытка</dt><dd>{formatDate(data.refresh.lastAttempt)}</dd></div>
              <div><dt>Следующая проверка</dt><dd>{formatDate(data.refresh.nextDue || data.niche.nextRefreshAt)}</dd></div>
            </dl>
            {data.refresh.lastError ? <p className="history-inline-error">{data.refresh.lastError}</p> : null}
            <button className="text-button" onClick={() => navigate("corpus")}>Открыть журнал обновления →</button>
          </section>
        </div>
        <form className="card history-proteus-card" onSubmit={saveProteusBinding}>
          <div><div className="card-kicker">Proteus</div><h2>Привязка браузерного профиля</h2><p>Авторизация и создание канала выполняются вручную. Здесь сохраняются только ожидаемый профиль, аккаунт и URL созданного канала.</p></div>
          <div className="history-proteus-fields"><label>Profile ID<input value={proteusDraft.profileId} onChange={(event) => setProteusDraft({...proteusDraft,profileId:event.target.value})} /></label><label>Ожидаемый аккаунт<input type="email" value={proteusDraft.expectedAccount} onChange={(event) => setProteusDraft({...proteusDraft,expectedAccount:event.target.value})} /></label><label>URL канала Дзен<input type="url" placeholder="https://dzen.ru/..." value={proteusDraft.channelUrl} onChange={(event) => setProteusDraft({...proteusDraft,channelUrl:event.target.value})} /></label><button className="button button--secondary" disabled={busyAction === "save_proteus_binding"}>{busyAction === "save_proteus_binding" ? "Сохраняем…" : "Сохранить привязку"}</button></div>
        </form>
      </>
    );
  };

  const renderResearch = () => (
    <>
      <PageHeader
        eyebrow="День 1 · выбор ниши"
        title={data.niche.name || "Исследование ещё не сохранено"}
        description={`Здесь нет универсального рейтинга: показано сохранённое решение проекта «${data.project.title}» и его происхождение.`}
          action={<button className="button button--secondary" onClick={() => void refreshProject()} disabled={busyAction === "refresh"}>Проверить источник</button>}
      />
      <section className="card history-research-card">
        <div className="history-research-copy">
          <div className="card-kicker">Решение</div>
          <h2>{data.niche.name || "Нет данных"}</h2>
          {data.niche.description ? <p>{data.niche.description}</p> : null}
          {data.niche.decision ? <blockquote>{data.niche.decision}</blockquote> : <EmptyState>Обоснование ниши ещё не сохранено.</EmptyState>}
        </div>
        <dl className="history-meta-list">
          <div><dt>Источник</dt><dd>{data.niche.source || "—"}</dd></div>
          <div><dt>Последняя успешная версия</dt><dd>{formatDate(data.refresh.lastSuccess || data.niche.updatedAt)}</dd></div>
          <div><dt>Следующее обновление</dt><dd>{formatDate(data.refresh.nextDue || data.niche.nextRefreshAt)}</dd></div>
          <div><dt>Окно корпуса</dt><dd>{data.corpus.windowDays ? `${data.corpus.windowDays} дней` : "—"}</dd></div>
        </dl>
      </section>
      <div className="history-research-metrics">
        <div className="card"><span>Оценка потенциала Dzen Guru</span><strong>{formatNumber(data.niche.potentialScore)}</strong><small>сохранённое значение источника</small></div>
        <div className="card"><span>Оценка дохода</span><strong>{formatMoney(data.niche.estimatedIncomeRub,"RUB")}</strong><small>не гарантия выручки</small></div>
        <div className="card"><span>Месячный рост</span><strong>{data.niche.monthlyGrowthRate ? new Intl.NumberFormat("ru-RU",{style:"percent",maximumFractionDigits:1}).format(data.niche.monthlyGrowthRate) : "Нет данных"}</strong><small>{data.niche.monthlyGrowthRate ? "сохранённая оценка" : "источник не дал отдельную оценку подниши"}</small></div>
      </div>
      {data.refresh.blockedAuth ? (
        <section className="history-auth-warning" role="status">
          <strong>Автоматическое обновление остановлено авторизацией Dzen Guru.</strong>
          <p>Последняя успешная версия сохранена и не заменена ошибкой. Откройте авторизованный профиль Proteus или импортируйте свежий CSV/JSON вручную.</p>
          <button className="button button--secondary" onClick={() => navigate("corpus")}>Перейти к импорту</button>
        </section>
      ) : null}
    </>
  );

  const renderCompetitors = () => (
    <>
      <PageHeader
        eyebrow="Тематическое поле"
        title="Конкуренты по темам"
        description={`${formatNumber(data.competitorCatalog.total)} каналов доступны в каталоге; ${formatNumber(data.corpus.analyzedChannels)} канала входят в текущий корпус. Эти числа намеренно не смешиваются.`}
      />
      {data.topicGroups.length ? (
        <div className="history-topic-groups">
          {data.topicGroups.map((group) => (
            <section className="card history-topic-group" key={group.id}>
              <div className="card-header">
                <div><div className="card-kicker">Тематический блок</div><h2>{group.name}</h2>{group.description ? <p>{group.description}</p> : null}</div>
                <span className="history-count-badge">{group.channels.length}</span>
              </div>
              <div className="history-channel-list">
                {group.channels.map((channel) => (
                  <article key={channel.id} className="history-channel-card">
                    <div className="history-channel-head">
                      <div><strong>{channel.name}</strong>{channel.url ? <a href={channel.url} target="_blank" rel="noreferrer">Открыть канал ↗</a> : null}</div>
                      <span>{channel.share ? `${channel.share.toFixed(1)}% корпуса` : "доля не указана"}</span>
                    </div>
                    <dl>
                      <div><dt>Статьи</dt><dd>{formatNumber(channel.articleCount)}</dd></div>
                      <div><dt>Просмотры</dt><dd>{formatNumber(channel.totalViews)}</dd></div>
                    </dl>
                    {channel.topArticles.length ? (
                      <ol className="history-top-headlines">
                        {channel.topArticles.slice(0, 3).map((article) => (
                          <li key={article.id}>
                            {article.url ? <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a> : <span>{article.title}</span>}
                            <small>{formatNumber(article.views)} просмотров</small>
                          </li>
                        ))}
                      </ol>
                    ) : <EmptyState>Топ-заголовки не сохранены.</EmptyState>}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : <EmptyState>Проанализированные каналы ещё не распределены по тематическим блокам.</EmptyState>}
      <section className="card history-catalog">
        <div className="card-header">
          <div><div className="card-kicker">Следующие выгрузки</div><h2>Каталог каналов · {formatNumber(data.competitorCatalog.total)}</h2></div>
          <label className="history-search"><span>Поиск по каталогу</span><input type="search" value={catalogQuery} onChange={(event) => { setCatalogQuery(event.target.value); setCatalogLimit(30); }} placeholder="Название или тема" /></label>
        </div>
        {filteredCatalog.length ? (
          <div className="history-catalog-grid">
            {filteredCatalog.map((channel) => (
              <div key={channel.id}>
                <span>{channel.topic || "Тема не указана"}</span>
                <strong>{channel.name}</strong>
                {channel.url ? <a href={channel.url} target="_blank" rel="noreferrer">Перейти ↗</a> : null}
              </div>
            ))}
          </div>
        ) : <EmptyState>По этому запросу каналов нет.</EmptyState>}
        <div className="history-catalog-footer">
          <p className="history-list-note">Показано {filteredCatalog.length} из {matchingCatalog.length}{catalogQuery.trim() ? ` найденных · всего в каталоге ${data.competitorCatalog.total}` : ""}.</p>
          {filteredCatalog.length < matchingCatalog.length ? <button className="button button--secondary" onClick={() => setCatalogLimit((limit) => Math.min(limit + 30, matchingCatalog.length))}>Показать ещё</button> : null}
        </div>
      </section>
    </>
  );

  const renderCorpus = () => (
    <>
      <PageHeader
        eyebrow="90-дневная выгрузка"
        title="Корпус и обновление"
        description="Raw-данные, производный фильтр и последняя успешная версия хранятся раздельно. Ошибка авторизации не уничтожает рабочий snapshot."
        action={<button className="button button--primary" onClick={() => void refreshProject()} disabled={busyAction === "refresh"}>{busyAction === "refresh" ? "Проверяем источник…" : "Проверить источник"}</button>}
      />
      <div className={`history-kpis ${data.corpus.archiveCount > data.corpus.rawCount ? "" : "history-kpis--three"}`}>
        {data.corpus.archiveCount > data.corpus.rawCount ? <div className="card"><span>Архив источников</span><strong>{formatNumber(data.corpus.archiveCount)}</strong><small>собрано до ручного отбора</small></div> : null}
        <div className="card"><span>Raw</span><strong>{formatNumber(data.corpus.rawCount)}</strong><small>без удаления строк</small></div>
        <div className="card"><span>Фильтр</span><strong>{formatNumber(data.corpus.filteredCount)}</strong><small>просмотры ≥ {formatNumber(data.corpus.minViews)}</small></div>
        <div className="card"><span>Каналы</span><strong>{formatNumber(data.corpus.analyzedChannels)}</strong><small>в анализируемом корпусе</small></div>
      </div>
      <form className="card history-filter-card" onSubmit={saveCorpusFilter}>
        <div><div className="card-kicker">Сохраняемый фильтр</div><h2>Минимум просмотров</h2><p>Raw-корпус остаётся неизменным; порог влияет на filtered-версию, словарь и тематические показатели.</p></div>
        <label><span>Просмотры ≥</span><input type="number" min={0} max={10000000} step={1} value={minimumViewsDraft} onChange={(event) => setMinimumViewsDraft(Number(event.target.value))} required /></label>
        <button className="button button--secondary" disabled={busyAction === "set_filter" || minimumViewsDraft === data.corpus.minViews}>{busyAction === "set_filter" ? "Пересчитываем…" : "Применить фильтр"}</button>
      </form>
      <section className="card history-update-card">
        <div>
          <div className="card-kicker">Еженедельное обновление</div>
          <h2>{data.refresh.blockedAuth ? "Нужна авторизованная сессия" : data.refresh.status || "Статус не указан"}</h2>
          <dl className="history-meta-list">
            <div><dt>Последний успех</dt><dd>{formatDate(data.refresh.lastSuccess)}</dd></div>
            <div><dt>Последняя попытка</dt><dd>{formatDate(data.refresh.lastAttempt)}</dd></div>
            <div><dt>Следующий срок</dt><dd>{formatDate(data.refresh.nextDue)}</dd></div>
          </dl>
          {data.refresh.lastError ? <p className="history-inline-error" role="alert">{data.refresh.lastError}</p> : null}
          <p className="history-snapshot-note">Пока новая версия не прошла проверку, интерфейс продолжает показывать последний успешный snapshot.</p>
        </div>
        <div className="history-import-panel">
          <strong>{projectId === "medieval" ? "Обновить каталог каналов" : "Импортировать JSON/CSV"}</strong>
          <p>{projectId === "medieval" ? "Загрузите проверенный JSON-каталог из Dzen Guru. Каталог обновится отдельно, а тематический корпус из 29 статей останется активным до редакторской проверки новой выгрузки." : "Скачайте актуальную выгрузку в авторизованном Dzen Guru и загрузите её сюда. Исходный файл будет сохранён как отдельная версия."}</p>
          <label className={`button button--secondary history-file-button ${busyAction === "import_snapshot" ? "is-disabled" : ""}`}>
            {busyAction === "import_snapshot" ? "Импортируем…" : projectId === "medieval" ? "Выбрать JSON каталога" : "Выбрать JSON/CSV"}
            <input type="file" accept={projectId === "medieval" ? ".json,application/json" : ".csv,.json,text/csv,application/json"} onChange={importSnapshot} disabled={busyAction === "import_snapshot"} />
          </label>
        </div>
      </section>
      <section className="history-provenance-warning" role="note">
        <strong>Ограничение исходного CSV</strong>
        <p>Ручная выгрузка Dzen Guru содержит канал, заголовок, ссылку и просмотры, но не содержит дату публикации и время снятия показаний. Поэтому диапазон «90 дней» подтверждается manifest запуска, а не самой строкой CSV.</p>
      </section>
      <section className="card history-weighting-card">
        <div><div className="card-kicker">Баланс корпуса</div><h2>{data.corpus.imbalanceWarning || (data.corpus.dominantShare ? `Доминирующий канал даёт ${data.corpus.dominantShare.toFixed(1)}% строк корпуса` : "Доля каналов в корпусе")}</h2><p>Наблюдаемое распределение полезно для аудита, но способно смещать словарь. Равные веса позволяют каждому из проанализированных каналов одинаково влиять на выводы, не меняя raw-данные.</p></div>
        <div className="history-segmented" aria-label="Вес каналов">
          <button className={data.corpus.weighting === "observed" ? "is-active" : ""} onClick={() => void mutateAndReload("weighting", { action: "set_corpus_weighting", mode: "observed" }, "Сохранены наблюдаемые веса корпуса.")}>Как в выгрузке</button>
          <button className={data.corpus.weighting === "equal" ? "is-active" : ""} onClick={() => void mutateAndReload("weighting", { action: "set_corpus_weighting", mode: "equal" }, "Сохранены равные веса каналов.")}>Равные веса</button>
        </div>
      </section>
      <section className="card history-exports">
        <div className="card-header"><div><div className="card-kicker">Артефакты</div><h2>Скачать фактические данные</h2></div></div>
        <div>
          {[['raw','Raw CSV'],['filtered','Filtered CSV'],['titles','Заголовки TXT'],['title_views','Заголовки + просмотры']].filter(([kind]) => Boolean(exportHref(kind))).map(([kind,label]) => <a className="button button--secondary" href={exportHref(kind)} key={kind}>{label}</a>)}
        </div>
      </section>
      {data.corpus.articles.length ? (
        <section className="card history-table-card">
          <div className="card-header"><div><div className="card-kicker">Проверка корпуса</div><h2>Верхние строки по просмотрам</h2></div></div>
          <div className="history-table-scroll"><table><caption className="sr-only">Статьи корпуса</caption><thead><tr><th>Канал</th><th>Заголовок</th><th>Просмотры</th></tr></thead><tbody>{data.corpus.articles.slice(0,10).map((article) => <tr key={article.id}><td>{article.channel || "—"}</td><td>{article.url ? <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a> : article.title}</td><td>{formatNumber(article.views)}</td></tr>)}</tbody></table></div>
        </section>
      ) : null}
    </>
  );

  const renderDictionary = () => (
    <>
      <PageHeader
        eyebrow={data.dictionary.version ? `Версия ${data.dictionary.version}` : "Словарь успеха"}
        title={`Словарь ниши «${data.niche.name || data.project.title}»`}
        description="Выводы строятся только из сохранённой filtered-версии корпуса и должны раскрываться до исходных заголовков."
        action={<div className="history-export-cluster">{[["dictionary_md","MD"],["dictionary_txt","TXT"],["dictionary_pdf","PDF"]].filter(([kind]) => Boolean(exportHref(kind))).map(([kind,label]) => <a className="button button--secondary" href={exportHref(kind)} key={kind}>{label}</a>)}</div>}
      />
      <section className="card history-dictionary-intro">
        <div><div className="card-kicker">Аудитория</div><h2>{data.dictionary.audience || "Не сформирована"}</h2>{data.dictionary.summary ? <p>{data.dictionary.summary}</p> : null}</div>
        <dl><div><dt>Основа</dt><dd>{formatNumber(data.corpus.filteredCount)} заголовков</dd></div><div><dt>Сформирован</dt><dd>{formatDate(data.dictionary.generatedAt)}</dd></div></dl>
      </section>
      <div className="history-dictionary-stats">
        <div className="card"><span>Заголовки</span><strong>{formatNumber(data.dictionary.stats.headlineCount)}</strong></div>
        <div className="card"><span>Диапазон</span><strong>{formatNumber(data.dictionary.stats.minimumViews)}–{formatNumber(data.dictionary.stats.maximumViews)}</strong></div>
        <div className="card"><span>Среднее</span><strong>{formatNumber(data.dictionary.stats.averageViews)}</strong></div>
        <div className="card"><span>Медиана</span><strong>{formatNumber(data.dictionary.stats.medianViews)}</strong></div>
        <div className="card"><span>P90</span><strong>{formatNumber(data.dictionary.stats.p90Views)}</strong></div>
      </div>
      <div className="history-dictionary-grid">
        <DictionaryList title="Сущности" items={data.dictionary.entities} />
        <DictionaryList title="Тематические кластеры" items={data.dictionary.clusters} />
        <DictionaryList title="Усилители" items={data.dictionary.boosters} />
        <DictionaryList title="Ослабители" items={data.dictionary.weakeners} />
        <DictionaryList title="Конструкции заголовков" items={data.dictionary.formulas} />
      </div>
    </>
  );

  const renderPlan = () => {
    const sourceTopics = data.contentPlan.items.filter((item) => item.sourceOrder !== null);
    const calendarEntries = data.contentPlan.items.filter((item) => item.sourceOrder === null);
    return <>
      <PageHeader
        eyebrow="День 2 · темы"
        title={`Контент-план · ${sourceTopics.length} из 14`}
        description="Каждая тема хранит формулу, редакторский совет и флаги проверки. План не считается готовым, пока в нём не ровно 14 сохранённых позиций."
        action={exportHref("content_plan") ? <a className="button button--secondary" href={exportHref("content_plan")}>Скачать план</a> : undefined}
      />
      {sourceTopics.length !== 14 ? <div className="history-plan-warning" role="status">Сейчас сохранено {sourceTopics.length}. Для завершения урока требуется ровно 14 исходных тем.</div> : null}
      <div className="history-plan-layout">
        <section className="history-plan-list" aria-label="Темы контент-плана">
          {sourceTopics.length ? sourceTopics.map((item, index) => (
            <article className="card history-plan-item" key={item.id}>
              <span>{String(index + 1).padStart(2,"0")}</span>
              <div><h2>{item.title}</h2>{item.formula ? <p><strong>Формула:</strong> {item.formula}</p> : null}{item.advice ? <p>{item.advice}</p> : null}<div className="history-flag-row">{item.flags.map((flag) => <em className={`history-flag history-flag--${flag.toLowerCase().replaceAll("_","-")}`} key={flag}>{flag === "chronology" ? "Проверить хронологию" : flag === "fact_check" ? "Фактчек" : flag === "audience_mismatch" ? "Не совпадает с ЦА" : flag === "impossible_witness_age" ? "Невозможный возраст очевидца" : flag === "disputed_claim" ? "Спорная версия" : flag}</em>)}{item.publishAt ? <small>{formatDate(item.publishAt)}</small> : null}</div></div>
              <button className="text-button" onClick={() => setPlanDraft({...item,id:"",sourceOrder:null,status:item.publishAt ? "scheduled" : "idea",publishAt:toDateTimeLocal(item.publishAt)})}>В календарь</button>
            </article>
          )) : <EmptyState>Темы ещё не созданы из словаря.</EmptyState>}
          {calendarEntries.length ? <section className="card history-calendar-saved"><div className="card-kicker">Сохранённые календарные записи</div>{calendarEntries.map((item) => <div key={item.id}><strong>{item.title}</strong><span>{item.publishAt ? formatDate(item.publishAt) : item.status}</span></div>)}</section> : null}
        </section>
        <form className="card history-plan-form" onSubmit={savePlanItem}>
          <div className="card-kicker">Календарь</div>
          <h2>Новая запись</h2>
          <label>Заголовок<input name="title" value={planDraft.title} onChange={(event) => setPlanDraft({...planDraft,title:event.target.value})} required /></label>
          <label>Формула<input name="formula" value={planDraft.formula} onChange={(event) => setPlanDraft({...planDraft,formula:event.target.value})} /></label>
          <label>Совет<textarea name="advice" rows={4} value={planDraft.advice} onChange={(event) => setPlanDraft({...planDraft,advice:event.target.value})} /></label>
          <label>Статус<select name="status" value={planDraft.status} onChange={(event) => setPlanDraft({...planDraft,status:event.target.value})}><option value="idea">Идея</option><option value="draft">Черновик</option><option value="ready">Готово</option><option value="scheduled">Запланировано</option></select></label>
          <label>Дата публикации<input name="publishAt" type="datetime-local" value={planDraft.publishAt} onChange={(event) => setPlanDraft({...planDraft,publishAt:event.target.value})} /></label>
          <fieldset><legend>Проверки</legend><label><input name="riskFlag" value="chronology" type="checkbox" checked={planDraft.flags.includes("chronology")} onChange={(event) => setPlanDraft({...planDraft,flags:event.target.checked?[...new Set([...planDraft.flags,"chronology"])]:planDraft.flags.filter((flag)=>flag!=="chronology")})} /> Хронология</label><label><input name="riskFlag" value="fact_check" type="checkbox" checked={planDraft.flags.includes("fact_check")} onChange={(event) => setPlanDraft({...planDraft,flags:event.target.checked?[...new Set([...planDraft.flags,"fact_check"])]:planDraft.flags.filter((flag)=>flag!=="fact_check")})} /> Фактчек</label></fieldset>
          <button className="button button--primary button--full" disabled={busyAction === "save_calendar_item"}>{busyAction === "save_calendar_item" ? "Сохраняем…" : "Сохранить в календаре"}</button>
          {planDraft.title ? <button type="button" className="text-button" onClick={() => setPlanDraft({id:"",title:"",formula:"",advice:"",status:"idea",publishAt:"",flags:[],sourceOrder:null})}>Очистить форму</button> : null}
        </form>
      </div>
    </>;
  };

  const renderBrand = () => {
    const hasAvatarWorkflow = projectId === "history";
    const chosenAvatar = brandDraft.avatarOptions.find((option) => option.key === brandDraft.selectedAvatarKey);
    return <>
      <PageHeader
        eyebrow="Упаковка канала"
        title={data.brand.name || "Оформление ещё не сохранено"}
        description={hasAvatarWorkflow
          ? "Редактирование работает с persisted-версией проекта. Аватар отображается только из реального файла, который вернул API."
          : "Для проекта о Средневековье сохранены только название и описание: изображения по условию не создавались."}
        action={exportHref("bundle") ? <a className="button button--secondary" href={exportHref("bundle")}>Скачать комплект</a> : undefined}
      />
      <div className="history-brand-layout">
        <form className="card history-brand-form" onSubmit={saveBrand}>
          <div className="card-header"><div><div className="card-kicker">Brand editor</div><h2>Название и описание</h2></div>{data.brand.updatedAt ? <small>Сохранено {formatDate(data.brand.updatedAt)}</small> : null}</div>
          <label>Название <small>{brandDraft.name.length}/33</small><input maxLength={33} value={brandDraft.name} onChange={(event) => setBrandDraft({...brandDraft,name:event.target.value})} required /></label>
          <label>Описание <small>{brandDraft.description.length}/300</small><textarea maxLength={300} rows={6} value={brandDraft.description} onChange={(event) => setBrandDraft({...brandDraft,description:event.target.value})} required /></label>
          {hasAvatarWorkflow ? <>
            <label>Промпт аватара <small>{brandDraft.avatarPrompt.length}/2000</small><textarea maxLength={2000} rows={5} value={brandDraft.avatarPrompt} onChange={(event) => setBrandDraft({...brandDraft,avatarPrompt:event.target.value})} /></label>
            <fieldset className="history-avatar-options"><legend>Выберите реальный файл аватара</legend>{brandDraft.avatarOptions.map((option) => <label className={brandDraft.selectedAvatarKey === option.key ? "is-selected" : ""} key={option.key}><input type="radio" name="avatar" value={option.key} checked={brandDraft.selectedAvatarKey === option.key} onChange={() => setBrandDraft({...brandDraft,selectedAvatarKey:option.key,avatarUrl:option.url})} /><Image src={option.url} alt={option.label} width={160} height={160} unoptimized /><span>{option.label}</span></label>)}</fieldset>
          </> : null}
          <button className="button button--primary" disabled={busyAction === "save_brand"}>{busyAction === "save_brand" ? "Сохраняем…" : "Сохранить оформление"}</button>
        </form>
        {hasAvatarWorkflow ? <aside className="card history-avatar-card">
          <div className="card-kicker">Файл аватара</div>
          {chosenAvatar?.url ? <><Image src={chosenAvatar.url} width={1024} height={1024} sizes="(max-width: 680px) 80vw, 340px" unoptimized alt={`Аватар канала ${brandDraft.name || "История"}`} /><a className="button button--secondary button--full" href={chosenAvatar.url} download>Скачать изображение</a></> : <EmptyState>API пока не вернул файл аватара. CSS-заглушка не подставляется.</EmptyState>}
        </aside> : <aside className="card history-avatar-card"><div className="card-kicker">Без изображений</div><EmptyState>Аватар и другие изображения намеренно не создавались.</EmptyState></aside>}
      </div>
    </>;
  };

  const renderMemory = () => (
    <>
      <PageHeader eyebrow="Project Brain" title="Память и расходы" description="Замечание сначала интерпретируется. Постоянное правило появляется только после отдельного подтверждения. Расходы отображаются исключительно из сохранённого журнала API." />
      <div className="history-memory-layout">
        <section className="card history-rules">
          <div className="card-header"><div><div className="card-kicker">Подтверждённые правила</div><h2>{data.memory.rules.length}</h2></div></div>
          {data.memory.rules.length ? <div>{data.memory.rules.map((rule) => <article key={rule.id}><button type="button" role="switch" aria-checked={rule.enabled} aria-label={`${rule.enabled ? "Отключить" : "Включить"} правило «${rule.text}»`} className={`history-switch ${rule.enabled?"is-on":""}`} disabled={Boolean(busyAction)} onClick={() => void mutateAndReload("toggle_rule",{action:"toggle_rule",ruleId:rule.id,enabled:!rule.enabled},"Правило обновлено.")}><span /></button><div><strong>{rule.text}</strong>{rule.detail?<p>{rule.detail}</p>:null}<small>{rule.scope || "Проект"}{rule.createdAt?` · ${formatDate(rule.createdAt)}`:""}</small></div></article>)}</div> : <EmptyState>Подтверждённых правил ещё нет.</EmptyState>}
        </section>
        <form className="card history-feedback" onSubmit={interpretFeedback}>
          <div className="card-kicker">Шаг 1 из 2</div><h2>Сделать замечание</h2>
          <label>Текст замечания<textarea rows={5} value={feedbackText} onChange={(event)=>{setFeedbackText(event.target.value);setInterpretation(null);}} placeholder="Например: не использовать неподтверждённые бытовые легенды" required /></label>
          <fieldset><legend>Область</legend><label><input type="radio" name="scope" value="current" checked={feedbackScope==="current"} onChange={()=>setFeedbackScope("current")} /> Текущий материал</label><label><input type="radio" name="scope" value="project" checked={feedbackScope==="project"} onChange={()=>setFeedbackScope("project")} /> Весь канал</label></fieldset>
          {!interpretation ? <button className="button button--primary" disabled={busyAction==="interpret_feedback"}>{busyAction==="interpret_feedback"?"Интерпретируем…":"Показать, что изменится"}</button> : <div className="history-interpretation"><div className="card-kicker">Шаг 2 из 2</div><strong>{interpretation.summary}</strong>{interpretation.proposedRules.length?<ul>{interpretation.proposedRules.map((rule)=><li key={rule}>{rule}</li>)}</ul>:null}<div><button type="button" className="button button--primary" onClick={()=>void confirmFeedback()} disabled={busyAction==="confirm_feedback"}>{busyAction==="confirm_feedback"?"Сохраняем…":"Подтвердить и сохранить"}</button><button type="button" className="button button--secondary" onClick={()=>setInterpretation(null)}>Изменить текст</button></div></div>}
        </form>
      </div>
      <section className="card history-costs">
        <div className="card-header"><div><div className="card-kicker">Persisted cost events</div><h2>{data.costs.events.length ? formatMoney(data.costs.total,data.costs.currency) : "Нет расходов"}</h2></div></div>
        {data.costs.events.length ? <div className="history-table-scroll"><table><caption className="sr-only">Журнал расходов проекта</caption><thead><tr><th>Операция</th><th>Модель</th><th>Токены</th><th>Стоимость</th><th>Время</th></tr></thead><tbody>{data.costs.events.map((event)=><tr key={event.id}><td>{event.operation}</td><td>{event.model||"—"}</td><td>{formatNumber(event.tokens)}</td><td>{formatMoney(event.cost,data.costs.currency)}</td><td>{formatDate(event.createdAt)}</td></tr>)}</tbody></table></div> : <EmptyState>API ещё не сохранил ни одного расхода. Расчётные демо-списания не показываются.</EmptyState>}
      </section>
    </>
  );

  const currentTitle = navItems.find((item) => item.id === active)?.label ?? "Обзор";
  const currentProjectOption =
    projectOptions.find((project) => project.id === projectId) ?? projectOptions[0];

  return (
    <div className="app-shell history-app">
      <a className="history-skip-link" href="#main-content">К основному содержимому</a>
      <aside className={`sidebar ${mobileNav ? "is-open" : ""}`} aria-label="Навигация проекта">
        <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><b /></span><div><strong>КАНАЛ/AI</strong><small>Редакционная система</small></div><em>LIVE</em></div>
        <label className="project-switcher" aria-label={`Текущий проект: ${data.project.title}`}>
          <span className="project-avatar">{currentProjectOption.mark}</span>
          <span><strong>{data.project.title}</strong><small>{data.niche.name || "Ниша не указана"}</small></span>
          <select
            value={projectId}
            onChange={(event) => switchProject(event.target.value as ProjectId)}
            aria-label="Выбрать проект канала"
            disabled={Boolean(busyAction)}
          >
            {projectOptions.map((project) => (
              <option value={project.id} key={project.id}>{project.label}</option>
            ))}
          </select>
        </label>
        <nav><div className="nav-label">Проект</div>{navItems.map((item)=><button className={active===item.id?"is-active":""} onClick={()=>navigate(item.id)} key={item.id} aria-current={active===item.id?"page":undefined}><span className="nav-mark">{item.mark}</span><span>{item.label}</span></button>)}</nav>
        <div className="sidebar-bottom"><div className="history-sidebar-source"><span>Snapshot</span><strong>{formatDate(data.refresh.lastSuccess||data.niche.updatedAt)}</strong></div></div>
      </aside>
      {mobileNav ? <button className="history-nav-backdrop" onClick={()=>setMobileNav(false)} aria-label="Закрыть меню" /> : null}
      <div className="main-shell">
        <header className="topbar"><div className="breadcrumb"><button className="mobile-menu" onClick={()=>setMobileNav(true)} aria-label="Открыть меню" aria-expanded={mobileNav}>☰</button><span>{data.project.title}</span><i>/</i><strong>{currentTitle}</strong></div><div className="topbar-actions"><span className={`history-sync-state ${data.refresh.lastError?"has-error":""}`}>{reloading?"Обновляем…":data.refresh.lastError?"Последняя попытка с ошибкой":"Последняя успешная версия"}</span></div></header>
        <main className="page" id="main-content" tabIndex={-1}>
          {loadError && data ? <div className="history-global-error" role="alert"><span>{loadError}</span><button className="text-button" onClick={()=>void loadProject(projectId,true)}>Повторить GET</button></div> : null}
          {actionError ? <div className="history-global-error" role="alert"><span>{actionError}</span><button className="text-button" onClick={()=>setActionError("")}>Закрыть</button></div> : null}
          {notice ? <div className="history-global-notice" role="status"><span>{notice}</span><button className="text-button" onClick={()=>setNotice("")}>Закрыть</button></div> : null}
          {active==="overview"?renderOverview():null}
          {active==="research"?renderResearch():null}
          {active==="competitors"?renderCompetitors():null}
          {active==="corpus"?renderCorpus():null}
          {active==="dictionary"?renderDictionary():null}
          {active==="plan"?renderPlan():null}
          {active==="brand"?renderBrand():null}
          {active==="memory"?renderMemory():null}
        </main>
      </div>
    </div>
  );
}
