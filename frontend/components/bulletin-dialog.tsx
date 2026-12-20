"use client";

import type { BulletinLevel, ResolvedBulletin } from "@/lib/bulletin";
import Link from "next/link";
import MarkdownJSX from "markdown-to-jsx";
import { OctagonAlert, SquareArrowOutUpRight, TriangleAlert } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { isExternalBulletinUrl, isSafeBulletinUrl } from "@/lib/bulletin";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function LevelIcon({ level }: { level: BulletinLevel }) {
  switch(level) {
    case "critical":
      return <OctagonAlert className="size-5 mr-2 inline-block shrink-0 text-destructive"/>;
    case "warning":
      return <TriangleAlert className="size-5 mr-2 inline-block shrink-0 text-amber-600 dark:text-amber-400"/>;
    default:
      return null;
  }
}

function BulletinMarkdownLink({
  href,
  children,
  onNavigateInternal,
}: {
  href?: string
  children?: React.ReactNode
  onNavigateInternal?: () => void
}) {
  if(!href || !isSafeBulletinUrl(href)) {
    return <span>{children}</span>;
  }

  if(!isExternalBulletinUrl(href)) {
    return (
      <Link href={href} onNavigate={onNavigateInternal}>
        {children}
      </Link>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer">
      {children}
    </a>
  );
}

export function BulletinMarkdown({
  content,
  className,
  onNavigateInternal,
}: {
  content: string
  className?: string
  onNavigateInternal?: () => void
}) {
  return (
    <MarkdownJSX
      options={{
        wrapper: "article",
        forceWrapper: true,
        disableParsingRawHTML: true,
        sanitizer: (value, _tag, attribute) => {
          if(attribute === "href") {
            return isSafeBulletinUrl(value) ? value : null;
          }
          if(attribute === "src") {
            return null;
          }
          return value;
        },
        overrides: {
          a: {
            component: BulletinMarkdownLink,
            props: { onNavigateInternal },
          },
          img: { component: () => null },
        },
      }}
      className={cn("text-sm *:wrap-anywhere [&>p]:first:mt-0", className)}>
      {content}
    </MarkdownJSX>
  );
}

export function BulletinDialog({
  bulletin,
  open,
  onOpenChange,
  onDismiss,
  onExited,
}: {
  bulletin: ResolvedBulletin | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDismiss?: (bulletin: ResolvedBulletin) => void
  onExited?: () => void
}) {
  const handleOpenChange = (nextOpen: boolean) => {
    if(!nextOpen && bulletin) {
      onDismiss?.(bulletin);
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open && bulletin !== null} onOpenChange={handleOpenChange}>
      {bulletin && (
        <DialogContent className="sm:max-w-lg" onExited={onExited}>
          <DialogHeader className="gap-2.5 text-left">
            <DialogTitle className="leading-snug">
              <LevelIcon level={bulletin.level}/>
              {bulletin.title}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-72 pr-1 overflow-y-auto text-foreground o-scrollbar">
            <BulletinMarkdown
              content={bulletin.content}
              onNavigateInternal={() => handleOpenChange(false)}/>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            {bulletin.actions.map((action, index) => {
              const isExternal = isExternalBulletinUrl(action.url);
              return (
                <Button
                  key={`${action.url}-${index}`}
                  variant={index === 0 ? "default" : "outline"}
                  size="sm"
                  className="cursor-pointer"
                  asChild>
                  {
                    isExternal
                    ? (
                      <a
                        href={action.url}
                        target="_blank"
                        rel="noopener noreferrer">
                        {action.label}
                        <SquareArrowOutUpRight className="!size-3"/>
                      </a>
                    )
                    : (
                      <Link
                        href={action.url}
                        onNavigate={() => handleOpenChange(false)}>
                        {action.label}
                      </Link>
                    )
                  }
                </Button>
              );
            })}
            <DialogClose asChild>
              <Button
                variant={bulletin.actions.length > 0 ? "outline" : "default"}
                size="sm"
                className="min-sm:ml-auto cursor-pointer">
                {$("bulletin.dismiss")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
