import { WebSocketClient } from ".";

export interface ChatMessage {
  id: number
  time: number
  name: string
  uuid?: string
  text: string
}

export interface ChatInit {
  playerCapturePaused: boolean
  messageLimit: number
  messages: ChatMessage[]
}

export interface ChatSendResult {
  requestId: number
  status: "sent" | "unsynced" | "invalid" | "rate" | "failed"
}

export class ChatClient extends WebSocketClient<"init" | "message" | "send" | "send-result"> {
  constructor(private readonly disconnected: (unauthorized?: boolean) => void) {
    super("/socket/chat", false);
  }

  protected onOpen() {}
  protected onClose(event: CloseEvent) { this.disconnected(event.code === 1008 && event.reason === "Unauthorized."); }
  protected onError() { this.disconnected(); }
}
