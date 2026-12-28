import {
  cleanup, 
  fireEvent, 
  render, 
  screen, 
  waitFor 
} from "@testing-library/react";
import {
  afterEach, 
  beforeEach, 
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";
import { AppSidebar } from "../app-sidebar";
import { SidebarContent, SidebarMenuButton, SidebarProvider } from "../ui/sidebar";
import { VersionContext } from "@/contexts/api-context";
import { createMockVersionContext } from "@/test/contexts-helper";

afterEach(() => cleanup());

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {}
  }));
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    return new DOMRect(0, Number(this.dataset.top ?? 0), 200, 32);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shows the permissions page only when LuckPerms is available", () => {
  const appSidebar = (luckPerms: boolean) => (
    <SidebarProvider>
      <VersionContext value={createMockVersionContext({ luckPerms })}>
        <AppSidebar />
      </VersionContext>
    </SidebarProvider>
  );
  const { rerender } = render(appSidebar(false));
  expect(screen.queryByText("[sidebar.management.permissions]")).not.toBeInTheDocument();

  rerender(appSidebar(true));
  expect(screen.getByText("[sidebar.management.permissions]").closest("a")).toHaveAttribute("href", "/panel/permissions");
});

it("shows the economy page in the server group only when an economy is available", () => {
  const appSidebar = (economy: boolean) => (
    <SidebarProvider>
      <VersionContext value={createMockVersionContext({ economy })}>
        <AppSidebar />
      </VersionContext>
    </SidebarProvider>
  );
  const { rerender } = render(appSidebar(false));
  expect(screen.queryByText("[sidebar.server.economy]")).not.toBeInTheDocument();

  rerender(appSidebar(true));
  const link = screen.getByText("[sidebar.server.economy]").closest("a");
  expect(link).toHaveAttribute("href", "/panel/economy");
  expect(link?.closest('[data-slot="sidebar-group"]')).toHaveTextContent("[sidebar.server]");
});

function sidebar({ extra = false, monitor = "enabled", active = "dashboard" } = {}) {
  return (
    <SidebarProvider>
      <SidebarContent animatedHighlight pathname={`/panel/${active}`}>
        <SidebarMenuButton isActive={active === "dashboard"}>Dashboard</SidebarMenuButton>
        {extra && <SidebarMenuButton data-top="36" isActive={active === "map"}>Map</SidebarMenuButton>}
        {monitor !== "removed" && (
          <SidebarMenuButton data-top={extra ? 72 : 36} disabled={monitor === "disabled"}>
            <span>Monitor</span>
          </SidebarMenuButton>
        )}
        <SidebarMenuButton data-top="108" isActive={active === "players"}>Players</SidebarMenuButton>
      </SidebarContent>
    </SidebarProvider>
  );
}

function pressMonitor() {
  const { container, rerender } = render(sidebar());
  const highlight = container.querySelector('[data-slot="sidebar-menu-highlight"]');
  const monitor = screen.getByText("Monitor");
  fireEvent.pointerDown(monitor, { button: 0 });
  expect(highlight).toHaveStyle({ transform: "translateY(36px)" });
  return { highlight, monitor, rerender };
}

describe("sidebar highlight", () => {
  it.each(["ctrlKey", "metaKey"])("restores the active row when %s is pressed after pointerdown", (key) => {
    const { highlight, monitor } = pressMonitor();
    fireEvent.click(monitor, { [key]: true });
    expect(highlight).toHaveStyle({ transform: "translateY(0px)" });
  });

  it("tracks the pressed row as other rows load until the active route changes", async () => {
    const { highlight, monitor, rerender } = pressMonitor();
    fireEvent.click(monitor);
    rerender(sidebar({ extra: true }));
    await waitFor(() => expect(highlight).toHaveStyle({ transform: "translateY(72px)" }));

    rerender(sidebar({ extra: true, active: "players" }));
    await waitFor(() => expect(highlight).toHaveStyle({ transform: "translateY(108px)" }));
  });

  it("keeps the pressed row highlighted when the current route's row mounts late", async () => {
    const { container, rerender } = render(sidebar({ active: "map" }));
    const highlight = container.querySelector('[data-slot="sidebar-menu-highlight"]');
    const dashboard = screen.getByText("Dashboard");
    expect(highlight).not.toBeVisible();

    fireEvent.pointerDown(dashboard, { button: 0 });
    rerender(sidebar({ active: "map", extra: true }));
    await Promise.resolve();
    expect(highlight).toHaveStyle({ transform: "translateY(0px)" });

    fireEvent.click(dashboard, { ctrlKey: true });
    expect(highlight).toHaveStyle({ transform: "translateY(36px)" });
  });

  it("highlights the current route when its row mounts without a pending press", async () => {
    const { container, rerender } = render(sidebar({ active: "map" }));
    const highlight = container.querySelector('[data-slot="sidebar-menu-highlight"]');
    rerender(sidebar({ active: "map", extra: true }));
    await waitFor(() => expect(highlight).toHaveStyle({ transform: "translateY(36px)" }));
  });

  it("clears a pending press when the pathname changes between routes with no mounted row", async () => {
    const { container, rerender } = render(sidebar({ active: "map" }));
    const highlight = container.querySelector('[data-slot="sidebar-menu-highlight"]');
    fireEvent.pointerDown(screen.getByText("Dashboard"), { button: 0 });
    expect(highlight).toBeVisible();

    rerender(sidebar({ active: "settings" }));
    await waitFor(() => expect(highlight).not.toBeVisible());
  });

  it.each(["disabled", "removed"])("returns to the active row when the pressed row is %s", async (monitor) => {
    const { highlight, rerender } = pressMonitor();
    rerender(sidebar({ monitor }));
    await waitFor(() => expect(highlight).toHaveStyle({ transform: "translateY(0px)" }));
  });
});
