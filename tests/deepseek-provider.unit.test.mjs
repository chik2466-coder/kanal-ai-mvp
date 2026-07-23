import assert from "node:assert/strict";
import test from "node:test";

import {
  AiProviderError,
  analyzeCompetitors,
  calculateDeepSeekCost,
  createDeepSeekProvider,
  readDeepSeekApiKey,
  toCostEvent,
} from "../lib/ai/deepseek.ts";

const simpleContract = {
  name: "answer_v1",
  description: "A JSON object with a non-empty answer string.",
  example: { answer: "ok" },
  parse(value) {
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.answer !== "string" ||
      !value.answer
    ) {
      throw new Error("answer is required");
    }
    return { answer: value.answer };
  },
};

test("DeepSeek key is required and is never included in configuration errors", () => {
  assert.throws(
    () => readDeepSeekApiKey({}),
    (error) =>
      error instanceof AiProviderError &&
      error.code === "configuration" &&
      !error.message.includes("sk-"),
  );
});

test("DeepSeek provider requests JSON, validates it, and accounts for cache-aware CNY cost", async () => {
  const secret = "unit-test-secret";
  let capturedRequest;
  const provider = createDeepSeekProvider({
    apiKey: secret,
    baseUrl: "https://deepseek.unit.test",
    fetch: async (request, init) => {
      capturedRequest = { request: String(request), init };
      return Response.json({
        id: "request-1",
        model: "deepseek-v4-flash",
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify({ answer: "validated" }) },
          },
        ],
        usage: {
          prompt_tokens: 1_000,
          completion_tokens: 50,
          total_tokens: 1_050,
          prompt_cache_hit_tokens: 100,
          prompt_cache_miss_tokens: 900,
          completion_tokens_details: { reasoning_tokens: 12 },
        },
      });
    },
  });

  const result = await provider.generateJson({
    model: "deepseek-v4-flash",
    systemPrompt: "Return a structured answer.",
    userPrompt: "Test input",
    contract: simpleContract,
    thinking: "disabled",
  });

  assert.equal(result.data.answer, "validated");
  assert.deepEqual(result.usage, {
    inputTokens: 1_000,
    outputTokens: 50,
    totalTokens: 1_050,
    cachedInputTokens: 100,
    uncachedInputTokens: 900,
    reasoningTokens: 12,
  });
  assert.equal(result.cost.currency, "CNY");
  assert.equal(result.cost.costMicrounits, 1_002);
  assert.equal(capturedRequest.request, "https://deepseek.unit.test/chat/completions");
  assert.equal(capturedRequest.init.headers.authorization, `Bearer ${secret}`);

  const requestBody = JSON.parse(capturedRequest.init.body);
  assert.equal(requestBody.model, "deepseek-v4-flash");
  assert.deepEqual(requestBody.response_format, { type: "json_object" });
  assert.deepEqual(requestBody.thinking, { type: "disabled" });
  assert.match(requestBody.messages[0].content, /JSON/i);
});

test("DeepSeek HTTP failures are typed, retry-aware, and redact provider messages", async () => {
  const provider = createDeepSeekProvider({
    apiKey: "unit-test-secret",
    fetch: async () =>
      Response.json(
        {
          error: {
            type: "insufficient_balance",
            message: "sensitive upstream message must not escape",
          },
        },
        { status: 402 },
      ),
  });

  await assert.rejects(
    provider.generateJson({
      model: "deepseek-v4-pro",
      systemPrompt: "Return JSON.",
      userPrompt: "Test",
      contract: simpleContract,
    }),
    (error) =>
      error instanceof AiProviderError &&
      error.code === "insufficient_credit" &&
      error.status === 402 &&
      error.retryable === false &&
      !error.message.includes("sensitive upstream"),
  );
});

test("DeepSeek provider maps caller cancellation without waiting for the network", async () => {
  const controller = new AbortController();
  const provider = createDeepSeekProvider({
    apiKey: "unit-test-secret",
    fetch: async (_request, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener(
          "abort",
          () => reject(new DOMException("aborted", "AbortError")),
          { once: true },
        );
      }),
  });

  const request = provider.generateJson({
    model: "deepseek-v4-pro",
    systemPrompt: "Return JSON.",
    userPrompt: "Test",
    contract: simpleContract,
    signal: controller.signal,
  });
  controller.abort();

  await assert.rejects(
    request,
    (error) =>
      error instanceof AiProviderError &&
      error.code === "aborted" &&
      error.retryable === false,
  );
});

test("competitor analysis rejects model references outside the supplied snapshot", async () => {
  const fakeProvider = {
    id: "fake",
    supportedModels: ["deepseek-v4-pro"],
    async generateJson() {
      return {
        provider: "fake",
        model: "deepseek-v4-pro",
        requestId: "fake-request",
        finishReason: "stop",
        usage: {
          inputTokens: 10,
          outputTokens: 10,
          totalTokens: 20,
          cachedInputTokens: 0,
          uncachedInputTokens: 10,
          reasoningTokens: 0,
        },
        cost: calculateDeepSeekCost("deepseek-v4-pro", {
          inputTokens: 10,
          outputTokens: 10,
          totalTokens: 20,
          cachedInputTokens: 0,
          uncachedInputTokens: 10,
          reasoningTokens: 0,
        }),
        data: {
          executiveSummary: "Summary",
          clusters: [
            {
              key: "cluster",
              label: "Cluster",
              rationale: "Reason",
              keywords: ["keyword"],
              channelIds: ["outside-snapshot"],
              opportunityScore: 70,
              saturationScore: 40,
            },
          ],
          channelInsights: [],
          opportunities: [],
          risks: [],
          recommendedClusterKeys: ["cluster"],
        },
      };
    },
  };

  await assert.rejects(
    analyzeCompetitors(fakeProvider, {
      niche: "History",
      snapshotId: "snapshot-1",
      minimumViews: 1_000,
      weighting: "equal_channel",
      channels: [
        {
          id: "channel-1",
          name: "Channel",
          url: "https://dzen.ru/channel",
          articles: [{ title: "Article", views: 2_000 }],
        },
      ],
    }),
    (error) =>
      error instanceof AiProviderError &&
      error.code === "schema_validation",
  );
});

test("cost event contains usage metadata but never model content", () => {
  const event = toCostEvent(
    {
      projectId: "history",
      eventId: "event-1",
      createdAt: "2026-07-23T00:00:00.000Z",
    },
    {
      data: { answer: "must not be persisted" },
      provider: "deepseek",
      model: "deepseek-v4-pro",
      requestId: "request-1",
      finishReason: "stop",
      usage: {
        inputTokens: 100,
        outputTokens: 20,
        totalTokens: 120,
        cachedInputTokens: 10,
        uncachedInputTokens: 90,
        reasoningTokens: 5,
      },
      cost: calculateDeepSeekCost("deepseek-v4-pro", {
        inputTokens: 100,
        outputTokens: 20,
        totalTokens: 120,
        cachedInputTokens: 10,
        uncachedInputTokens: 90,
        reasoningTokens: 5,
      }),
    },
  );

  assert.equal(event.currency, "CNY");
  assert.equal(event.inputTokens, 100);
  assert.doesNotMatch(event.metadataJson, /must not be persisted/);
  assert.deepEqual(JSON.parse(event.metadataJson), {
    requestId: "request-1",
    finishReason: "stop",
    totalTokens: 120,
    cachedInputTokens: 10,
    uncachedInputTokens: 90,
    reasoningTokens: 5,
    rateCard: "deepseek-2026-07-23-cny",
    unroundedCostMicrounits: 390.25,
  });
});
