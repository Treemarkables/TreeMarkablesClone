/**
 * Run: npx tsx --test server/openaiModels.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type OpenAI from "openai";
import {
  OPENAI_MODEL_DEFAULT_ID,
  OPENAI_MODEL_NANO_ID,
  OPENAI_MODEL_SMALL_ID,
  aiFailure,
  completionTokenBudget,
  createChatCompletion,
  modelForTier,
  normalizeReasoningEffort,
  openAiChatRequest,
  replacementForRetiredModel,
} from "./openaiModels.ts";

describe("retired model replacements", () => {
  it("maps the 11 Dec 2026 shutdowns onto the recommended models", () => {
    const env = {} as NodeJS.ProcessEnv;
    assert.equal(replacementForRetiredModel("gpt-5", env)?.model, OPENAI_MODEL_DEFAULT_ID);
    assert.equal(replacementForRetiredModel("gpt-5-2025-08-07", env)?.model, OPENAI_MODEL_DEFAULT_ID);
    assert.equal(replacementForRetiredModel("o3", env)?.model, OPENAI_MODEL_DEFAULT_ID);
    assert.equal(replacementForRetiredModel("o3-2025-04-16", env)?.responsesApiPro, false);
    assert.equal(replacementForRetiredModel("gpt-5-mini", env)?.model, OPENAI_MODEL_SMALL_ID);
    assert.equal(replacementForRetiredModel("gpt-5-mini-2025-08-07", env)?.model, OPENAI_MODEL_SMALL_ID);
    assert.equal(replacementForRetiredModel("gpt-5-nano", env)?.model, OPENAI_MODEL_NANO_ID);
    assert.equal(replacementForRetiredModel("gpt-5-nano-2025-08-07", env)?.model, OPENAI_MODEL_NANO_ID);

    const pro = replacementForRetiredModel("gpt-5-pro", env);
    assert.equal(pro?.model, OPENAI_MODEL_DEFAULT_ID);
    assert.equal(pro?.responsesApiPro, true);
    assert.equal(replacementForRetiredModel("o3-pro-2025-06-10", env)?.responsesApiPro, true);
    assert.equal(replacementForRetiredModel("gpt-4o", env), null);
  });

  it("honours OPENAI_MODEL_DEFAULT and OPENAI_MODEL_SMALL", () => {
    const env = {
      OPENAI_MODEL_DEFAULT: " gpt-6-luna ",
      OPENAI_MODEL_SMALL: "gpt-6.1-terra",
    } as NodeJS.ProcessEnv;
    assert.equal(modelForTier("default", env), "gpt-6-luna");
    assert.equal(modelForTier("small", env), "gpt-6.1-terra");
    assert.equal(replacementForRetiredModel("gpt-5", env)?.model, "gpt-6-luna");
    assert.equal(replacementForRetiredModel("gpt-5-mini", env)?.model, "gpt-6.1-terra");
  });
});

describe("GPT-6 chat parameters", () => {
  it("maps none and minimal reasoning to low and leaves out sampling params", () => {
    assert.equal(normalizeReasoningEffort("none"), "low");
    assert.equal(normalizeReasoningEffort("minimal"), "low");
    assert.equal(normalizeReasoningEffort(null), "low");
    assert.equal(normalizeReasoningEffort("high"), "high");

    const body = openAiChatRequest({
      messages: [{ role: "user", content: "Hi Jules Hal" }],
      maxCompletionTokens: 200,
      json: true,
      reasoningEffort: "none",
    });
    assert.equal(body.model, OPENAI_MODEL_DEFAULT_ID);
    assert.equal(body.reasoning_effort, "low");
    assert.equal(body.max_completion_tokens, completionTokenBudget(200));
    assert.ok((body.max_completion_tokens ?? 0) >= 4096);
    assert.equal(body.response_format?.type, "json_object");
    assert.equal("temperature" in body, false);
    assert.equal("top_p" in body, false);
    assert.equal("top_logprobs" in body, false);
    assert.equal("tools" in body, false);
  });

  it("sends the default model through a mocked provider", async () => {
    const seen: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming[] = [];
    const client = {
      chat: {
        completions: {
          create: async (body: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming) => {
            seen.push(body);
            return { choices: [{ message: { content: "Draft for Jules Hal" } }] };
          },
        },
      },
    } as unknown as OpenAI;

    const response = await createChatCompletion(client, {
      tier: "small",
      messages: [{ role: "user", content: "Follow up with Jules Hal" }],
      reasoningEffort: "minimal",
    });
    assert.equal(seen[0]?.model, OPENAI_MODEL_SMALL_ID);
    assert.equal(seen[0]?.reasoning_effort, "low");
    assert.equal("temperature" in (seen[0] ?? {}), false);
    assert.equal(response.choices[0]?.message?.content, "Draft for Jules Hal");
  });
});

describe("AI failure text", () => {
  it("names a retired model instead of a generic failure", () => {
    const failure = aiFailure(
      Object.assign(new Error("The model `gpt-5` does not exist"), { status: 404 }),
      "Could not tidy up the description",
    );
    assert.equal(failure.status, 503);
    assert.match(failure.message, /gpt-5/);
    assert.equal(failure.message.includes("Could not tidy up the description"), false);
  });

  it("names a timeout and keeps an ordinary provider message", () => {
    const timeout = aiFailure(Object.assign(new Error("Request timed out."), { status: 408 }), "Could not draft the reply");
    assert.equal(timeout.status, 504);
    assert.match(timeout.message, /too long/);

    const other = aiFailure(new Error("Connection reset"), "Could not draft the reply");
    assert.match(other.message, /Could not draft the reply/);
    assert.match(other.message, /Connection reset/);
  });
});
