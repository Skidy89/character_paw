import { parseMessage } from "../character/message-parser";
import type {
  CreateAndGenerateTurnPayload,
  PreviousAnnotations,
  Turn,
  TurnCandidate,
} from "../character/messages";
import { stringifyJSON } from "../requester";
import { isString, readField } from "../utils/utils";
import { Conversation, type SendMessageOptions } from "./conversation";

function emptyAnnotations(): PreviousAnnotations {
  return {
    boring: 0,
    not_boring: 0,
    inaccurate: 0,
    not_inaccurate: 0,
    repetitive: 0,
    not_repetitive: 0,
    out_of_character: 0,
    not_out_of_character: 0,
    bad_memory: 0,
    not_bad_memory: 0,
    long: 0,
    not_long: 0,
    short: 0,
    not_short: 0,
    ends_chat_early: 0,
    not_ends_chat_early: 0,
    funny: 0,
    not_funny: 0,
    interesting: 0,
    not_interesting: 0,
    helpful: 0,
    not_helpful: 0,
  };
}

function primaryCandidate(turn: Turn): TurnCandidate | undefined {
  return (
    turn.candidates.find(
      ({ candidate_id }) => candidate_id === turn.primary_candidate_id,
    ) ?? turn.candidates[0]
  );
}

function readFinalReply(turn: Turn): Turn | undefined {
  return turn.author.is_human !== true &&
    primaryCandidate(turn)?.is_final === true
    ? turn
    : undefined;
}

export class DMConversation extends Conversation {
  async resurrect(): Promise<void> {
    const response = await this.context.requester.request(
      `https://neo.character.ai/chats/recent/${this.chatId}`,
      { method: "GET", includeAuthorization: true },
    );
    if (response instanceof Error) {
      throw new Error(`Failed to resurrect the chat: ${response.message}`);
    }
  }

  async archive(): Promise<void> {
    await this.patchChat("archive");
  }

  async unarchive(refreshMessages: boolean = true): Promise<void> {
    await this.patchChat("unarchive");
    if (refreshMessages) {
      await this.resurrect();
      await this.refreshMessages();
    }
  }

  async rename(newName: string): Promise<void> {
    await this.patchChat("update_name", stringifyJSON({ name: newName }));
  }

  async uploadImage(input: string | Blob): Promise<string> {
    this.context.profile.requireData();
    let image: Blob;
    if (typeof input === "string") {
      const source = await fetch(input);
      if (!source.ok) {
        throw new Error(`Failed to fetch image: ${String(source.status)}`);
      }
      image = await source.blob();
    } else {
      image = input;
    }
    const response = await this.context.requester.requestJSON(
      "https://neo.character.ai/image/upload_private_image",
      { method: "POST", includeAuthorization: true, formData: { image } },
    );
    if (response["status"] !== "OK") {
      throw new Error("Image upload failed");
    }
    return readField(response, "value", isString);
  }

  async sendMessage(
    content: string,
    { manualTurn = false, imageUrl }: SendMessageOptions = {},
  ): Promise<string> {
    const profile = this.context.profile.requireData();
    const turnId = crypto.randomUUID();
    const payload: CreateAndGenerateTurnPayload = {
      character_id: this.characterId,
      chat_type: "TYPE_ONE_ON_ONE",
      generate_comparison: false,
      num_candidates: 1,
      previous_annotations: emptyAnnotations(),
      selected_language: "",
      tts_enabled: false,
      turn: {
        turn_key: { turn_id: turnId, chat_id: this.chatId },
        author: {
          author_id: String(profile.id),
          is_human: true,
          name: profile.username,
        },
        candidates: [{ candidate_id: turnId, raw_content: content }],
        primary_candidate_id: turnId,
      },
      user_name: profile.username,
      attachments:
        imageUrl === undefined
          ? undefined
          : [{ type: "TYPE_IMAGE", url: imageUrl }],
    };
    const reply = await this.context.getWebSocket().request(
      {
        command: manualTurn ? "create_turn" : "create_and_generate_turn",
        origin_id: "Android",
        payload,
        request_id: crypto.randomUUID(),
      },
      (raw) => {
        const turn = parseMessage(raw)?.turn;
        if (turn === undefined) {
          return undefined;
        }
        if (turn.author.is_human === true) {
          this.storeMessage(turn);
          return manualTurn ? turn : undefined;
        }
        return readFinalReply(turn);
      },
    );
    this.storeMessage(reply);
    return primaryCandidate(reply)?.raw_content ?? "";
  }

  async regenerateMessage(turnId: string): Promise<Turn> {
    const profile = this.context.profile.requireData();
    const reply = await this.context.getWebSocket().request(
      {
        command: "generate_turn_candidate",
        origin_id: "Android",
        payload: {
          character_id: this.characterId,
          previous_annotations: emptyAnnotations(),
          selected_language: "",
          tts_enabled: false,
          turn_key: { turn_id: turnId, chat_id: this.chatId },
          user_name: profile.username,
        },
        request_id: crypto.randomUUID(),
      },
      (raw) => {
        const turn = parseMessage(raw)?.turn;
        return turn === undefined ? undefined : readFinalReply(turn);
      },
    );
    this.storeMessage(reply);
    return reply;
  }
}
