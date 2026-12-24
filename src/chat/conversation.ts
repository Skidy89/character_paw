import { parseRecords, parseTurn } from "../character/message-parser";
import type { Turn } from "../character/messages";
import { stringifyJSON } from "../requester";
import {
  isArray,
  isRecord,
  isString,
  readField,
  readOptionalField,
} from "../utils/utils";
import type { ClientContext } from "./context";

const TURNS_PER_PAGE = 50;

export interface ConversationData {
  chatId: string;
  characterId: string;
  creatorId?: string;
  createTime?: string;
  state: string;
  type: string;
  visibility: string;
  preferredModelType?: string;
}

export interface SendMessageOptions {
  manualTurn?: boolean;
  imageUrl?: string;
}

export function parseConversation(
  chat: Record<string, unknown>,
  characterId: string,
): ConversationData {
  return {
    chatId: readField(chat, "chat_id", isString),
    characterId:
      readOptionalField(chat, "character_id", isString) ?? characterId,
    creatorId: readOptionalField(chat, "creator_id", isString),
    createTime: readOptionalField(chat, "create_time", isString),
    state: readOptionalField(chat, "state", isString) ?? "STATE_ACTIVE",
    type: readOptionalField(chat, "type", isString) ?? "TYPE_ONE_ON_ONE",
    visibility:
      readOptionalField(chat, "visibility", isString) ?? "VISIBILITY_PRIVATE",
    preferredModelType: readOptionalField(
      chat,
      "preferred_model_type",
      isString,
    ),
  };
}

export abstract class Conversation {
  maxMessagesStored = 200;
  private cachedMessages: Turn[] = [];
  private refreshing = false;

  constructor(
    protected readonly context: ClientContext,
    readonly data: ConversationData,
  ) {}
  abstract sendMessage(
    content: string,
    options?: SendMessageOptions,
  ): Promise<string>;
  abstract regenerateMessage(turnId: string): Promise<Turn>;
  abstract rename(newName: string): Promise<void>;

  get chatId(): string {
    return this.data.chatId;
  }

  get characterId(): string {
    return this.data.characterId;
  }

  get messages(): readonly Turn[] {
    return this.cachedMessages;
  }

  getLastMessage(): Turn | undefined {
    return this.cachedMessages[0];
  }

  async refreshMessages(): Promise<void> {
    if (this.refreshing) {
      return;
    }
    const limit = this.maxMessagesStored;
    if (limit <= 0 || limit % TURNS_PER_PAGE !== 0) {
      throw new Error("maxMessagesStored must be a positive multiple of 50");
    }
    this.refreshing = true;
    try {
      const [turns, pinned] = await Promise.all([
        this.fetchTurns(false, limit),
        this.getPinnedMessages(),
      ]);
      const pinnedIds = new Set(pinned.map((turn) => turn.turn_key.turn_id));
      for (const turn of turns) {
        turn.is_pinned = pinnedIds.has(turn.turn_key.turn_id);
      }
      this.cachedMessages = turns;
    } finally {
      this.refreshing = false;
    }
  }

  async getPinnedMessages(): Promise<Turn[]> {
    return this.fetchTurns(true, this.maxMessagesStored);
  }

  async setPreferredModelType(modelId: string): Promise<void> {
    await this.patchChat(
      "preferred-model-type",
      stringifyJSON({ preferred_model_type: modelId }),
    );
    this.data.preferredModelType = modelId;
  }

  async reset(): Promise<void> {
    const turns = await this.fetchTurns(false, Number.POSITIVE_INFINITY);
    await this.deleteMessages(turns.map((turn) => turn.turn_key.turn_id));
  }

  async deleteLastMessages(count: number): Promise<void> {
    if (
      !Number.isInteger(count) ||
      count <= 0 ||
      count > this.cachedMessages.length
    ) {
      throw new Error(
        "Invalid count: it must be positive and within the cached messages",
      );
    }
    await this.deleteMessages(
      this.cachedMessages.slice(0, count).map((turn) => turn.turn_key.turn_id),
    );
  }

  async deleteMessages(
    turnIds: string[],
    refreshMessages: boolean = true,
  ): Promise<void> {
    if (turnIds.length === 0) {
      return;
    }
    await this.context.getWebSocket().request(
      {
        command: "remove_turns",
        origin_id: "Android",
        payload: { chat_id: this.chatId, turn_ids: turnIds },
        request_id: crypto.randomUUID(),
      },
      () => true,
    );
    if (refreshMessages) {
      await this.refreshMessages();
    }
  }

  protected storeMessage(turn: Turn): void {
    const index = this.cachedMessages.findIndex(
      (cached) => cached.turn_key.turn_id === turn.turn_key.turn_id,
    );
    if (index !== -1) {
      this.cachedMessages[index] = turn;
      return;
    }
    this.cachedMessages.unshift(turn);
    if (this.cachedMessages.length > this.maxMessagesStored) {
      this.cachedMessages.pop();
    }
  }

  protected async patchChat(action: string, body?: string): Promise<void> {
    this.context.profile.requireData();
    const response = await this.context.requester.request(
      `https://neo.character.ai/chat/${this.chatId}/${action}`,
      {
        method: "PATCH",
        includeAuthorization: true,
        contentType: "application/json",
        body,
      },
    );
    if (response instanceof Error) {
      throw new Error(`Failed to update the chat: ${response.message}`);
    }
  }

  private async fetchTurns(
    pinnedOnly: boolean,
    limit: number,
  ): Promise<Turn[]> {
    const turns: Turn[] = [];
    let nextToken: string | undefined;
    do {
      const query = new URLSearchParams();
      if (pinnedOnly) {
        query.set("pinned_only", "true");
      }
      if (nextToken !== undefined) {
        query.set("next_token", nextToken);
      }
      // eslint-disable-next-line no-await-in-loop
      const response = await this.context.requester.requestJSON(
        `https://neo.character.ai/turns/${this.chatId}/?${query.toString()}`,
        { method: "GET", includeAuthorization: true },
      );
      const page = readOptionalField(response, "turns", isArray) ?? [];
      if (page.length === 0) {
        break;
      }
      turns.push(...parseRecords(page, "turns", parseTurn));
      const meta = readOptionalField(response, "meta", isRecord);
      nextToken =
        meta === undefined
          ? undefined
          : readOptionalField(meta, "next_token", isString);
    } while (
      nextToken !== undefined &&
      nextToken !== "" &&
      turns.length < limit
    );
    return turns.length > limit ? turns.slice(0, limit) : turns;
  }
}
