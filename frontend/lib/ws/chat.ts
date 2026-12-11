import { WebSocketClient } from ".";

export interface ChatMessage {
  id: number
  time: number
  name: string
  uuid?: string
  text: string
}

export interface ChatInit {
  messageLimit: number
  messages: ChatMessage[]
}

export class ChatClient extends WebSocketClient<"init" | "message" | "send"> {
  constructor(private readonly disconnected: (unauthorized?: boolean) => void) {
    super("/socket/chat", false);
  }

  protected onOpen() {}
  protected onClose(event: CloseEvent) { this.disconnected(event.code === 1008 && event.reason === "Unauthorized."); }
  protected onError() { this.disconnected(); }
}
