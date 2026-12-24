import type { ClientContext } from "../chat/context";
import { parseConversation } from "../chat/conversation";
import { DMConversation } from "../chat/dm-conversation";
import { stringifyJSON } from "../requester";
import {
  isArray,
  isBoolean,
  isInteger,
  isNumber,
  isRecord,
  isString,
  readField,
  readOptionalField,
} from "../utils/utils";
import type { ProfileData } from "./profile";

export type CharacterVote = "like" | "dislike" | "none";

export interface CharacterData {
  characterId: string;
  displayName?: string;
  tagline: string;
  description: string;
  identifier: string;
  visibility: string;
  copyable: boolean;
  greeting: string;
  avatarFileName?: string;
  songs: unknown[];
  imageGenerationEnabled: boolean;
  dynamicGreetingEnabled?: boolean;
  baseImagePrompt: string;
  imagePromptRegex: string;
  stripImagePromptFromMessage: boolean;
  starterPrompts: unknown;
  commentsEnabled: boolean;
  shortHash: string;
  usage: string;
  definition: string;
  defaultVoiceId?: string;
  authorUsername?: string;
  interactionCount?: number | bigint | string;
  interactionCountLastDay: number;
  likeCount: number;
  hasDefinition: boolean;
  safety: string;
  userId?: number | bigint | string;
  isLicensedProfessional: boolean;
  upvotes: number;
  translations: unknown;
}

export interface VoiceOverride {
  characterId?: string;
  replayVoiceId?: string;
  voiceId?: string;
}

function isIntegerOrString(value: unknown): value is number | bigint | string {
  return isInteger(value) || isString(value);
}

function parseCharacter(raw: Record<string, unknown>): CharacterData {
  const text = (key: string): string | undefined =>
    readOptionalField(raw, key, isString);
  const flag = (key: string): boolean | undefined =>
    readOptionalField(raw, key, isBoolean);
  const count = (key: string): number | undefined =>
    readOptionalField(raw, key, isNumber);

  return {
    characterId:
      text("external_id") ?? readField(raw, "character_id", isString),
    displayName:
      text("participant__name") ??
      text("name") ??
      text("participant__user__username") ??
      text("character_name"),
    tagline: text("title") ?? "",
    description: text("description") ?? "",
    identifier: text("identifier") ?? "",
    visibility: text("visibility") ?? text("character_visibility") ?? "PUBLIC",
    copyable: flag("copyable") ?? false,
    greeting: text("greeting") ?? "",
    avatarFileName: text("avatar_file_name"),
    songs: readOptionalField(raw, "songs", isArray) ?? [],
    imageGenerationEnabled: flag("img_gen_enabled") ?? false,
    dynamicGreetingEnabled:
      flag("dynamic_greeting_enabled") ?? flag("allow_dynamic_greeting"),
    baseImagePrompt: text("base_img_prompt") ?? "",
    imagePromptRegex: text("img_prompt_regex") ?? "",
    stripImagePromptFromMessage: flag("strip_img_prompt_from_msg") ?? false,
    starterPrompts: raw["starter_prompts"],
    commentsEnabled: flag("comments_enabled") ?? true,
    shortHash: text("short_hash") ?? "",
    usage: text("usage") ?? "default",
    definition: text("definition") ?? "",
    defaultVoiceId: text("default_voice_id"),
    authorUsername: text("user__username"),
    interactionCount:
      readOptionalField(
        raw,
        "participant__num_interactions",
        isIntegerOrString,
      ) ?? readOptionalField(raw, "num_interactions", isIntegerOrString),
    interactionCountLastDay: count("num_interactions_last_day") ?? 0,
    likeCount: count("num_likes") ?? 0,
    hasDefinition: flag("has_definition") ?? false,
    safety: text("safety") ?? "SAFE",
    userId:
      readOptionalField(raw, "user__id", isIntegerOrString) ??
      readOptionalField(raw, "creator_id", isIntegerOrString),
    isLicensedProfessional: flag("is_licensed_professional") ?? false,
    upvotes: count("upvotes") ?? 0,
    translations: raw["translations"] ?? raw["character_translations"],
  };
}

export class Character {
  readonly data: CharacterData;

  constructor(
    private readonly context: ClientContext,
    information: Record<string, unknown>,
  ) {
    this.data = parseCharacter(information);
  }

  get characterId(): string {
    return this.data.characterId;
  }

  getAuthorProfile(): ProfileData | undefined {
    const profile = this.context.profile.data;
    return profile?.username === this.data.authorUsername ? profile : undefined;
  }

  async getDMs(
    turnPreviewCount: number = 2,
  ): Promise<Record<string, unknown>[]> {
    const response = await this.requestJSON(
      `https://neo.character.ai/chats/?character_ids=${this.characterId}&num_preview_turns=${String(turnPreviewCount)}`,
      { method: "GET" },
    );
    return readField(response, "chats", isArray).map((chat) => {
      if (!isRecord(chat)) {
        throw new Error('Invalid response: "chats" contains a non-object');
      }
      return chat;
    });
  }

  async createDM(withGreeting: boolean = true): Promise<DMConversation> {
    const profile = this.context.profile.requireData();
    const chat = await this.context.getWebSocket().request(
      {
        command: "create_chat",
        origin_id: "Android",
        payload: {
          chat: {
            chat_id: crypto.randomUUID(),
            creator_id: String(profile.id),
            visibility: "VISIBILITY_PRIVATE",
            character_id: this.characterId,
            type: "TYPE_ONE_ON_ONE",
          },
          with_greeting: withGreeting,
          with_pre_generated_history: false,
        },
        request_id: crypto.randomUUID(),
      },
      (message) => readOptionalField(message, "chat", isRecord),
    );
    return this.openDM(chat);
  }

  async DM(chatId: string): Promise<DMConversation>;
  async DM(chatId?: string): Promise<DMConversation | undefined>;
  async DM(chatId?: string): Promise<DMConversation | undefined> {
    this.context.profile.requireData();
    if (chatId !== undefined) {
      return this.openDM(await this.context.fetchChat(chatId));
    }
    const response = await this.requestJSON(
      `https://neo.character.ai/chats/recent/${this.characterId}`,
      { method: "GET" },
    );
    const latest = readOptionalField(response, "chats", isArray)?.[0];
    return isRecord(latest) ? this.openDM(latest) : undefined;
  }

  async getVote(): Promise<CharacterVote> {
    this.context.profile.requireData();
    const response = await this.requestJSON(
      `https://plus.character.ai/chat/character/${this.characterId}/voted/`,
      { method: "GET" },
    );
    const vote = readOptionalField(response, "vote", isBoolean);
    if (vote === undefined) {
      return "none";
    }
    return vote ? "like" : "dislike";
  }

  async setVoiceOverride(voiceId: string): Promise<void> {
    const response = await this.requestJSON(
      `https://plus.character.ai/chat/character/${this.characterId}/voice_override/update/`,
      { method: "POST", body: stringifyJSON({ voice_id: voiceId }) },
    );
    if (response["success"] !== true) {
      throw new Error("Could not set voice override");
    }
  }

  async getVoiceOverride(): Promise<VoiceOverride> {
    const response = await this.requestJSON(
      `https://plus.character.ai/chat/character/${this.characterId}/voice_override/`,
      { method: "GET" },
    );
    if (response["success"] !== true) {
      throw new Error("Could not get voice override");
    }
    return {
      characterId: readOptionalField(
        response,
        "character_external_id",
        isString,
      ),
      replayVoiceId: readOptionalField(response, "replay_voice_id", isString),
      voiceId: readOptionalField(response, "voice_id", isString),
    };
  }

  async report(
    reason: string,
    additionalDetails: string = "",
  ): Promise<string> {
    const response = await this.requestJSON(
      "https://neo.character.ai/report/create",
      {
        method: "POST",
        body: stringifyJSON({
          category: reason,
          comments: additionalDetails,
          reported_resource_id: this.characterId,
          type: "CHARACTER",
        }),
      },
    );
    return readField(
      readField(response, "report", isRecord),
      "report_id",
      isString,
    );
  }

  private async openDM(chat: Record<string, unknown>): Promise<DMConversation> {
    const conversation = new DMConversation(
      this.context,
      parseConversation(chat, this.characterId),
    );
    await conversation.resurrect();
    await conversation.refreshMessages();
    return conversation;
  }

  private async requestJSON(
    url: string,
    { method, body }: { method: "GET" | "POST"; body?: string },
  ): Promise<Record<string, unknown>> {
    return this.context.requester.requestJSON(url, {
      method,
      body,
      includeAuthorization: true,
      contentType: "application/json",
    });
  }
}
