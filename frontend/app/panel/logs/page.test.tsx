import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import Logs from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  sendDeleteRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/logs",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() })
}));

it("refreshes the log list when the selected archive is already gone", async () => {
  const archive = "2026-01-01-1.log.gz";
  const user = userEvent.setup();
  api.sendGetRequest.mockResolvedValueOnce({ logs: [archive] }).mockResolvedValueOnce({ logs: [] });
  api.sendDeleteRequest.mockRejectedValueOnce({ status: 404 });
  renderWithSWR(<Logs />);
  await user.click(await screen.findByTitle("[logs.action.delete]"));
  expect(api.sendDeleteRequest).toHaveBeenCalledExactlyOnceWith(`/api/logs/${archive}`);
  expect(api.toastError).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByTitle(archive)).not.toBeInTheDocument());
  expect(api.sendGetRequest).toHaveBeenCalledTimes(2);
});
