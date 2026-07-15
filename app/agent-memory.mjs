/**
 * Versioned local persistence for user-confirmed agent memory.
 *
 * Keeping this module independent from React makes corrupt-data and storage
 * failure behaviour directly testable without a browser DOM.
 */

export const AGENT_MEMORY_SCHEMA_VERSION = 1;
export const AGENT_MEMORY_STORAGE_KEY =
  `kanal-ai:agent-memory:v${AGENT_MEMORY_SCHEMA_VERSION}`;

const MAX_RULES = 500;
const MAX_HISTORY_ITEMS = 1000;
const MAX_TEXT_LENGTH = 20_000;

/** @param {unknown} value */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value */
function isSafeId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

/** @param {unknown} value */
function isSafeText(value) {
  return typeof value === "string" && value.length <= MAX_TEXT_LENGTH;
}

/** @param {unknown} value */
function isAgentRule(value) {
  return (
    isRecord(value) &&
    isSafeId(value.id) &&
    isSafeText(value.title) &&
    isSafeText(value.detail) &&
    isSafeText(value.scope) &&
    typeof value.enabled === "boolean"
  );
}

/** @param {unknown} value */
function isFeedbackHistoryItem(value) {
  return (
    isRecord(value) &&
    isSafeId(value.id) &&
    isSafeText(value.text) &&
    isSafeText(value.scope)
  );
}

/**
 * @param {unknown} value
 * @returns {{feedbackCount: number, agentRules: Array<{id: number, title: string, detail: string, scope: string, enabled: boolean}>, feedbackHistory: Array<{id: number, text: string, scope: string}>}|null}
 */
function validatePayload(value) {
  if (
    !isRecord(value) ||
    value.version !== AGENT_MEMORY_SCHEMA_VERSION ||
    !Number.isSafeInteger(value.feedbackCount) ||
    value.feedbackCount < 0 ||
    !Array.isArray(value.agentRules) ||
    value.agentRules.length > MAX_RULES ||
    !value.agentRules.every(isAgentRule) ||
    !Array.isArray(value.feedbackHistory) ||
    value.feedbackHistory.length > MAX_HISTORY_ITEMS ||
    !value.feedbackHistory.every(isFeedbackHistoryItem)
  ) {
    return null;
  }

  const ruleIds = new Set(value.agentRules.map((item) => item.id));
  const historyIds = new Set(value.feedbackHistory.map((item) => item.id));
  if (
    ruleIds.size !== value.agentRules.length ||
    historyIds.size !== value.feedbackHistory.length
  ) {
    return null;
  }

  return {
    feedbackCount: value.feedbackCount,
    agentRules: value.agentRules,
    feedbackHistory: value.feedbackHistory,
  };
}

/**
 * @param {string} raw
 * @returns {ReturnType<typeof validatePayload>}
 */
export function parseAgentMemory(raw) {
  try {
    return validatePayload(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * @param {{getItem(key: string): string|null}} storage
 * @returns {ReturnType<typeof validatePayload>}
 */
export function readAgentMemory(storage) {
  try {
    const raw = storage.getItem(AGENT_MEMORY_STORAGE_KEY);
    return raw === null ? null : parseAgentMemory(raw);
  } catch {
    // Browsers may deny localStorage in private/restricted contexts.
    return null;
  }
}

/**
 * @param {{setItem(key: string, value: string): void}} storage
 * @param {{feedbackCount: number, agentRules: unknown[], feedbackHistory: unknown[]}} memory
 * @returns {boolean}
 */
export function writeAgentMemory(storage, memory) {
  const payload = {
    version: AGENT_MEMORY_SCHEMA_VERSION,
    feedbackCount: memory.feedbackCount,
    agentRules: memory.agentRules,
    feedbackHistory: memory.feedbackHistory,
  };
  if (validatePayload(payload) === null) {
    return false;
  }
  try {
    storage.setItem(AGENT_MEMORY_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Quota/security errors must never break the editor UI.
    return false;
  }
}
