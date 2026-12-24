import {
  Character,
  parseSearchCharacters,
  Profile,
  type SearchCharactersResult,
  webSocket,
} from "./character";
import type { ClientContext } from "./chat";
import { parseResponse, Requester, stringifyJSON } from "./requester";
import { isRecord, isString, readField } from "./utils/utils";

export type {
  SearchCharacter,
  SearchCharactersResult,
  SearchTag,
} from "./character";

type CAICharacterFetchResponse = {
  chat: {
    chat_id: string;
    create_time: string;
    creator_id: string;
    model_preference_version: string;
    preferred_model_type: string;
    state: string;
    type: string;
    visibility: string;
  };
  metadata: {
    chat_id: string;
  };
};

function parseCharacterFetch(response: unknown): CAICharacterFetchResponse {
  if (!isRecord(response)) {
    throw new Error("Invalid response: the chat is not an object");
  }
  const chat = readField(response, "chat", isRecord);
  const metadata = readField(response, "metadata", isRecord);
  return {
    chat: {
      chat_id: readField(chat, "chat_id", isString),
      create_time: readField(chat, "create_time", isString),
      creator_id: readField(chat, "creator_id", isString),
      model_preference_version: readField(
        chat,
        "model_preference_version",
        isString,
      ),
      preferred_model_type: readField(chat, "preferred_model_type", isString),
      state: readField(chat, "state", isString),
      type: readField(chat, "type", isString),
      visibility: readField(chat, "visibility", isString),
    },
    metadata: {
      chat_id: readField(metadata, "chat_id", isString),
    },
  };
}

export class CharacterAI {
  private readonly authToken: string;
  private readonly WebNextToken: string;
  private readonly requester: Requester;
  private ws: webSocket | null = null;
  readonly profile: Profile;
  private readonly context: ClientContext;
  private readonly fetchedCharacters: Map<string, Character> = new Map();
  constructor({
    authToken,
    webNextToken,
  }: {
    authToken: string;
    webNextToken: string;
  }) {
    this.authToken = authToken;
    this.WebNextToken = webNextToken;
    this.requester = new Requester(this.authToken, this.WebNextToken);
    this.profile = new Profile(this.requester);
    this.context = {
      requester: this.requester,
      profile: this.profile,
      getWebSocket: () => {
        if (this.ws === null) {
          throw new Error("You must be authenticated to do this");
        }
        return this.ws;
      },
      fetchChat: async (chatId) =>
        (await this.fetchCharacterByChatId(chatId)).chat,
    };
  }
  async authenticate(): Promise<void> {
    const request = await this.requester.request(
      "https://plus.character.ai/chat/user/settings/",
      {
        method: "GET",
        includeAuthorization: true,
      },
    );
    if (request instanceof Error) {
      throw new Error(`Authentication failed: ${request.message}`);
    }
    this.requester.updateAuthToken(this.authToken);
    this.requester.updateWebNextToken(this.WebNextToken);
    await this.profile.refreshProfile();
    if (!this.profile.getProfile) {
      throw new Error("Failed to retrieve profile after authentication");
    }
    await this.openWebSocket(String(this.profile.getProfile.id));
  }
  private async openWebSocket(userId: string): Promise<void> {
    const ws = new webSocket({
      url: "wss://neo.character.ai/ws/",
      authToken: this.authToken,
      userId,
    });
    if (this.ws !== null) {
      throw new Error("WebSocket is already connected or connecting");
    }
    this.ws = ws;
    return ws.connect();
  }
  async fetchCharacter(
    characterId: string,
    ignoreCache: boolean = false,
  ): Promise<Character> {
    const character = this.fetchedCharacters.get(characterId);
    if (character && !ignoreCache) {
      return character;
    }
    const request = await this.requester.request(
      "https://neo.character.ai/character/v1/get_character_info",
      {
        method: "POST",
        body: stringifyJSON({ external_id: characterId, lang: "en" }),
        includeAuthorization: true,
        contentType: "application/json",
      },
    );
    if (request instanceof Error) {
      throw new Error(`Failed to fetch character: ${request.message}`);
    }
    const response = await parseResponse(request);
    if (!isRecord(response)) {
      throw new Error("Invalid response: the character is not an object");
    }
    const newCharacter = new Character(
      this.context,
      readField(response, "character", isRecord),
    );
    this.fetchedCharacters.set(characterId, newCharacter);
    return newCharacter;
  }
  private async fetchCharacterByChatId(
    chat_id: string,
  ): Promise<CAICharacterFetchResponse> {
    const request = await this.requester.request(
      `https://neo.character.ai/chat/${chat_id}/?load_metadata=true`,
      {
        method: "GET",
        includeAuthorization: true,
      },
    );
    if (request instanceof Error) {
      throw new Error(
        `Failed to fetch character by chat_id: ${request.message}`,
      );
    }
    return parseCharacterFetch(await parseResponse(request));
  }
  async searchCharacters(query: string): Promise<SearchCharactersResult> {
    const params = new URLSearchParams({
      batch: "1",
      input: JSON.stringify({
        "0": {
          json: {
            searchQuery: query,
            tagId: null,
            sortedBy: "relevance",
            filters: null,
            direction: "forward",
          },
          meta: {
            values: {
              tagId: ["undefined"],
              filters: ["undefined"],
            },
            v: 1,
          },
        },
      }),
    });
    const url = `https://character.ai/api/trpc/search.search?${params.toString()}`;
    const response = await this.requester.request(url, {
      method: "GET",
      includeCookies: true,
    });
    if (response instanceof Error) {
      throw new Error(`Failed to search characters: ${response.message}`);
    }
    return parseSearchCharacters(await parseResponse(response));
  }
}
