export type ChatType = "TYPE_ONE_ON_ONE";

export interface TurnKey {
  chat_id: string;
  turn_id: string;
}

export interface CreateChatPayload {
  with_greeting: boolean;
  chat: {
    character_id: string;
    chat_id: string;
    creator_id: string;
    type: ChatType;
    visibility: "VISIBILITY_PRIVATE" | "VISIBILITY_PUBLIC";
  };
  with_pre_generated_history: boolean;
}

type AnnotationName =
  | "bad_memory"
  | "boring"
  | "ends_chat_early"
  | "funny"
  | "helpful"
  | "inaccurate"
  | "interesting"
  | "long"
  | "out_of_character"
  | "repetitive"
  | "short";

export type PreviousAnnotations = Record<
  AnnotationName | `not_${AnnotationName}`,
  number
>;

export interface OutgoingTurn {
  turn_key: TurnKey;
  author: {
    author_id: string;
    is_human: true;
    name: string;
  };
  candidates: { candidate_id: string; raw_content: string }[];
  primary_candidate_id: string;
}

export interface CreateAndGenerateTurnPayload {
  character_id: string;
  chat_type: ChatType;
  generate_comparison: boolean;
  num_candidates: number;
  previous_annotations: PreviousAnnotations;
  selected_language: string;
  tts_enabled: boolean;
  turn: OutgoingTurn;
  user_name: string;
  attachments?: { type: "TYPE_IMAGE"; url: string }[];
}

export interface GenerateTurnCandidatePayload {
  character_id: string;
  previous_annotations: PreviousAnnotations;
  selected_language: string;
  tts_enabled: boolean;
  turn_key: TurnKey;
  user_name: string;
}

export interface RemoveTurnsPayload {
  chat_id: string;
  turn_ids: string[];
}

interface CommandBase<Name extends string, Payload> {
  command: Name;
  expectedReturnCommand?: WebSocketMessage["command"];
  origin_id: "Android" | "web-next";
  payload: Payload;
  request_id: string;
}

export type CreateChatCommand = CommandBase<"create_chat", CreateChatPayload>;
export type CreateAndGenerateTurnCommand = CommandBase<
  "create_and_generate_turn" | "create_turn",
  CreateAndGenerateTurnPayload
>;
export type GenerateTurnCandidateCommand = CommandBase<
  "generate_turn_candidate",
  GenerateTurnCandidatePayload
>;
export type RemoveTurnsCommand = CommandBase<
  "remove_turns",
  RemoveTurnsPayload
>;
export type WebSocketCommand =
  | CreateChatCommand
  | CreateAndGenerateTurnCommand
  | GenerateTurnCandidateCommand
  | RemoveTurnsCommand;

export interface TurnAuthor {
  author_id: string;
  name: string;
  is_human?: boolean;
}

export interface TurnCandidate {
  candidate_id: string;
  raw_content: string;
  is_final?: boolean;
  create_time?: string;
  model_type?: string;
  editor?: TurnAuthor;
}

export interface Turn {
  turn_key: TurnKey;
  author: TurnAuthor;
  candidates: TurnCandidate[];
  primary_candidate_id: string;
  state: string;
  create_time?: string;
  last_update_time?: string;
  is_pinned?: boolean;
}

interface TurnMessageBase<Name extends string> {
  command: Name;
  request_id: string;
  chat_info: { type: string };
  turn: Turn;
}

export type AddTurnMessage = TurnMessageBase<"add_turn">;

export interface UpdateTurnMessage extends TurnMessageBase<"update_turn"> {
  generation_mode?: {
    mode: string;
    remaining_quota_frac: number;
  };
  context_stats?: {
    context_usage_stats: { context_type: string; usage: number }[];
  };
}

export type WebSocketMessage = AddTurnMessage | UpdateTurnMessage;
