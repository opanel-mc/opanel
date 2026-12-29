"use client";

import type { ChatMessage } from "@/lib/ws/chat";
import {
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine, 
  ArrowUp, 
  BrushCleaning, 
  History, 
  MessageSquareMore 
} from "lucide-react";
import { v7 as uuidv7 } from "uuid";
import { SubPage } from "../sub-page";
import { VersionError } from "../version-error";
import { Alert } from "@/components/alert";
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
import { ChatMessageItem } from "./chat-message-item";
import { SearchDialog } from "./search-dialog";

const MAX_CHAT_MESSAGES = 3000;

function ChatView() {
  const client = useWebSocket(ChatClient);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const followLatestRef = useRef(true);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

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

  const handleJumpToMessage = (messageId: string) => {
    const target = viewportRef.current?.querySelector(`[data-message-id="${messageId}"]`);
    if(target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    if(highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }

    setHighlightedId(messageId);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedId(null);
      highlightTimerRef.current = null;
    }, 1000);
  };

  useEffect(() => () => {
    if(highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
  }, []);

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
      className="min-w-0 min-h-0 p-0! gap-0">
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <div className="flex-1 relative min-h-0 flex flex-col">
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
                className="flex-1 py-6 overflow-y-auto o-scrollbar"
                onScroll={({ currentTarget }) => {
                  const nearBottom = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 32;
                  followLatestRef.current = nearBottom;
                  setAwayFromBottom(!nearBottom);
                }}>
                <div className="min-h-full flex flex-col justify-end gap-6">
                  {messages.map((message) => (
                    <ChatMessageItem
                      {...message}
                      highlighted={message.id === highlightedId}
                      className="-my-1.5 px-5 py-1.5"
                      key={message.id}/>
                  ))}
                </div>
              </div>
            )
          }
          {awayFromBottom && (
            <Button
              size="xs"
              className="absolute bottom-2 left-1/2 px-2.5! rounded-full gap-1.5 hover:bg-primary shadow-md -translate-x-1/2 cursor-pointer"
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
          <SearchDialog messages={messages} onSelect={handleJumpToMessage} asChild>
            <Button
              variant="ghost"
              size="icon"
              className="cursor-pointer"
              title={$("chat.history")}
              aria-label={$("chat.history")}>
              <History />
            </Button>
          </SearchDialog>
          <Alert
            title={$("chat.clear.alert.title")}
            description={$("chat.clear.alert.description")}
            onAction={() => handleClear()}
            asChild>
            <Button
              variant="ghost"
              size="icon"
              className="cursor-pointer"
              title={$("chat.clear")}
              aria-label={$("chat.clear")}>
              <BrushCleaning />
            </Button>
          </Alert>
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

  if(versionCtx === null) return <VersionError />;
  if(!versionCtx || isPumpkin(versionCtx.serverType)) return <></>;

  return <ChatView />;
}
