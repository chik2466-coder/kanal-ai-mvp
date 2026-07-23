import {
  AiProviderError,
  createDeepSeekProvider,
} from "../lib/ai/deepseek.ts";

const contract = {
  name: "deepseek_connection_smoke_v1",
  description: "A JSON object with ok set to true.",
  example: { ok: true },
  parse(value) {
    if (!value || typeof value !== "object" || value.ok !== true) {
      throw new Error("Smoke response does not match the expected contract.");
    }
    return { ok: true };
  },
};

try {
  const provider = createDeepSeekProvider();
  const result = await provider.generateJson({
    model: "deepseek-v4-flash",
    systemPrompt: "This is a connection smoke test. Return the requested JSON.",
    userPrompt: "Return JSON with ok set to true.",
    contract,
    thinking: "disabled",
    maxOutputTokens: 32,
    timeoutMs: 60_000,
  });

  // Deliberately omit the API key, prompts, and model response content.
  console.log(
    JSON.stringify({
      ok: true,
      httpStatus: 200,
      provider: result.provider,
      model: result.model,
      finishReason: result.finishReason,
      usage: result.usage,
      cost: result.cost,
    }),
  );
} catch (error) {
  if (error instanceof AiProviderError) {
    console.error(
      JSON.stringify({
        ok: false,
        provider: error.provider,
        code: error.code,
        httpStatus: error.status,
        retryable: error.retryable,
        providerErrorCode: error.providerErrorCode,
      }),
    );
  } else {
    console.error(
      JSON.stringify({
        ok: false,
        code: "unexpected_error",
      }),
    );
  }
  process.exitCode = 1;
}
