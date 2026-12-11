"use client";

import type { ChatMessage } from "@/lib/ws/chat";
import {
  memo,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import { useRouter } from "next/navigation";
import { ArrowUp } from "lucide-react";
import { format } from "date-format-parse";
import { v7 as uuidv7 } from "uuid";
import { SubPage } from "../sub-page";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VersionContext } from "@/contexts/api-context";
import { useWebSocket } from "@/hooks/use-websocket";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { isPumpkin } from "@/lib/server-type";
import { cn } from "@/lib/utils";
import { ChatClient } from "@/lib/ws/chat";

const MAX_CHAT_MESSAGES = 3000;

const ChatMessageItem = memo(({
  name,
  uuid,
  text,
  time
}: ChatMessage) => (
  <div className={cn("flex flex-col items-start gap-1", !uuid && "items-end")}>
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {uuid && <PlayerAvatar name={name} className="rounded-sm"/>}
      <span className="font-semibold text-foreground">{name}</span>
      <time dateTime={new Date(time).toISOString()}>
        {format(new Date(time), "HH:mm")}
      </time>
    </div>
    <p className={cn("max-w-[90%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]", !uuid && "bg-primary text-primary-foreground")}>{text}</p>
  </div>
));

function ChatView() {
  const client = useWebSocket(ChatClient);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const followLatestRef = useRef(true);
  const [initialized, setInitialized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [awayFromBottom, setAwayFromBottom] = useState(false);

  const scrollToLatest = () => {
    const elem = viewportRef.current;
    if(elem) elem.scrollTop = elem.scrollHeight;
  };

  const handleSend = () => {
    if(!inputRef.current || !client) return;

    const trimmed = inputRef.current.value.trim();
    if(!trimmed) return;

    client.send("send", trimmed);
    inputRef.current.value = "";
    inputRef.current.focus();
  };

  useEffect(() => {
    if(!client) return;

    client.subscribe("connect", () => {
      emitter.emit("loading-done");
    });

    client.subscribe("init", (initialMessages: ChatMessage[]) => {
      emitter.emit("loading-done");
      followLatestRef.current = true;
      setAwayFromBottom(false);
      setInitialized(true);
      setMessages(initialMessages.slice(-MAX_CHAT_MESSAGES).map((message) => ({ ...message, id: uuidv7() })));
    });

    client.subscribe("message", (message: ChatMessage) => {
      setMessages((current) => [...current, { ...message, id: uuidv7() }].slice(-MAX_CHAT_MESSAGES));
    });
  }, [client]);

  useEffect(() => {
    if(followLatestRef.current) scrollToLatest();
  }, [messages]);

  return (
    <SubPage
      title={$("chat.title")}
      showHeader={false}
      outerClassName="max-h-[100dvh] overflow-y-hidden"
      className="min-h-0 min-w-0 bg-background p-0! gap-0">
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
            {initialized && messages.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {$("chat.empty")}
              </p>
            )}
            {messages.map((message) => (
              <ChatMessageItem {...message} key={message.id}/>
            ))}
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
        <div className="shrink-0 p-3 pt-2 flex gap-2">
          <Input
            className="flex-1 w-full rounded-sm"
            aria-label={$("chat.placeholder")}
            placeholder={$("chat.placeholder")}
            autoFocus
            maxLength={256}
            onKeyDown={(e) => {
              if(e.key === "Enter" && !e.nativeEvent.isComposing) handleSend();
            }}
            ref={inputRef}/>
          <Button
            size="icon"
            className="cursor-pointer"
            title={$("chat.send")}
            aria-label={$("chat.send")}
            onClick={() => handleSend()}>
            <ArrowUp />
          </Button>
        </div>
      </div>
    </SubPage>
  );
}

export default function ChatPage() {
  const { push } = useRouter();
  const versionCtx = useContext(VersionContext);

  useEffect(() => {
    if(versionCtx && isPumpkin(versionCtx.serverType)) {
      push("/panel/dashboard");
    }
  }, [push, versionCtx]);

  if(!versionCtx || isPumpkin(versionCtx.serverType)) return <></>;

  return <ChatView />;
}
