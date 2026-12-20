"use client";

import type { ChatMessage } from "@/lib/ws/chat";
import { memo } from "react";
import { Crown } from "lucide-react";
import { format } from "date-format-parse";
import { PlayerAvatar } from "@/components/player-avatar";
import { cn } from "@/lib/utils";

export const ChatMessageItem = memo(({
  id,
  name,
  uuid,
  text,
  time,
  highlighted = false,
  className
}: ChatMessage & {
  highlighted?: boolean
  className?: string
}) => {
  const isServer = !uuid;
  const date = new Date(time);

  return (
    <div
      data-message-id={id}
      className={cn(
        "flex items-start gap-4",
        highlighted ? "bg-theme/20" : "bg-transparent transition-colors duration-1000",
        className
      )}>
      {
        isServer
        ? (
          <div className="size-8 mt-0.5 rounded-sm shrink-0 flex justify-center items-center bg-muted text-muted-foreground">
            <Crown className="size-4"/>
          </div>
        )
        : <PlayerAvatar name={name} className="size-8 mt-0.5 shrink-0 rounded-xs"/>
      }
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-1.5">
          <span className="text-sm text-foreground font-semibold leading-tight">{name}</span>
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
