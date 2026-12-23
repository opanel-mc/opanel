import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon, MoreHorizontalIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

function Pagination({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center", className)}
      {...props}
    />
  )
}

function PaginationContent({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn("flex items-center gap-1 max-md:gap-0", className)}
      {...props}
    />
  )
}

function PaginationItem({ ...props }: React.ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />
}

function PaginationLink({
  className,
  isActive,
  onClick,
  tabIndex,
  size = "icon",
  ...props
}: React.ComponentProps<typeof Button> & { isActive?: boolean }) {
  return (
    <Button
      type="button"
      data-slot="pagination-link"
      aria-current={isActive ? "page" : undefined}
      onClick={isActive ? undefined : onClick}
      tabIndex={isActive ? -1 : tabIndex}
      variant={isActive ? null : "ghost"}
      size={size}
      className={cn(
        "max-md:size-8",
        isActive
          ? "pointer-events-none bg-highlight-primary text-highlight-primary-foreground"
          : "cursor-pointer",
        className
      )}
      {...props}
    />
  )
}

type PaginationDirectionProps = React.ComponentProps<typeof PaginationLink> & {
  text: string
}

function PaginationPrevious({ text, className, ...props }: PaginationDirectionProps) {
  return (
    <PaginationLink
      aria-label={text}
      size="default"
      className={cn("gap-1 px-2.5 max-md:p-0", className)}
      {...props}
    >
      <ChevronLeftIcon />
      <span className="max-md:hidden">{text}</span>
    </PaginationLink>
  )
}

function PaginationNext({ text, className, ...props }: PaginationDirectionProps) {
  return (
    <PaginationLink
      aria-label={text}
      size="default"
      className={cn("gap-1 px-2.5 max-md:p-0", className)}
      {...props}
    >
      <span className="max-md:hidden">{text}</span>
      <ChevronRightIcon />
    </PaginationLink>
  )
}

function PaginationEllipsis({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn("flex size-9 items-center justify-center max-md:size-8", className)}
      {...props}
    >
      <MoreHorizontalIcon className="size-4" />
    </span>
  )
}

export {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
}
