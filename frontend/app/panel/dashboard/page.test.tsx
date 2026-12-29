import type { ReactNode } from "react";
import { useSWRConfig } from "swr";
import {
  act,
  cleanup,
  fireEvent,
  screen
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VersionContext } from "@/contexts/api-context";
import { SERVER_INFO_KEY } from "@/hooks/use-server-info";
import { createMockVersionContext } from "@/test/contexts-helper";
import { renderWithSWR } from "@/test/swr-helper";
import Dashboard from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/hooks/use-monitor", () => ({ useMonitor: () => [] }));
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));
vi.mock("./players-card", () => ({ PlayersCard: () => null }));
vi.mock("./terminal-card", () => ({ TerminalCard: () => null }));
vi.mock("./system-card", () => ({ SystemCard: () => null }));
vi.mock("./monitor-card", () => ({ MonitorCard: () => null, MONITOR_BUFFER_SIZE: 0 }));

const info = {
  motd: "",
  port: 25565,
  whitelist: false,
  uptime: 10000,
  ingameTime: { current: 0, doDaylightCycle: true, paused: false, mspt: 50 }
};

function DashboardWithRefresh() {
  const { mutate } = useSWRConfig();

  return (
    <VersionContext value={createMockVersionContext()}>
      <Dashboard />
      <button onClick={() => mutate(SERVER_INFO_KEY)}>Refresh</button>
    </VersionContext>
  );
}

it("marks the status unknown after a failed refresh while keeping the cached info visible", async () => {
  api.sendGetRequest.mockResolvedValueOnce(info).mockRejectedValueOnce({ status: 500 });
  renderWithSWR(<DashboardWithRefresh />);
  expect(await screen.findByText("[dashboard.info.status.running]")).toBeVisible();
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByText("[dashboard.info.status.unknown]")).toBeVisible();
  expect(screen.getByText("25565")).toBeVisible();
  expect(screen.queryByText("[dashboard.info.status.running]")).not.toBeInTheDocument();
});

it("does not restart the clocks when only the whitelist changes", async () => {
  api.sendGetRequest.mockResolvedValueOnce(info).mockResolvedValueOnce({ ...info, whitelist: true });
  vi.useFakeTimers();
  try {
    await act(async () => {
      renderWithSWR(<DashboardWithRefresh />);
    });
    await act(async () => vi.advanceTimersByTimeAsync(1100));
    await act(async () => {
      fireEvent.click(screen.getByText("Refresh"));
    });
    expect(screen.getByTitle("[dashboard.info.controls.edit-whitelist]")).toBeVisible();
    expect(screen.getByText("00:00:11")).toBeVisible();
    expect(screen.getByText("06:01")).toBeVisible();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByText("00:00:12")).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});
