import { WebSocketClient } from ".";

export interface ChatMessage {
  id?: string
  time: number
  name: string
  uuid?: string
  text: string
}

export class ChatClient extends WebSocketClient<"init" | "message" | "send"> {
  constructor(private readonly disconnected: () => void) {
    super("/socket/chat");
  }

  protected onOpen() {}
  protected onClose() { this.disconnected(); }
  protected onError() { this.disconnected(); }
}
