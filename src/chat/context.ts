import type { Profile } from "../character/profile";
import type { webSocket } from "../character/websocket";
import type { Requester } from "../requester";

export interface ClientContext {
  readonly requester: Requester;
  readonly profile: Profile;
  readonly getWebSocket: () => webSocket;
  readonly fetchChat: (chatId: string) => Promise<Record<string, unknown>>;
}
