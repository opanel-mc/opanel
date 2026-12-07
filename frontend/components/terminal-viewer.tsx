import { memo, useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-format-parse";
import { v7 as uuidv7 } from "uuid";
import AnsiConverter from "@/lib/ansi-to-html";
import { cn, purifyUnsafeText } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { googleSansCode } from "@/lib/fonts";
import {
  type ConsoleLog,
  type TerminalClient,
  type ConsoleLogLevel,
  type ConsoleLogType,
  getConsoleLogType,
} from "@/lib/ws/terminal";
import { parseTextToANSI, secSign } from "@/lib/formatting-codes/text";

const MAX_LOG_LINES = getSettings("terminal.max-log-lines");
const STOP_SCROLLING_TIME = 5000;

const ansiConverter = new AnsiConverter({ escapeXML: true });

/** @see https://stackoverflow.com/questions/3809401/what-is-a-good-regular-expression-to-match-a-url */
const urlRegex = /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{2,256}\.[a-z]{2,4}\b([-a-zA-Z0-9@:;%_\+.~#?&//=]*)/g;

function preprocessLogLine(line: string): string {
  if(getSettings("terminal.rich-style")) {
    line = ansiConverter.toHtml(parseTextToANSI(line.replaceAll("\x7f", secSign)));
  } else {
    line = purifyUnsafeText(line);
  }

  // Only linkify text outside the converter's anchors and HTML tags.
  line = line.replace(/<a\b[^>]*>[\s\S]*?<\/a>|<[^>]*>|[^<]+/g, (fragment) => fragment.startsWith("<")
    ? fragment
    : fragment.replace(urlRegex, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`));

  // Draw underlines on text runs so they follow nested ANSI foreground colors.
  return line.replace(/<[^>]*>|[^<]+/g, (fragment) => fragment.startsWith("<")
    ? fragment
    : `<span data-slot="terminal-log-text">${fragment}</span>`);
}

const Log = memo(({
  time,
  level,
  thread,
  source,
  line,
  thrownMessage,
  mcdr,
  uuid,
  simple,
  visible
}: ConsoleLog & {
  simple?: boolean
  visible: boolean
}) => {
  const sourceStrArr = source.split(".");
  const sourceName = sourceStrArr[sourceStrArr.length - 1];

  let threadLevelStyle;
  switch(level) {
    case "INFO":
      threadLevelStyle = "text-green-700 dark:text-green-500";
      break;
    case "WARN":
      threadLevelStyle = "text-yellow-700 dark:text-yellow-600";
      break;
    case "ERROR":
      threadLevelStyle = "text-red-700 dark:text-red-400";
      break;
  }

  return (
    <p
      data-slot="terminal-log"
      className={cn(
        "px-1 leading-[133%] space-x-1 rounded-sm hover:bg-muted selection:bg-foreground selection:text-background cursor-default",
        getSettings("terminal.word-wrap") ? "text-wrap wrap-break-word whitespace-pre-wrap" : "whitespace-pre",
        !visible ? "hidden" : "",
        googleSansCode.className
      )}
      style={{ fontSize: getSettings("terminal.font-size") +"px" }}
      data-time={time}
      data-id={uuid}>
      {getSettings("terminal.log-time") && (
        <span className="text-blue-500 dark:text-blue-400">{`[${format(new Date(time), "HH:mm:ss")}]`}</span>
      )}
      {mcdr && (
        <span className="text-[#c8723f]">[MCDR]</span>
      )}
      {(!simple && getSettings("terminal.thread-name")) && (
        <span className={threadLevelStyle}>
          {
            thread
            ? `[${thread}/${level}]`
            : `[${level}]`
          }
        </span>
      )}
      {(!mcdr && !simple && getSettings("terminal.source-name") && sourceName) && (
        <span className="text-emerald-600 dark:text-emerald-500 max-md:hidden">{`(${sourceName})`}</span>
      )}
      {
        thrownMessage == null
        ? <span dangerouslySetInnerHTML={{ __html: preprocessLogLine(line) }}/>
        : <span dangerouslySetInnerHTML={{ __html: preprocessLogLine(line +"\n"+ thrownMessage) }}/>
      }
    </p>
  );
});

export function TerminalViewer({
  client,
  simple,
  levels = ["INFO", "WARN", "ERROR"],
  logTypes = [],
  supportedLogTypes = [],
  filter,
  filterCaseSensitive = false,
  className
}: {
  client: TerminalClient | null
  simple?: boolean
  levels?: ConsoleLogLevel[]
  logTypes?: ConsoleLogType[]
  supportedLogTypes?: readonly ConsoleLogType[]
  filter?: RegExp | string
  filterCaseSensitive?: boolean
  className?: string
}) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const logsBufferRef = useRef<ConsoleLog[]>([]);
  const flushLogsRafRef = useRef<number | null>(null);
  const [logs, setLogs] = useState<ConsoleLog[]>([]);
  const scrollingRef = useRef(false);
  const scrollingTimerRef = useRef<NodeJS.Timeout | null>(null);

  const flushLogsBuffer = () => {
    if(logsBufferRef.current.length === 0) return;
    const buffer = [...logsBufferRef.current];
    logsBufferRef.current = [];

    setLogs((current) => {
      if(terminalRef.current) {
        const elem = terminalRef.current;
        if(elem.scrollTop + elem.clientHeight >= elem.scrollHeight - 20) {
          if(scrollingTimerRef.current) {
            clearTimeout(scrollingTimerRef.current);
            scrollingTimerRef.current = null;
          }
          scrollingRef.current = false;
        }
      }

      const newLogs = [...current, ...buffer];
      if(newLogs.length > MAX_LOG_LINES) {
        newLogs.splice(0, newLogs.length - MAX_LOG_LINES);
      }
      return newLogs;
    });
  };

  const scheduleFlushLogsBuffer = () => {
    if(flushLogsRafRef.current) return;

    flushLogsRafRef.current = requestAnimationFrame(() => {
      flushLogsRafRef.current = null;
      flushLogsBuffer();
    });
  };

  const clearLogs = () => {
    if(!terminalRef.current) return;

    terminalRef.current.innerHTML = "";
  };

  const handleScroll = useCallback(() => {
    if(!terminalRef.current) return;

    const elem = terminalRef.current;
    const scrolling = elem.scrollTop + elem.clientHeight < elem.scrollHeight - 150;
    if(scrolling && scrollingTimerRef.current) {
      clearTimeout(scrollingTimerRef.current);
      scrollingTimerRef.current = null;
    }
    scrollingRef.current = scrolling;
    
    if(!scrollingTimerRef.current) {
      scrollingTimerRef.current = setTimeout(() => {
        scrollingRef.current = false;
        scrollingTimerRef.current = null;
      }, STOP_SCROLLING_TIME);
    }
  }, []);

  useEffect(() => {
    if(!terminalRef.current) return;

    const elem = terminalRef.current;
    if(!scrollingRef.current) {
      elem.scrollTo({ top: elem.scrollHeight });
    }
  }, [logs]);

  useEffect(() => {
    if(!terminalRef.current) return;

    const elem = terminalRef.current;
    elem.addEventListener("scroll", handleScroll);

    return () => {
      if(scrollingTimerRef.current) {
        clearTimeout(scrollingTimerRef.current);
        scrollingTimerRef.current = null;
      }
      elem.removeEventListener("scroll", handleScroll);
    };
  }, [handleScroll]);

  useEffect(() => {
    if(!client) return;

    client.subscribe("init", (data: ConsoleLog[]) => {
      for(let i = data.length - MAX_LOG_LINES > 0 ? data.length - MAX_LOG_LINES : 0; i < data.length; i++) {
        data[i].uuid = uuidv7();
        logsBufferRef.current.push(data[i]);
      }
      scheduleFlushLogsBuffer();
    });

    client.subscribe("log", (data: ConsoleLog) => {
      data.uuid = uuidv7();
      logsBufferRef.current.push(data);
      scheduleFlushLogsBuffer();
    });

    client.subscribe("mcdr-log", (data: ConsoleLog) => {
      data.uuid = uuidv7();
      logsBufferRef.current.push(data);
      scheduleFlushLogsBuffer();
    });

    return () => clearLogs();
  }, [client]);
  
  const isLogVisible = (log: ConsoleLog) => {
    const type = getConsoleLogType(log, supportedLogTypes);
    return type === "CHAT" || type === "COMMAND"
      ? logTypes.includes(type)
      : levels.includes(type);
  };

  return (
    <div
      className={cn(className, "border rounded-sm bg-background overflow-auto o-scrollbar px-1 py-2")}
      ref={terminalRef}>
      {
        logs
          .filter(({ line }) => (
            !filter
            || (filter instanceof RegExp && filter.test(line))
            || (typeof filter === "string" && (
              filterCaseSensitive && line.includes(filter)
              || !filterCaseSensitive && line.toLowerCase().includes(filter.toLowerCase())
            ))
          ))
          .map((log) => (
            <Log
              {...log}
              simple={simple}
              visible={isLogVisible(log)}
              key={log.uuid}/>
          ))
      }
    </div>
  );
}
