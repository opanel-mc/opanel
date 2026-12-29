import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import {
  act,
  cleanup,
  screen,
  waitFor
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import Gamerules from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  sendPostRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/gamerules",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() })
}));

globalThis.ResizeObserver = globalThis.ResizeObserver ?? class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
HTMLElement.prototype.hasPointerCapture ??= () => false;
HTMLElement.prototype.scrollIntoView ??= vi.fn();

it("keeps loads, saves and resets scoped to the selected dimension", async () => {
  const user = userEvent.setup();
  const overworld = Promise.withResolvers<void>();
  let speed = 3;
  api.sendGetRequest.mockImplementation(async (path: string) => {
    if(path === "/api/gamerules/overworld") {
      await overworld.promise;
      return { gamerules: { randomTickSpeed: 1 } };
    }
    return { gamerules: { randomTickSpeed: speed } };
  });
  renderWithSWR(<Gamerules />);

  await user.click(screen.getByRole("combobox"));
  await user.click(await screen.findByRole("option", { name: "[gamerules.dimension.nether]" }));
  const input = await screen.findByRole("spinbutton");
  expect(input).toHaveValue(3);
  await act(async () => overworld.resolve());
  expect(input).toHaveValue(3);

  await user.clear(input);
  await user.type(input, "7");
  speed = 7;
  const save = screen.getByRole("button", { name: "[dialog.save]" });
  await user.click(save);
  await waitFor(() => expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(
    "/api/gamerules/nether",
    { gamerules: { randomTickSpeed: 7 } }
  ));
  await waitFor(() => expect(save).toBeDisabled());

  await user.clear(input);
  await user.type(input, "12");
  speed = 9;
  await user.click(screen.getByRole("button", { name: "[gamerules.reset]" }));
  await waitFor(() => expect(input).toHaveValue(9));
  expect(save).toBeDisabled();
  expect(api.sendGetRequest).toHaveBeenLastCalledWith("/api/gamerules/nether");
  expect(api.sendPostRequest).toHaveBeenCalledOnce();
});

it("initializes a cached dimension independently while the saved dimension is reloading", async () => {
  const user = userEvent.setup();
  const reload = Promise.withResolvers<void>();
  const switchTo = async (dimension: string) => {
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: `[gamerules.dimension.${dimension}]` }));
    await waitFor(() => expect(screen.getByRole("spinbutton")).toBeEnabled());
  };
  api.sendPostRequest.mockClear();
  api.sendGetRequest.mockImplementation(async (path: string) => {
    if(
      path === "/api/gamerules/overworld"
      && api.sendPostRequest.mock.calls.length
    ) {
      await reload.promise;
      return { gamerules: { randomTickSpeed: 7, keepInventory: false } };
    }
    return { gamerules: { randomTickSpeed: 3, keepInventory: false } };
  });
  renderWithSWR(<Gamerules />);
  await screen.findByRole("spinbutton");
  await switchTo("nether");
  await switchTo("overworld");
  const input = screen.getByRole("spinbutton");
  await user.clear(input);
  await user.type(input, "7");
  await user.click(screen.getByText("[dialog.save]"));
  await waitFor(() => expect(input).toBeDisabled());

  await switchTo("nether");
  expect(screen.getByRole("spinbutton")).toHaveValue(3);
  await user.click(screen.getByRole("switch"));
  await user.click(screen.getByText("[dialog.save]"));
  expect(api.sendPostRequest).toHaveBeenLastCalledWith(
    "/api/gamerules/nether",
    { gamerules: { randomTickSpeed: 3, keepInventory: true } }
  );
  await act(async () => reload.resolve());
});
