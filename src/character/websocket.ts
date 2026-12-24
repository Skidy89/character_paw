import { parseJSON, stringifyJSON } from "../requester";
import { isRecord, isString } from "../utils/utils";
import { parseMessage } from "./message-parser";
import type { WebSocketCommand, WebSocketMessage } from "./messages";

const REQUEST_TIMEOUT_MS = 120_000;

interface PendingRequest {
  handle: (message: Record<string, unknown>) => boolean;
  reject: (error: Error) => void;
  lastError: Error | undefined;
}

export class webSocket {
  private readonly address: string;
  private readonly cookie: string;
  readonly userId: string;
  private ws: WebSocket | null = null;
  private readonly pending: Map<string, PendingRequest> = new Map();
  onMessage: ((message: WebSocketMessage) => void) | null = null;
  onUnhandledMessage: ((message: unknown, error?: Error) => void) | null = null;

  constructor({
    url,
    authToken,
    userId,
  }: {
    url: string;
    authToken: string;
    userId: string;
  }) {
    this.address = url;
    this.cookie = `HTTP_AUTHORIZATION="${authToken}"; `;
    this.userId = userId;
  }

  async connect(): Promise<void> {
    if (this.ws !== null) {
      throw new Error("WebSocket is already connected or connecting");
    }
    const ws = new WebSocket(this.address, {
      headers: { Cookie: this.cookie },
    });
    this.ws = ws;
    ws.addEventListener("message", (event: MessageEvent<unknown>): void => {
      this.handleMessage(ws, event.data);
    });

    const { promise, resolve, reject } = Promise.withResolvers<undefined>();
    ws.addEventListener("open", (): void => {
      resolve(undefined);
    });
    ws.addEventListener("close", (event: CloseEvent): void => {
      if (this.ws === ws) {
        this.ws = null;
        for (const request of this.pending.values()) {
          request.reject(new Error("WebSocket closed before the response"));
        }
      }
      reject(
        new Error(
          `Failed to connect to WebSocket (${String(event.code)}): ${event.reason}`,
        ),
      );
    });
    await promise;
  }

  send(command: WebSocketCommand): void {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      throw new Error("WebSocket is not connected");
    }
    const message = stringifyJSON({
      command: command.command,
      origin_id: command.origin_id,
      payload: command.payload,
      request_id: command.request_id,
    });
    if (message === undefined) {
      throw new Error("Failed to serialize the WebSocket command");
    }
    this.ws.send(message);
  }

  async request<T>(
    command: WebSocketCommand,
    read: (message: Record<string, unknown>) => T | undefined,
  ): Promise<T> {
    const { promise, resolve, reject } = Promise.withResolvers<T>();
    const request: PendingRequest = {
      handle: (message) => {
        const result = read(message);
        if (result === undefined) {
          return false;
        }
        resolve(result);
        return true;
      },
      reject,
      lastError: undefined,
    };
    const timer = setTimeout((): void => {
      reject(
        new Error(`Timed out waiting for "${command.command}"`, {
          cause: request.lastError,
        }),
      );
    }, REQUEST_TIMEOUT_MS);
    this.pending.set(command.request_id, request);
    try {
      this.send(command);
      return await promise;
    } finally {
      clearTimeout(timer);
      this.pending.delete(command.request_id);
    }
  }

  close(): void {
    this.ws?.close();
  }

  private settlePending(raw: unknown): void {
    if (!isRecord(raw) || !isString(raw["request_id"])) {
      return;
    }
    const id = raw["request_id"];
    const request = this.pending.get(id);
    if (request === undefined) {
      return;
    }
    if (raw["command"] === "neo_error") {
      const comment = raw["comment"];
      this.pending.delete(id);
      request.reject(
        new Error(
          isString(comment) ? comment : "The server rejected the command",
        ),
      );
      return;
    }
    try {
      if (request.handle(raw)) {
        this.pending.delete(id);
      }
    } catch (cause) {
      request.lastError =
        cause instanceof Error
          ? cause
          : new Error("Invalid message", { cause });
    }
  }

  private handleMessage(ws: WebSocket, data: unknown): void {
    if (typeof data !== "string") {
      return;
    }
    if (data.trim() === "{}") {
      ws.send("{}");
      return;
    }
    const raw = parseJSON(data);
    this.settlePending(raw);
    let message: WebSocketMessage | undefined;
    try {
      message = parseMessage(raw);
    } catch (cause) {
      this.onUnhandledMessage?.(
        raw,
        cause instanceof Error
          ? cause
          : new Error("Invalid message", { cause }),
      );
      return;
    }
    if (message === undefined) {
      this.onUnhandledMessage?.(raw);
      return;
    }
    this.onMessage?.(message);
  }
}
