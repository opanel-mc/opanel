import type { ReactNode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VersionRetryContext } from "@/contexts/api-context";
import { emitter } from "@/lib/emitter";
import { LoadingBar } from "@/components/loading-bar";
import Dashboard from "./page";

const { pathnameRef, sendGetRequestMock } = vi.hoisted(() => ({
  pathnameRef: { current: "/" },
  sendGetRequestMock: vi.fn()
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current
}));

vi.mock("@/lib/api", () => ({
  sendGetRequest: sendGetRequestMock,
  toastError: vi.fn()
}));

vi.mock("@/hooks/use-monitor", () => ({
  useMonitor: () => undefined
}));

vi.mock("@/app/panel/sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));

vi.mock("./info-card", () => ({ InfoCard: () => null }));
vi.mock("./time-card", () => ({ TimeCard: () => null }));
vi.mock("./players-card", () => ({ PlayersCard: () => null }));
vi.mock("./monitor-card", () => ({ MonitorCard: () => null }));
vi.mock("./terminal-card", () => ({ TerminalCard: () => null }));
vi.mock("./tps-card", () => ({ TPSCard: () => null }));
vi.mock("./system-card", () => ({ SystemCard: () => null }));

vi.mock("@/components/ui/skeleton", () => ({
  Skeleton: () => <div />
}));

vi.mock("@/components/ui/empty", () => ({
  Empty: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  EmptyContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  EmptyDescription: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  EmptyHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  EmptyMedia: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  EmptyTitle: ({ children }: { children: ReactNode }) => <div>{children}</div>
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({ children, ...props }: React.ComponentProps<"button">) => <button {...props}>{children}</button>
}));

vi.mock("@/components/i18n-text", () => ({
  Text: () => null
}));

beforeEach(() => {
  pathnameRef.current = "/";
  sendGetRequestMock.mockReset().mockImplementation(() => new Promise(() => {}));
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  emitter.removeAllListeners("refresh-data");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("finishes a pending navigation when the dashboard mounts after version loading failed", () => {
  const retryVersion = vi.fn();
  const emitSpy = vi.spyOn(emitter, "emit");
  const { container, rerender } = render(<LoadingBar />);
  const loadingBar = container.firstElementChild as HTMLDivElement;

  act(() => {
    pathnameRef.current = "/panel/dashboard";
    rerender(
      <>
        <LoadingBar />
        <VersionRetryContext.Provider value={retryVersion}>
          <Dashboard />
        </VersionRetryContext.Provider>
      </>
    );
  });

  expect(loadingBar).toHaveStyle({ width: "100%" });
  expect(loadingBar).toHaveClass("opacity-100");
  expect(emitSpy).toHaveBeenCalledWith("loading-done");
  expect(emitSpy.mock.calls.filter(([event]) => event === "loading-done")).toHaveLength(1);

  act(() => {
    vi.advanceTimersByTime(300);
  });

  expect(loadingBar).toHaveClass("opacity-0");
});
