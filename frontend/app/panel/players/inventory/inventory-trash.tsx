"use client";

import type { KeyboardEvent } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function InventoryTrash({
  canDelete,
  onDelete,
  className
}: {
  canDelete: boolean
  onDelete: () => void
  className?: string
}) {
  const deleteHeldItem = () => {
    if(!canDelete) return;

    onDelete();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if(e.key !== "Enter" && e.key !== " ") return;

    e.preventDefault();
    deleteHeldItem();
  };

  return (
    <div
      data-slot="inventory-trash"
      role="button"
      className={cn(
        "h-10 max-md:h-8 aspect-square p-1 select-none",
        "rounded-sm flex justify-center border items-center",
        "border-red-200 bg-red-100/70 text-red-600",
        "dark:border-red-950 dark:bg-red-950/60 dark:text-red-400",
        canDelete && "hover:bg-red-200 dark:hover:bg-red-950",
        className
      )}
      onClick={deleteHeldItem}
      onKeyDown={handleKeyDown}>
      <Trash2 className="size-4 max-md:size-3"/>
    </div>
  );
}
