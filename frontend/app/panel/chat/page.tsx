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
import { ArrowDownToLine, ArrowUp, BrushCleaning, Crown, MessageSquareMore } from "lucide-react";
import { format } from "date-format-parse";
import { v7 as uuidv7 } from "uuid";
import { SubPage } from "../sub-page";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { VersionContext } from "@/contexts/api-context";
import { useWebSocket } from "@/hooks/use-websocket";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { isPumpkin } from "@/lib/server-type";
import { base64ToString, stringToBase64 } from "@/lib/utils";
import { ChatClient } from "@/lib/ws/chat";

const MAX_CHAT_MESSAGES = 3000;

const ChatMessageItem = memo(({
  name,
  uuid,
  text,
  time
}: ChatMessage) => {
  const isServer = !uuid;
  const date = new Date(time);

  return (
    <div className="flex items-start gap-4">
      {
        isServer
        ? (
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
            <Crown className="size-4"/>
          </div>
        )
        : <PlayerAvatar name={name} className="mt-0.5 size-8 shrink-0 rounded-xs"/>
      }
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold leading-tight text-foreground">{name}</span>
          <time className="text-xs text-muted-foreground" dateTime={date.toISOString()}>
            {format(date, "YYYY-MM-DD HH:mm:ss")}
          </time>
        </div>
        <p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">
          {text}
        </p>
      </div>
    </div>
  );
});

function ChatView() {
  const client = useWebSocket(ChatClient);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const followLatestRef = useRef(true);
  const [initialized, setInitialized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [awayFromBottom, setAwayFromBottom] = useState(false);

  const scrollToLatest = (smooth = false) => {
    const elem = viewportRef.current;
    if(!elem) return;

    elem.scrollTo({ top: elem.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };

  const handleSend = () => {
    if(!inputRef.current || !client) return;

    const trimmed = inputRef.current.value.trim();
    if(!trimmed) return;

    client.send("send", stringToBase64(trimmed));
    inputRef.current.value = "";
    inputRef.current.focus();
  };

  const handleClear = () => {
    if(!client) return;
    
    client.send("clear", null);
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
      setMessages(initialMessages.slice(-MAX_CHAT_MESSAGES).map((message) => ({
        ...message,
        id: uuidv7(),
        text: base64ToString(message.text)
      })));
    });

    client.subscribe("message", (message: ChatMessage) => {
      setMessages((current) => [
        ...current,
        {
          ...message,
          id: uuidv7(),
          text: base64ToString(message.text)
        }
      ].slice(-MAX_CHAT_MESSAGES));
    });

    client.subscribe("clear", () => {
      followLatestRef.current = true;
      setAwayFromBottom(false);
      setMessages([]);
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
      className="min-h-0 min-w-0 p-0! gap-0">
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <div className="relative flex-1 min-h-0 flex flex-col">
          {
            (initialized && messages.length === 0)
            ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageSquareMore />
                  </EmptyMedia>
                  <EmptyTitle>{$("chat.empty.title")}</EmptyTitle>
                  <EmptyDescription>{$("chat.empty.description")}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )
            : (
              <div
                ref={viewportRef}
                className="o-scrollbar flex-1 overflow-y-auto px-6 py-6"
                onScroll={({ currentTarget }) => {
                  const nearBottom = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 32;
                  followLatestRef.current = nearBottom;
                  setAwayFromBottom(!nearBottom);
                }}>
                <div className="flex min-h-full flex-col justify-end gap-6">
                  {messages.map((message) => (
                    <ChatMessageItem {...message} key={message.id}/>
                  ))}
                </div>
              </div>
            )
          }
          {awayFromBottom && (
            <Button
              size="xs"
              className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5! gap-1.5 rounded-full shadow-md hover:bg-primary cursor-pointer"
              onClick={() => scrollToLatest(true)}>
              <ArrowDownToLine />
              {$("chat.jump-to-bottom")}
            </Button>
          )}
        </div>
        <div className="shrink-0 p-3 pt-2 flex gap-2">
          <Input
            className="flex-1 w-full rounded-sm"
            aria-label={$("chat.input.placeholder")}
            placeholder={$("chat.input.placeholder")}
            autoFocus
            maxLength={256}
            onKeyDown={(e) => {
              if(e.key === "Enter" && !e.nativeEvent.isComposing) handleSend();
            }}
            ref={inputRef}/>
          <Button
            variant="ghost"
            size="icon"
            className="cursor-pointer"
            title={$("chat.clear")}
            aria-label={$("chat.clear")}
            onClick={() => handleClear()}>
            <BrushCleaning />
          </Button>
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
