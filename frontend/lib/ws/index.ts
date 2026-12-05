import { toast } from "sonner";
import { $ } from "../i18n";
import { checkAuthStatus, wsUrl } from "../api";

type MessageType<M extends string> = M | "connect" | "error";
interface Packet<M extends string, D> {
  type: MessageType<M>
  data: D
}

export abstract class WebSocketClient<M extends string> {
  private authNotice?: string | number;
  private socket: WebSocket | null = null;

  constructor(route: string) {
    const url = new URL(route, wsUrl);
    const socket = new WebSocket(url);
    this.socket = socket;
    this.init();

    let authCloseReceived = false;
    socket.addEventListener("close", (event) => {
      if(this.socket === socket && event.code === 1008 && event.reason === "Unauthorized.") {
        authCloseReceived = true;
        checkAuthStatus().then((status) => {
          if(this.socket !== socket) return;
          this.socket = null;
          if(status === "unauthorized") {
            window.location.href = "/login";
          } else if(status === "unavailable") {
            this.authNotice = toast.error($("common.error.server-info"), {
              duration: Infinity,
              action: {
                label: $("login"),
                onClick: () => {
                  if(this.authNotice !== undefined) window.location.href = "/login";
                }
              }
            });
          }
        });
      }
      this.onClose();
    });

    checkAuthStatus().then((status) => {
      if(this.socket !== socket || authCloseReceived) return;
      if(status === "unauthorized") {
        this.close();
        window.location.href = "/login";
      }
    });
  }

  private init() {
    if(!this.socket) return;

    this.subscribe("connect", () => {
      this.onOpen();
    });

    this.subscribe("error", (err) => {
      this.onError(err);
    });

    this.socket.addEventListener("error", (err) => {
      this.onError(err);
    });
  }

  public subscribe<D>(type: MessageType<M>, cb: (data: D) => void) {
    if(!this.socket) {
      toast.error("WebSocket not initialized.");
      return;
    }
    this.socket.addEventListener("message", (e) => {
      const packet: Packet<M, D> = JSON.parse(e.data);
      if(packet.type === type) {
        cb(packet.data);
      }
    });
  }

  protected abstract onOpen(): void;
  protected abstract onClose(): void;
  protected abstract onError(err: any): void;

  public send<D>(type: MessageType<M>, data: D) {
    if(!this.socket) {
      toast.error("WebSocket not initialized.");
      return;
    }
    this.socket.send(JSON.stringify({ type, data }));
  }

  public close() {
    if(this.authNotice !== undefined) {
      toast.dismiss(this.authNotice);
      this.authNotice = undefined;
    }

    if(this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
}
