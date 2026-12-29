import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import OIDCConfiguration from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  sendPostRequest: vi.fn(),
  sendDeleteRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));

it("keeps confirmed OIDC membership changes when the list cannot be refreshed", async () => {
  const user = userEvent.setup();
  api.sendGetRequest.mockResolvedValueOnce({ enabled: true })
    .mockResolvedValueOnce({ allowedUserIds: ["Alex", "Steve"] })
    .mockRejectedValue({ status: 500 });
  api.sendDeleteRequest.mockResolvedValueOnce({ allowedUserIds: ["Steve"] });
  api.sendPostRequest.mockResolvedValueOnce({ allowedUserIds: ["Steve", "Robin"] });
  renderWithSWR(<OIDCConfiguration />);

  const member = await screen.findByText("Alex");
  await user.click(within(member.parentElement!).getByRole("button"));
  expect(api.sendDeleteRequest).toHaveBeenCalledWith("/api/auth/oidc/allowed-users", { userId: "Alex" });
  await waitFor(() => expect(api.toastError).toHaveBeenCalledOnce());
  expect(screen.queryByText("Alex")).not.toBeInTheDocument();

  await user.type(screen.getByRole("textbox"), " Robin ");
  await user.click(screen.getByText("[oidc.add]"));
  expect(api.sendPostRequest).toHaveBeenCalledWith("/api/auth/oidc/allowed-users", { userId: "Robin" });
  await waitFor(() => expect(api.toastError).toHaveBeenCalledTimes(2));
  expect(screen.getByText("Steve")).toBeVisible();
  expect(screen.getByText("Robin")).toBeVisible();
  expect(screen.queryByText("Alex")).not.toBeInTheDocument();
});
