"use client";

import type { ResolvedBulletin } from "@/lib/bulletin";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SquareArrowOutUpRight } from "lucide-react";
import { checkBulletins, isExternalBulletinUrl, markBulletinDismissed, sortBulletinsByPriority } from "@/lib/bulletin";
import { BulletinDialog, BulletinMarkdown } from "./bulletin-dialog";

function showBulletinToast(bulletin: ResolvedBulletin) {
  const toastId = `bulletin:${bulletin.readKey}`;
  const toastFn = (
    bulletin.level === "critical"
    ? toast.error
    : (bulletin.level === "warning" ? toast.warning : toast.info)
  );

  const dismissAndRecord = () => {
    if(bulletin.policy === "once") {
      markBulletinDismissed(bulletin.readKey);
    }
  };

  const dismissToast = () => {
    dismissAndRecord();
    toast.dismiss?.(toastId);
  };

  toastFn(bulletin.title, {
    id: toastId,
    duration: Infinity,
    closeButton: true,
    description: (
      <div className="mt-1 space-y-2">
        <BulletinMarkdown
          content={bulletin.content}
          className="text-xs"
          onNavigateInternal={dismissToast}/>
        {bulletin.actions.length > 0 && (
          <div className="pt-0.5 flex flex-wrap gap-2">
            {bulletin.actions.map((action, index) => {
              const isExternal = isExternalBulletinUrl(action.url);
              const linkClass = "inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2 hover:opacity-80";
              return (
                isExternal
                ? (
                  <a
                    key={`${action.url}-${index}`}
                    href={action.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}>
                    {action.label}
                    <SquareArrowOutUpRight className="size-3"/>
                  </a>
                )
                : (
                  <Link
                    key={`${action.url}-${index}`}
                    href={action.url}
                    className={linkClass}
                    onNavigate={dismissToast}>
                    {action.label}
                  </Link>
                )
              );
            })}
          </div>
        )}
      </div>
    ),
    onDismiss: dismissAndRecord,
  });
}

function showBulletinToasts(toastBulletins: ResolvedBulletin[]) {
  // Sonner prepends each newly added toast to index 0 (top/front for top-right),
  // so enqueue from lowest priority to highest priority so higher-priority toasts appear first.
  for(let i = toastBulletins.length - 1; i >= 0; i--) {
    showBulletinToast(toastBulletins[i]);
  }
}

export function Bulletin({ enabled }: {
  enabled: boolean
}) {
  const [modalState, setModalState] = useState<{
    queue: ResolvedBulletin[]
    open: boolean
  }>({ queue: [], open: false });
  const [pendingToasts, setPendingToasts] = useState<ResolvedBulletin[]>([]);
  const closingReadKeyRef = useRef<string | null>(null);

  const fetchBulletins = useCallback(async (isCancelled: () => boolean) => {
    try {
      const bulletins = await checkBulletins();
      if(isCancelled() || bulletins.length === 0) return;

      const ordered = sortBulletinsByPriority(bulletins);
      const toastBulletins = ordered.filter((item) => item.display === "toast");
      const modalBulletins = ordered.filter((item) => item.display === "modal");

      if(modalBulletins.length > 0) {
        // Defer toast bulletins until all modals are closed so clicking a toast never
        // triggers Radix Dialog outside-click dismissal on an open modal.
        closingReadKeyRef.current = null;
        setModalState({ queue: modalBulletins, open: true });
        setPendingToasts(toastBulletins);
      } else if(toastBulletins.length > 0) {
        showBulletinToasts(toastBulletins);
      }
    } catch {
      // Cloud bulletin check must always fail silently
    }
  }, []);

  useEffect(() => {
    if(modalState.queue.length > 0 || pendingToasts.length === 0) return;

    showBulletinToasts(pendingToasts);
    setPendingToasts([]);
  }, [modalState.queue.length, pendingToasts]);

  useEffect(() => {
    if(!enabled) return;

    let cancelled = false;
    fetchBulletins(() => cancelled);

    return () => {
      cancelled = true;
      closingReadKeyRef.current = null;
    };
  }, [enabled, fetchBulletins]);

  const currentModal = modalState.queue[0] ?? null;

  const handleDismissModal = (bulletin: ResolvedBulletin) => {
    if(!modalState.open) return;

    if(bulletin.policy === "once") {
      markBulletinDismissed(bulletin.readKey);
    }

    closingReadKeyRef.current = bulletin.readKey;
    setModalState((prev) => ({ ...prev, open: false }));
  };

  const handleModalExited = () => {
    const closingKey = closingReadKeyRef.current;
    if(!closingKey) return;
    closingReadKeyRef.current = null;

    setModalState((prev) => {
      const nextQueue = prev.queue.filter((item) => item.readKey !== closingKey);
      return {
        queue: nextQueue,
        open: nextQueue.length > 0,
      };
    });
  };

  return (
    <BulletinDialog
      bulletin={currentModal}
      open={modalState.open}
      onOpenChange={(nextOpen) => {
        if(!nextOpen && currentModal) {
          handleDismissModal(currentModal);
        }
      }}
      onExited={handleModalExited}/>
  );
}
