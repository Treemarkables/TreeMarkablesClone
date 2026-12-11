import OpenAI from "openai";
import { clientSafeErrorText } from "./httpErrorText";

/**
 * Replacements for the models OpenAI shut down on 11 Dec 2026.
 * https://developers.openai.com/api/docs/deprecations
 *
 *   gpt-5, gpt-5-2025-08-07, o3, o3-2025-04-16  → gpt-6.2-sol
 *   gpt-5-mini, gpt-5-mini-2025-08-07           → gpt-6.1-terra
 *   gpt-5-nano, gpt-5-nano-2025-08-07           → gpt-6-luna
 *   gpt-5-pro, o3-pro (and their snapshots)     → gpt-6.2-sol with
 *     reasoning.mode "pro", and only on the Responses API
 *
 * OPENAI_MODEL_DEFAULT / OPENAI_MODEL_SMALL / OPENAI_MODEL_NANO override the ids.
 */
export const OPENAI_MODEL_DEFAULT_ID = "gpt-6.2-sol";
export const OPENAI_MODEL_SMALL_ID = "gpt-6.1-terra";
export const OPENAI_MODEL_NANO_ID = "gpt-6-luna";

/** Reasoning tokens count against this budget. 1024 was small enough to return empty JSON. */
export const MIN_COMPLETION_TOKENS = 4096;

export type ModelTier = "default" | "small" | "nano";

const RETIRED_TO_TIER: Record<string, ModelTier | "pro"> = {
  "gpt-5": "default",
  "gpt-5-2025-08-07": "default",
  o3: "default",
  "o3-2025-04-16": "default",
  "gpt-5-mini": "small",
  "gpt-5-mini-2025-08-07": "small",
  "gpt-5-nano": "nano",
  "gpt-5-nano-2025-08-07": "nano",
  "gpt-5-pro": "pro",
  "gpt-5-pro-2025-10-06": "pro",
  "o3-pro": "pro",
  "o3-pro-2025-06-10": "pro",
};

function configured(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed || fallback;
}

export function openaiModelDefault(env: NodeJS.ProcessEnv = process.env): string {
  return configured(env.OPENAI_MODEL_DEFAULT, OPENAI_MODEL_DEFAULT_ID);
}

export function openaiModelSmall(env: NodeJS.ProcessEnv = process.env): string {
  return configured(env.OPENAI_MODEL_SMALL, OPENAI_MODEL_SMALL_ID);
}

export function openaiModelNano(env: NodeJS.ProcessEnv = process.env): string {
  return configured(env.OPENAI_MODEL_NANO, OPENAI_MODEL_NANO_ID);
}

export function modelForTier(tier: ModelTier = "default", env: NodeJS.ProcessEnv = process.env): string {
  if (tier === "small") return openaiModelSmall(env);
  if (tier === "nano") return openaiModelNano(env);
  return openaiModelDefault(env);
}

/**
 * gpt-5-pro and o3-pro move to gpt-6.2-sol, but only through the Responses API
 * with reasoning.mode "pro". Nothing in this repo called those ids.
 */
export function replacementForRetiredModel(
  modelId: string,
  env: NodeJS.ProcessEnv = process.env,
): { model: string; tier: ModelTier | "pro"; responsesApiPro: boolean } | null {
  const tier = RETIRED_TO_TIER[modelId];
  if (!tier) return null;
  if (tier === "pro") {
    return { model: openaiModelDefault(env), tier, responsesApiPro: true };
  }
  return { model: modelForTier(tier, env), tier, responsesApiPro: false };
}

/** gpt-6.2-sol rejects reasoning effort "none". "minimal" is the old low setting; use "low". */
export function normalizeReasoningEffort(
  requested?: string | null,
): "low" | "medium" | "high" {
  const value = (requested ?? "low").trim().toLowerCase();
  if (value === "medium" || value === "high") return value;
  return "low";
}

export function completionTokenBudget(requested?: number): number {
  if (!requested || !Number.isFinite(requested)) return MIN_COMPLETION_TOKENS;
  return Math.max(Math.floor(requested), MIN_COMPLETION_TOKENS);
}

type ChatMessages = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming["messages"];

/**
 * Chat Completions body for a GPT-6 model.
 * Omits temperature, top_p, and top_logprobs (GPT-6 rejects them).
 * Does not attach tools: tool calls on Sol and Terra belong on the Responses API,
 * and no retired-model call in this repo used tools.
 */
export function openAiChatRequest(input: {
  tier?: ModelTier;
  model?: string;
  messages: ChatMessages;
  maxCompletionTokens?: number;
  json?: boolean;
  reasoningEffort?: string | null;
}): OpenAI.Chat.ChatCompletionCreateParamsNonStreaming {
  const params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming = {
    model: input.model?.trim() || modelForTier(input.tier ?? "default"),
    messages: input.messages,
    max_completion_tokens: completionTokenBudget(input.maxCompletionTokens),
    reasoning_effort: normalizeReasoningEffort(input.reasoningEffort),
  };
  if (input.json) params.response_format = { type: "json_object" };
  return params;
}

export async function createChatCompletion(
  client: OpenAI,
  input: {
    tier?: ModelTier;
    model?: string;
    messages: ChatMessages;
    maxCompletionTokens?: number;
    json?: boolean;
    reasoningEffort?: string | null;
    timeoutMs?: number;
  },
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  const { timeoutMs, ...request } = input;
  return client.chat.completions.create(openAiChatRequest(request), {
    timeout: timeoutMs ?? 60_000,
  });
}

function readStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

/** A client-safe reason. Includes the provider's own message when we have one. */
export function aiFailure(error: unknown, fallback: string): { status: number; message: string } {
  const status = readStatus(error);
  const detail = clientSafeErrorText(error, fallback).replace(/[A-Za-z0-9+/]{80,}={0,2}/g, "[image]");
  const lower = detail.toLowerCase();

  if (status === 401 || /incorrect api key|invalid api key|missing api key/.test(lower)) {
    return { status: 503, message: "AI is not configured (the API key was rejected)." };
  }
  if (
    /model/.test(lower) &&
    /does not exist|not found|deprecated|shutdown|retired|no access|invalid/.test(lower)
  ) {
    return { status: 503, message: `The AI model was rejected: ${detail}` };
  }
  if (status === 429 || /rate limit|too many requests/.test(lower)) {
    return { status: 429, message: "The AI service is busy. Wait a moment and try again." };
  }
  if (status === 408 || status === 504 || /timeout|timed out|\baborted\b|\babort\b/.test(lower)) {
    return { status: 504, message: `${fallback} The request took too long.` };
  }
  if (!detail || detail === fallback) {
    return { status: status && status >= 400 ? status : 500, message: fallback };
  }
  const http = status && status >= 400 && status < 600 ? status : 502;
  return { status: http, message: `${fallback}: ${detail}` };
}
