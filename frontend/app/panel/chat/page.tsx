"use client";

import type { ChatMessage } from "@/lib/ws/chat";
import {
  memo,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import { ArrowUp } from "lucide-react";
import { v7 as uuidv7 } from "uuid";
import { SubPage } from "../sub-page";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VersionContext } from "@/contexts/api-context";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChatClient } from "@/lib/ws/chat";

const CONNECT_TIMEOUT_MS = 10_000;
const MAX_CHAT_MESSAGES = 3000;

const chatTimeFormatter = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

const ChatMessages = memo(function ChatMessages({ messages }: { messages: ChatMessage[] }) {
  return (
    <>
      {messages.map(({ id, name, uuid, text, time }) => (
        <div key={id} className={cn("flex flex-col items-start gap-1", !uuid && "items-end")}>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {uuid && <PlayerAvatar name={name} className="rounded-sm"/>}
            <span className="font-semibold text-foreground">{name}</span>
            <time dateTime={new Date(time).toISOString()}>
              {chatTimeFormatter.format(time)}
            </time>
          </div>
          <p className={cn("max-w-[90%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]", !uuid && "bg-primary text-primary-foreground")}>{text}</p>
        </div>
      ))}
    </>
  );
});

export default function ChatPage() {
  const versionCtx = useContext(VersionContext);
  const supported = versionCtx !== undefined && versionCtx.serverType !== "Pumpkin";
  const versionLoaded = versionCtx !== undefined;

  const clientRef = useRef<ChatClient | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const followLatestRef = useRef(true);

  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"connecting" | "slow" | "connected" | "disconnected">("connecting");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [awayFromBottom, setAwayFromBottom] = useState(false);

  const handleReconnect = () => {
    setStatus("connecting");
    setAttempt((value) => value + 1);
  };

  const scrollToLatest = () => {
    const elem = viewportRef.current;
    if(elem) elem.scrollTop = elem.scrollHeight;
  };

  const handleSend = () => {
    if(status !== "connected" || !clientRef.current?.isOpen()) return;
    const trimmed = text.trim();
    if(!trimmed) return;
    if([...trimmed].length > 256) {
      setInvalid(true);
      return;
    }

    setInvalid(false);
    clientRef.current.send("send", trimmed);
    setText("");
    inputRef.current?.focus();
  };

  useEffect(() => {
    if(!supported) {
      if(versionLoaded) emitter.emit("loading-done");
      return;
    }

    let active = true;
    let initialized = false;
    const disconnect = () => {
      if(!active) return;
      window.clearTimeout(connectTimer);
      emitter.emit("loading-done");
      setStatus("disconnected");
    };

    const ws = new ChatClient(disconnect);
    const connectTimer = window.setTimeout(() => {
      emitter.emit("loading-done");
      setStatus("slow");
    }, CONNECT_TIMEOUT_MS);
    clientRef.current = ws;

    ws.subscribe("init", (initialMessages: ChatMessage[]) => {
      if(!active) return;
      window.clearTimeout(connectTimer);
      emitter.emit("loading-done");
      followLatestRef.current = true;
      setAwayFromBottom(false);
      initialized = true;
      setMessages(initialMessages.slice(-MAX_CHAT_MESSAGES).map((message) => ({ ...message, id: uuidv7() })));
      setStatus("connected");
    });

    ws.subscribe("message", (message: ChatMessage) => {
      if(!active || !initialized) return;
      setMessages((current) => [...current, { ...message, id: uuidv7() }].slice(-MAX_CHAT_MESSAGES));
    });

    return () => {
      active = false;
      window.clearTimeout(connectTimer);
      clientRef.current = null;
      ws.close();
    };
  }, [supported, attempt, versionLoaded]);

  useEffect(() => {
    if(followLatestRef.current) scrollToLatest();
  }, [messages, status, invalid]);

  if(!versionCtx) return <></>;

  return (
    <SubPage
      title={$("sidebar.server.chat")}
      showHeader={false}
      outerClassName="max-h-[100dvh] overflow-y-hidden"
      className="min-h-0 min-w-0 bg-background p-0! gap-0">
      {!supported
        ? (
          <div className="p-8 max-sm:p-4 flex items-center gap-2">
            <p className="text-muted-foreground">{$("chat.unavailable")}</p>
          </div>
        )
        : (
          <div className="flex-1 min-w-0 min-h-0 bg-background flex flex-col overflow-hidden">
            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={viewportRef}
                className="o-scrollbar flex-1 space-y-4 overflow-y-auto px-4 py-3"
                onScroll={({ currentTarget }) => {
                  const nearBottom = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 32;
                  followLatestRef.current = nearBottom;
                  setAwayFromBottom(!nearBottom);
                }}>
                {messages.length === 0 && status === "connected" && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {$("chat.empty")}
                  </p>
                )}
                <ChatMessages messages={messages}/>
              </div>
              {awayFromBottom && (
                <Button
                  variant="outline"
                  size="sm"
                  className="absolute bottom-2 left-1/2 -translate-x-1/2 cursor-pointer"
                  onClick={() => {
                    followLatestRef.current = true;
                    setAwayFromBottom(false);
                    scrollToLatest();
                  }}>
                  {$("chat.latest")}
                </Button>
              )}
            </div>
            {status !== "connected" && (
              <div className="shrink-0 px-3 pt-1 flex flex-wrap items-center gap-2">
                <span role="status" className="text-xs text-muted-foreground">
                  {$(status === "connecting" ? "chat.connecting" : "dashboard.error")}
                </span>
                {(status === "disconnected" || status === "slow") && (
                  <Button
                    variant="outline"
                    size="xs"
                    className="cursor-pointer"
                    onClick={() => handleReconnect()}>
                    {$("chat.reconnect")}
                  </Button>
                )}
              </div>
            )}
            <div className="shrink-0 p-3 pt-2 flex flex-col gap-1.5">
              <div className="flex gap-2">
                <Input
                  className="flex-1 w-full rounded-sm"
                  aria-label={$("chat.placeholder")}
                  placeholder={$("chat.placeholder")}
                  autoFocus
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if(invalid) setInvalid(false);
                  }}
                  onKeyDown={(e) => {
                    if(e.key === "Enter" && !e.nativeEvent.isComposing) handleSend();
                  }}
                  ref={inputRef}/>
                <Button
                  size="icon"
                  className="cursor-pointer"
                  title={$("chat.send")}
                  aria-label={$("chat.send")}
                  disabled={status !== "connected" || !text.trim()}
                  onClick={() => handleSend()}>
                  <ArrowUp />
                </Button>
              </div>
              {invalid && <p role="alert" className="text-xs text-destructive">{$("chat.error.invalid")}</p>}
            </div>
          </div>
        )}
    </SubPage>
  );
}
