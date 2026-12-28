import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

import { buildAIHeaders } from "@true-recall/core/ai/clients/openrouter-client";
import {
	type AIClientConfig,
	resolveAIClientConfig,
} from "@true-recall/core/ai/config/ai-client-config";
import type { TrueRecallSettings } from "@true-recall/core/types";

import { isPluginEnabled } from "../../../plugin/plugin-utils";

/** The provider name doubles as the providerOptions key for extra body fields. */
export const CHAT_PROVIDER_NAME = "truerecall";

/** Settings store the full chat-completions URL; the SDK appends the path itself. */
export function toBaseURL(url: string): string {
	return url
		.trim()
		.replace(/\/+$/, "")
		.replace(/\/chat\/completions$/, "");
}

export function supportsWebSearch(
	providerType: AIClientConfig["providerType"],
): boolean {
	return providerType === "openrouter" || providerType === "pro";
}

/** A fact check needs web sources; without them the model would cite memory. */
export function isFactCheckAvailable(settings: TrueRecallSettings): boolean {
	if (!isPluginEnabled(settings, "ai-assistant")) return false;
	try {
		return supportsWebSearch(
			resolveAIClientConfig(settings, "assistant").providerType,
		);
	} catch {
		return false;
	}
}

export interface ChatModel {
	model: LanguageModel;
	config: AIClientConfig;
}

/** Every provider True Recall supports speaks the OpenAI chat-completions API. */
export function createChatModel(
	settings: TrueRecallSettings,
	fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
	/** Card Polish has its own model setting for LM Studio. */
	scope: "assistant" | "card-polish" = "assistant",
): ChatModel {
	const config = resolveAIClientConfig(settings, scope);
	const {
		Authorization: _auth,
		"Content-Type": _type,
		...headers
	} = buildAIHeaders(config.apiKey, {
		providerType: config.providerType,
		capability: "assistant",
	});
	const provider = createOpenAICompatible({
		name: CHAT_PROVIDER_NAME,
		baseURL: toBaseURL(config.baseUrl),
		apiKey: config.apiKey,
		headers,
		fetch,
		includeUsage: true,
	});
	return { model: provider.chatModel(config.model), config };
}
