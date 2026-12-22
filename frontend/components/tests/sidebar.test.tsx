import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarContent, SidebarMenuButton, SidebarProvider } from "../ui/sidebar";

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

function sidebar({ extra = false, monitor = "enabled", active = "dashboard" } = {}) {
  return (
    <SidebarProvider>
      <SidebarContent animatedHighlight>
        <SidebarMenuButton isActive={active === "dashboard"}>Dashboard</SidebarMenuButton>
        {extra && <SidebarMenuButton data-top="36">Map</SidebarMenuButton>}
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

  it.each(["disabled", "removed"])("returns to the active row when the pressed row is %s", async (monitor) => {
    const { highlight, rerender } = pressMonitor();
    rerender(sidebar({ monitor }));
    await waitFor(() => expect(highlight).toHaveStyle({ transform: "translateY(0px)" }));
  });
});
