"use client";

import {
  useEffect, 
  useId, 
  useMemo, 
  useRef, 
  useState 
} from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  type ColumnDef,
  type Header,
  type SortingState,
  type TableOptions,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious
} from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIsMobile } from "@/hooks/use-mobile";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const defaultVisibility: VisibilityState = {};

type ColumnSize = {
  width: number
  minWidth: number
};

function measureColumns(table: HTMLTableElement): ColumnSize[] {
  const cells = Array.from(table.tHead!.rows[0].cells);
  const widths = cells.map((cell) => cell.getBoundingClientRect().width);

  // At max-content the browser measures the widest cell in each column, including padding and borders.
  table.style.width = "max-content";
  const sizes = cells.map((cell, index) => ({
    width: widths[index],
    minWidth: Math.min(widths[index], Math.ceil(cell.getBoundingClientRect().width) + 8)
  }));
  table.style.removeProperty("width");
  return sizes;
}

function fitColumns(sizes: ColumnSize[], containerWidth: number) {
  const totalWidth = sizes.reduce((sum, column) => sum + column.width, 0);
  if(!containerWidth || containerWidth === totalWidth) return sizes;

  // Scale only the space above each column's content minimum, using the last manual layout.
  const minWidth = sizes.reduce((sum, column) => sum + column.minWidth, 0);
  if(containerWidth <= minWidth || totalWidth <= minWidth) return undefined;

  const scale = (containerWidth - minWidth) / (totalWidth - minWidth);
  return sizes.map((column) => ({
    ...column,
    width: column.minWidth + (column.width - column.minWidth) * scale
  }));
}

function ColumnDivider({
  index,
  labelId,
  sizes,
  onResize
}: {
  index: number
  labelId: string
  sizes?: ColumnSize[]
  onResize: (sizes?: ColumnSize[]) => void
}) {
  const drag = useRef<{ x: number, sizes: ColumnSize[] } | null>(null);
  const current = sizes?.[index];
  const next = sizes?.[index + 1];

  const resize = (initial: ColumnSize[], offset: number) => {
    const left = initial[index];
    const right = initial[index + 1];
    const delta = Math.max(left.minWidth - left.width, Math.min(offset, right.width - right.minWidth));
    if(left.width + delta === (current ?? left).width) return;

    const updated = [...initial];
    updated[index] = { ...left, width: left.width + delta };
    updated[index + 1] = { ...right, width: right.width - delta };
    onResize(updated);
  };

  // The header's flex layout anchors the divider horizontally. The positioned table gives it the full row span.
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-labelledby={labelId}
      aria-valuenow={current && Math.round(current.width)}
      aria-valuemin={current && Math.round(current.minWidth)}
      aria-valuemax={current && next && Math.round(current.width + next.width - next.minWidth)}
      tabIndex={0}
      className={cn(
        "absolute inset-y-0 w-2 flex justify-center translate-x-1/2 touch-none z-1 cursor-ew-resize select-none",
        "after:w-0.5 after:transition-colors motion-reduce:after:transition-none after:duration-150",
        "hover:after:bg-foreground active:after:bg-foreground focus-visible:after:bg-foreground"
      )}
      onPointerDown={(e) => {
        if(e.button !== 0 || drag.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          x: e.clientX,
          sizes: sizes ?? measureColumns(e.currentTarget.closest("table")!)
        };
      }}
      onPointerMove={(e) => {
        if(!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        resize(drag.current.sizes, e.clientX - drag.current.x);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={() => onResize()}
      onKeyDown={(e) => {
        if(e.key === "Enter") return onResize();
        if(e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        resize(sizes ?? measureColumns(e.currentTarget.closest("table")!), e.key === "ArrowLeft" ? -10 : 10);
      }}/>
  );
}

function getPageNumbers(page: number, count: number, compact: boolean) {
  const edgeCount = compact ? 3 : 5;
  const range = (start: number, length: number) => Array.from({ length }, (_, i) => start + i);
  if(count <= edgeCount + 2) return range(1, count);
  if(page < edgeCount) return [...range(1, edgeCount), null, count];
  if(page > count - edgeCount + 1) return [1, null, ...range(count - edgeCount + 1, edgeCount)];

  const middle = compact ? [page] : [page - 1, page, page + 1];
  return [1, null, ...middle, null, count];
}

function DataTableHead<D>({
  header,
  sizes,
  onResize,
  onSort
}: {
  header: Header<D, unknown>
  sizes?: ColumnSize[]
  onResize: (sizes?: ColumnSize[]) => void
  onSort: () => void
}) {
  const labelId = useId();
  const context = header.getContext();
  const { column } = context;
  const nextColumn = header.headerGroup.headers[header.index + 1]?.column;
  const label = header.isPlaceholder ? null : flexRender(column.columnDef.header, context);
  const sorted = column.getIsSorted();
  const SortIcon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  
  return (
    <TableHead
      colSpan={header.colSpan}
      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
      className="px-0 border-r border-b last:border-r-0">
      <div className="h-full flex justify-end items-center">
        {
          column.getCanSort()
          ? (
            <button
              type="button"
              id={labelId}
              className={cn(
                "w-full h-full px-2 flex items-center gap-1.5 text-left cursor-pointer select-none group/sort",
                "has-[.text-center]:justify-center"
              )}
              onClick={(e) => {
                column.getToggleSortingHandler()?.(e);
                onSort();
              }}>
              <span className="truncate">{label}</span>
              <SortIcon
                aria-hidden
                className={cn("size-3.5 shrink-0", !sorted && "text-muted-foreground/60 group-hover/sort:text-foreground")}/>
            </button>
          )
          : <span id={labelId} className="w-full px-2">{label}</span>
        }
        {(column.getCanResize() && nextColumn?.getCanResize()) && (
          <ColumnDivider index={header.index} labelId={labelId} sizes={sizes} onResize={onResize}/>
        )}
      </div>
    </TableHead>
  );
}

export function DataTable<D, V>({
  columns,
  data,
  getRowId,
  initialSorting,
  pagination = false,
  paginationQueryKey,
  columnVisibility = defaultVisibility,
  fallbackMessage = $("table.empty"),
  className
}: {
  columns: ColumnDef<D, V>[]
  data: D[]
  getRowId?: TableOptions<D>["getRowId"]
  initialSorting?: SortingState
  pagination?: boolean
  paginationQueryKey?: string
  columnVisibility?: VisibilityState
  fallbackMessage?: string
  className?: string
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const isMobile = useIsMobile();
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [manualSizes, setManualSizes] = useState<ColumnSize[]>();
  const hasManualSizes = !!manualSizes;
  const columnSizes = manualSizes && fitColumns(manualSizes, containerWidth);
  const [paginationState, setPaginationState] = useState({ pageIndex: 0, pageSize: 20 });
  const table = useReactTable({
    columns,
    data,
    getRowId,
    initialState: { sorting: initialSorting ?? [] },
    defaultColumn: { enableSorting: false, sortUndefined: "last" },
    enableColumnResizing: data.length > 0,
    enableMultiSort: false,
    sortDescFirst: false,
    autoResetPageIndex: !(pagination && paginationQueryKey),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: pagination ? getPaginationRowModel() : undefined,
    onPaginationChange: setPaginationState,
    state: {
      pagination: paginationState,
      columnVisibility
    }
  });
  const visibleColumns = table.getVisibleLeafColumns();
  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const { pageIndex } = paginationState;
  const sortedColumnId = table.getState().sorting[0]?.id;

  useEffect(() => {
    if(sortedColumnId && columnVisibility[sortedColumnId] === false) table.resetSorting();
  }, [columnVisibility, sortedColumnId, table]);

  useEffect(() => {
    setManualSizes(undefined);
  }, [visibleColumns]);

  useEffect(() => {
    if(!hasManualSizes) {
      setContainerWidth(0);
      return;
    }

    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(containerRef.current!);
    return () => observer.disconnect();
  }, [hasManualSizes]);

  const updateQueryPage = (pageIndex: number) => {
    if(!pagination || !paginationQueryKey) return;

    const nextPage = String(pageIndex + 1);
    if(searchParams.get(paginationQueryKey) === nextPage) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set(paginationQueryKey, nextPage);
    const queryString = params.toString();

    replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
  };

  const setPageWithQuery = (pageIndex: number) => {
    if(pageIndex !== table.getState().pagination.pageIndex) table.setPageIndex(pageIndex);
    updateQueryPage(pageIndex);
  };

  useEffect(() => {
    if(!pagination || !paginationQueryKey) return;

    const rawPage = searchParams.get(paginationQueryKey);
    const maxPageIndex = Math.max(Math.ceil(data.length / paginationState.pageSize) - 1, 0);
    const page = Number(rawPage);
    const targetPageIndex = (
      rawPage && Number.isInteger(page) && page >= 1 && page - 1 <= maxPageIndex
      ? page - 1
      : 0
    );

    setPaginationState((prev) => {
      if(prev.pageIndex === targetPageIndex) return prev;
      return { ...prev, pageIndex: targetPageIndex };
    });
  }, [data.length, pagination, paginationQueryKey, paginationState.pageSize, searchParams]);

  // Column widths are applied by colgroup, so dragging doesn't need to render every cell.
  const body = useMemo(() => (
    <TableBody className="[&_tr:not(:last-child)>td]:border-b">
      {
        rows.length
        ? (
          rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className="border-r last:border-r-0 truncate">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))
        )
        : (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={visibleColumns.length} className="h-24 text-center text-muted-foreground">
              {fallbackMessage}
            </TableCell>
          </TableRow>
        )
      }
    </TableBody>
  ), [rows, visibleColumns, fallbackMessage]);

  return (
    <div className="min-w-0 flex flex-col gap-5">
      <div ref={containerRef} className={cn("rounded-md border bg-background dark:bg-transparent", className)}>
        <Table className={cn("relative border-separate border-spacing-0", columnSizes ? "table-fixed" : "table-auto")}>
          <colgroup>
            {visibleColumns.map((column, index) => (
              <col key={column.id} style={{ width: columnSizes?.[index]?.width }}/>
            ))}
          </colgroup>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <DataTableHead
                    key={header.id}
                    header={header}
                    sizes={columnSizes}
                    onResize={setManualSizes}
                    onSort={() => setPageWithQuery(0)}/>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          {body}
        </Table>
      </div>
      {pagination && (
        <Pagination aria-label={$("table.status", pageIndex + 1, pageCount)}>
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                text={$("table.previous")}
                onClick={() => setPageWithQuery(pageIndex - 1)}
                disabled={!table.getCanPreviousPage()}/>
            </PaginationItem>
            {getPageNumbers(pageIndex + 1, pageCount, isMobile).map((page, index) => (
              <PaginationItem key={page ?? `ellipsis-${index}`}>
                {
                  page === null
                  ? <PaginationEllipsis />
                  : (
                    <PaginationLink
                      isActive={page === pageIndex + 1}
                      onClick={() => setPageWithQuery(page - 1)}>
                      {page}
                    </PaginationLink>
                  )
                }
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                text={$("table.next")}
                onClick={() => setPageWithQuery(pageIndex + 1)}
                disabled={!table.getCanNextPage()}/>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  );
}
