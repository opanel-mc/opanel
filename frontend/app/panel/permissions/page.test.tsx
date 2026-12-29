import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VersionContext } from "@/contexts/api-context";
import { createMockVersionContext } from "@/test/contexts-helper";
import { renderWithSWR } from "@/test/swr-helper";
import PermissionGroups from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/permissions",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() })
}));

globalThis.ResizeObserver = globalThis.ResizeObserver ?? class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

it("keeps the selected group when the previous request finishes and refreshes its details", async () => {
  const user = userEvent.setup();
  const pending = Promise.withResolvers<void>();
  let weight = 1;
  api.sendGetRequest.mockImplementation(async (path: string) => {
    if(path === "/api/luckperms/groups") return { groups: [{ name: "default" }, { name: "staff" }] };
    const name = path.split("/").at(-1);
    if(name === "default") await pending.promise;
    const group = {
      name,
      weight,
      nodes: [],
      inheritedNodes: [],
      inheritedGroups: [],
      contexts: {}
    };
    return { group };
  });

  renderWithSWR(
    <VersionContext value={createMockVersionContext({ luckPerms: true })}>
      <PermissionGroups />
    </VersionContext>
  );
  const staff = await screen.findByRole("button", { name: "staff" });
  expect(api.sendGetRequest).toHaveBeenCalledWith("/api/luckperms/groups/default");
  await user.click(staff);
  expect(await screen.findByRole("heading", { name: "staff" })).toBeInTheDocument();
  await act(async () => pending.resolve());
  expect(screen.getByRole("heading", { name: "staff" })).toBeInTheDocument();

  weight = 2;
  api.sendGetRequest.mockClear();
  await user.click(screen.getByRole("button", { name: "[permissions.action.refresh]" }));
  expect(await screen.findByText("[permissions.groups.weight] 2")).toBeInTheDocument();
  expect(api.sendGetRequest).toHaveBeenCalledWith("/api/luckperms/groups");
  expect(api.sendGetRequest).not.toHaveBeenCalledWith("/api/luckperms/groups/default");
});
