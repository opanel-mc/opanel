import type { ColumnDef } from "@tanstack/react-table";
import {
  act, 
  cleanup, 
  fireEvent, 
  render, 
  waitFor, 
  within 
} from "@testing-library/react";
import {
  afterEach, 
  beforeEach, 
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";
import userEvent from "@testing-library/user-event";
import { PaginationLink } from "@/components/ui/pagination";
import { mockUseIsMobile } from "@/test/test-helper";
import { Alert } from "../alert";
import { DataTable } from "../data-table";

afterEach(() => cleanup());

let mockQuery = "";
const mockReplace = vi.fn((url: string) => {
  mockQuery = url.split("?")[1] ?? "";
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/panel/test",
  useRouter: () => ({ replace: mockReplace })
}));

type Row = {
  id: number
};

const columns: ColumnDef<Row, unknown>[] = [
  {
    accessorKey: "id",
    enableSorting: true,
    header: "id",
    cell: ({ row }) => row.original.id
  }
];

const columnsWithStatus: ColumnDef<Row, unknown>[] = [
  ...columns,
  {
    id: "status",
    header: "status",
    cell: () => "visible status"
  }
];

const createRows = (size: number): Row[] => (
  Array.from({ length: size }, (_, index) => ({ id: index + 1 }))
);

function mockColumnWidths(table: HTMLTableElement, widths: number[], contentWidths: number[]) {
  // jsdom has no table layout. Supply the browser's full and intrinsic column widths.
  Array.from(table.tHead!.rows[0].cells).forEach((cell, index) => {
    vi.spyOn(cell, "getBoundingClientRect").mockImplementation(() => {
      const width = table.style.width === "max-content" ? contentWidths[index] : widths[index];
      return new DOMRect(0, 0, width, 40);
    });
  });
}

describe("test data table", () => {
  let resizeContainer: (width: number) => void;

  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery = "";
    mockUseIsMobile();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: ResizeObserverCallback) {
        resizeContainer = (width) => act(() => {
          callback([{ contentRect: { width } } as ResizeObserverEntry], this as ResizeObserver);
        });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("should jump to query page after data loaded", async () => {
    mockQuery = "page=3";

    const elem = render(
      <DataTable
        columns={columns}
        data={[]}
        pagination
        paginationQueryKey="page"/>
    );

    elem.rerender(
      <DataTable
        columns={columns}
        data={createRows(65)}
        pagination
        paginationQueryKey="page"/>
    );

    await waitFor(() => {
      expect(elem.getByRole("button", { name: "3", current: "page" })).toBeInTheDocument();
      expect(elem.getByRole("cell", { name: "41" })).toBeInTheDocument();
    });
  });

  it("should keep invalid query without rewriting it", () => {
    mockQuery = "page=99";
    const elem = render(
      <DataTable
        columns={columns}
        data={createRows(25)}
        pagination
        paginationQueryKey="page"/>
    );

    expect(elem.getByRole("button", { name: "1", current: "page" })).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("should update query when user changes page", async () => {
    mockQuery = "page=1";
    const user = userEvent.setup();
    const elem = render(
      <DataTable
        columns={columns}
        data={createRows(45)}
        pagination
        paginationQueryKey="page"/>
    );

    await user.click(elem.getByText("[table.next]"));

    expect(mockReplace).toHaveBeenCalledWith("/panel/test?page=2", { scroll: false });
  });

  it("should update controlled column visibility", () => {
    const elem = render(
      <DataTable
        columns={columnsWithStatus}
        columnVisibility={{ status: false }}
        data={createRows(1)}/>
    );

    expect(elem.queryByText("status")).not.toBeInTheDocument();
    expect(elem.queryByText("visible status")).not.toBeInTheDocument();
    expect(elem.queryByRole("separator")).not.toBeInTheDocument();

    elem.rerender(
      <DataTable
        columns={columnsWithStatus}
        columnVisibility={{ status: true }}
        data={createRows(1)}/>
    );

    expect(elem.getByText("status")).toBeInTheDocument();
    expect(elem.getByText("visible status")).toBeInTheDocument();
    expect(elem.getByRole("separator")).toBeInTheDocument();
    expect(elem.getByRole("table")).toHaveClass("table-auto");
  });

  it("keeps an open alert with its row when earlier rows disappear", async () => {
    const user = userEvent.setup();
    const rows = createRows(3);
    const alertColumns: ColumnDef<Row>[] = [
      {
        accessorKey: "id",
        cell: ({ row }) => (
          <Alert title="Details" description={`Row ${row.original.id}`}>
            {row.original.id}
          </Alert>
        )
      }
    ];
    const table = (data: Row[]) => (
      <DataTable columns={alertColumns} data={data} getRowId={(row) => String(row.id)}/>
    );
    const elem = render(table(rows));
    await user.click(elem.getByRole("button", { name: "2" }));
    expect(elem.getByRole("alertdialog")).toHaveAccessibleDescription("Row 2");

    elem.rerender(table(rows.slice(1)));
    expect(elem.getByRole("alertdialog")).toHaveAccessibleDescription("Row 2");

    elem.rerender(table(rows.slice(2)));
    expect(elem.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("only makes columns with explicit sorting enabled clickable", async () => {
    const user = userEvent.setup();
    const mixedColumns: ColumnDef<Row>[] = [
      ...columns,
      { accessorKey: "id", id: "number", header: "number" },
      { accessorFn: (row) => row.id, id: "value", header: "value" }
    ];
    const elem = render(<DataTable columns={mixedColumns} data={[{ id: 2 }, { id: 1 }]}/>);

    expect(elem.getByRole("button")).toHaveAccessibleName("id");
    await user.click(elem.getByText("number"));
    await user.click(elem.getByText("value"));
    expect(elem.getAllByRole("cell")[0]).toHaveTextContent("2");
  });

  it("sorts the full result, returns to page one and restores the original order", async () => {
    mockQuery = "page=4&banned-page=2";
    const user = userEvent.setup();
    const rows = [{ id: 45 }, ...createRows(44)];
    const elem = render(
      <DataTable columns={columns} data={rows} pagination paginationQueryKey="banned-page"/>
    );
    const header = elem.getByRole("columnheader");
    const sort = within(header).getByRole("button");
    const firstCell = () => elem.getAllByRole("cell")[0];

    expect(firstCell()).toHaveTextContent("20");
    await user.click(sort);
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(firstCell()).toHaveTextContent(/^1$/);
    expect(mockReplace).toHaveBeenCalledWith("/panel/test?page=4&banned-page=1", { scroll: false });
    await user.click(sort);
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(firstCell()).toHaveTextContent("45");
    expect(elem.getAllByRole("cell")[1]).toHaveTextContent("44");
    await user.click(sort);
    expect(header).not.toHaveAttribute("aria-sort");
    expect(elem.getAllByRole("cell")[1]).toHaveTextContent(/^1$/);
  });

  it("resets the URL page when sorting after filtering has already returned to page one", async () => {
    mockQuery = "page=3";
    const user = userEvent.setup();
    const rows = createRows(45);
    const table = (data: Row[]) => (
      <DataTable columns={columns} data={data} pagination paginationQueryKey="page"/>
    );
    const elem = render(table(rows));
    expect(elem.getByRole("button", { current: "page" })).toHaveTextContent("3");

    elem.rerender(table(rows.slice(0, 5)));
    expect(elem.getByRole("button", { current: "page" })).toHaveTextContent("1");
    expect(mockReplace).not.toHaveBeenCalled();

    await user.click(elem.getByRole("button", { name: "id" }));
    expect(mockQuery).toBe("page=1");

    elem.rerender(table(rows));
    expect(elem.getByRole("button", { current: "page" })).toHaveTextContent("1");
  });

  it("restores the original order when the sorted column is hidden", async () => {
    const user = userEvent.setup();
    const data = [{ id: 2 }, { id: 1 }];
    const elem = render(<DataTable columns={columnsWithStatus} data={data}/>);
    await user.click(elem.getByRole("button", { name: "id" }));
    expect(elem.getAllByRole("cell")[0]).toHaveTextContent("1");

    elem.rerender(<DataTable columns={columnsWithStatus} data={data} columnVisibility={{ id: false }}/>);
    elem.rerender(<DataTable columns={columnsWithStatus} data={data}/>);
    expect(elem.getByRole("columnheader", { name: "id" })).not.toHaveAttribute("aria-sort");
    expect(elem.getAllByRole("cell")[0]).toHaveTextContent("2");
  });

  it("only shows resize handles when the table has data", () => {
    const elem = render(<DataTable columns={columnsWithStatus} data={[]}/>);
    expect(elem.queryByRole("separator")).not.toBeInTheDocument();

    elem.rerender(<DataTable columns={columnsWithStatus} data={createRows(1)}/>);
    expect(elem.getByRole("separator")).toBeInTheDocument();

    elem.rerender(<DataTable columns={columnsWithStatus} data={[]}/>);
    expect(elem.queryByRole("separator")).not.toBeInTheDocument();
  });

  it("disables both dividers of a non-resizable column until it is hidden", () => {
    const fixed = { id: "fixed", header: "fixed", enableResizing: false };
    const columns = [columnsWithStatus[0], fixed, columnsWithStatus[1]];
    const data = createRows(1);
    const elem = render(<DataTable columns={columns} data={data}/>);
    expect(elem.queryByRole("separator")).not.toBeInTheDocument();

    elem.rerender(<DataTable columns={columns} data={data} columnVisibility={{ fixed: false }}/>);
    expect(elem.getByRole("separator")).toHaveAccessibleName("id");
  });

  it("transfers width between adjacent columns within their content limits", () => {
    const threeColumns = [...columnsWithStatus, { id: "actions", header: "", enableResizing: false }];
    const elem = render(<DataTable columns={threeColumns} data={createRows(2)}/>);
    const table = elem.getByRole("table") as HTMLTableElement;
    mockColumnWidths(table, [250, 180, 90], [102, 76, 60]);
    const handle = elem.getByRole("separator");
    expect(handle).toHaveAccessibleName("id");
    handle.setPointerCapture = vi.fn();
    handle.hasPointerCapture = () => true;
    const widths = () => Array.from(table.querySelectorAll("col"), (column) => column.style.width);
    expect(elem.queryByRole("button", { name: "status" })).not.toBeInTheDocument();
    expect(widths()).toEqual(["", "", ""]);
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 250 });
    expect(handle.setPointerCapture).toHaveBeenCalledWith(1);
    expect(table.style.width).toBe("");
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 310 });
    expect(widths()).toEqual(["310px", "120px", "90px"]);
    expect(table).toHaveClass("w-full", "table-fixed");
    expect(table.style.width).toBe("");
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 510 });
    expect(widths()).toEqual(["346px", "84px", "90px"]);
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 40 });
    expect(widths()).toEqual(["110px", "320px", "90px"]);
    expect(table.style.width).toBe("");
    fireEvent.lostPointerCapture(handle, { pointerId: 1 });
    fireEvent.doubleClick(handle);
    expect(table).toHaveClass("table-auto");
    expect(table.style.width).toBe("");
    expect(widths()).toEqual(["", "", ""]);
    expect(elem.getAllByRole("columnheader")[0]).not.toHaveAttribute("aria-sort");
  });

  it("fits manual column widths to the container and restores them after a narrow layout", () => {
    const elem = render(<DataTable columns={columnsWithStatus} data={createRows(2)}/>);
    const table = elem.getByRole("table") as HTMLTableElement;
    mockColumnWidths(table, [240, 160], [92, 92]);
    const widths = () => Array.from(table.querySelectorAll("col"), (column) => column.style.width);
    const handle = elem.getByRole("separator");

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(widths()).toEqual(["250px", "150px"]);
    resizeContainer(600);
    expect(widths()).toEqual(["400px", "200px"]);
    resizeContainer(280);
    expect(widths()).toEqual(["160px", "120px"]);
    resizeContainer(180);
    expect(table).toHaveClass("table-auto");
    expect(widths()).toEqual(["", ""]);
    resizeContainer(400);
    expect(widths()).toEqual(["250px", "150px"]);

    resizeContainer(600);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(widths()).toEqual(["390px", "210px"]);
  });

  it("keeps automatic layout when neither column has space to give up", () => {
    const elem = render(<DataTable columns={columnsWithStatus} data={createRows(2)}/>);
    const table = elem.getByRole("table") as HTMLTableElement;
    mockColumnWidths(table, [120, 180], [120, 175]);
    const handle = elem.getByRole("separator");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(table).toHaveClass("table-auto");
    expect(table.style.width).toBe("");
  });

  it("keeps measured widths across pages until reset, then measures the new page", async () => {
    const user = userEvent.setup();
    const elem = render(<DataTable columns={columnsWithStatus} data={createRows(35)} pagination/>);
    const table = elem.getByRole("table") as HTMLTableElement;
    mockColumnWidths(table, [250, 180], [100, 80]);
    const handle = elem.getByRole("separator", { name: "id" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "260");
    await user.click(elem.getByRole("button", { name: "[table.next]" }));
    mockColumnWidths(table, [300, 130], [200, 126]);
    expect(handle).toHaveAttribute("aria-valuenow", "260");
    expect(handle).toHaveAttribute("aria-valuemin", "108");
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(table).toHaveClass("table-auto");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(handle).toHaveAttribute("aria-valuenow", "290");
    expect(handle).toHaveAttribute("aria-valuemin", "208");
    expect(handle).toHaveAttribute("aria-valuemax", "300");
  });

  it("keeps the current page highlighted without click or hover behavior", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const elem = render(<PaginationLink isActive onClick={onClick}>1</PaginationLink>);
    const button = elem.getByRole("button", { current: "page" });
    expect(button).toBeEnabled();
    expect(button).toHaveClass("pointer-events-none", "bg-highlight-primary");
    expect(button.className).not.toContain("hover:");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();

    elem.rerender(<PaginationLink onClick={onClick}>1</PaginationLink>);
    expect(button).not.toHaveClass("pointer-events-none");
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("shows the current page and both ends of a long page list", async () => {
    const user = userEvent.setup();
    const elem = render(<DataTable columns={columns} data={createRows(400)} pagination/>);
    const nav = within(elem.getByRole("navigation"));
    const pages = () => nav.getAllByRole("button").slice(1, -1).map((button) => button.textContent);
    expect(nav.getByRole("button", { name: "[table.previous]" })).toBeDisabled();
    expect(pages()).toEqual(["1", "2", "3", "4", "5", "20"]);
    await user.click(nav.getByRole("button", { name: "5" }));
    expect(pages()).toEqual(["1", "4", "5", "6", "20"]);
    expect(nav.getByRole("button", { current: "page" })).toHaveTextContent("5");
    await user.click(nav.getByRole("button", { name: "20" }));
    expect(pages()).toEqual(["1", "16", "17", "18", "19", "20"]);
    expect(nav.getByRole("button", { name: "[table.next]" })).toBeDisabled();
  });

  it("uses fewer page buttons on mobile and disables navigation for a single page", () => {
    mockUseIsMobile(true);
    mockQuery = "page=4";
    const elem = render(
      <DataTable columns={columns} data={createRows(140)} pagination paginationQueryKey="page"/>
    );
    const nav = within(elem.getByRole("navigation"));
    expect(nav.getAllByRole("button", { name: /^\d+$/ }).map((button) => button.textContent))
      .toEqual(["1", "4", "7"]);
    elem.rerender(<DataTable columns={columns} data={createRows(20)} pagination paginationQueryKey="page"/>);
    expect(nav.getByRole("button", { name: "1", current: "page" })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: "[table.previous]" })).toBeDisabled();
    expect(nav.getByRole("button", { name: "[table.next]" })).toBeDisabled();
  });
});
