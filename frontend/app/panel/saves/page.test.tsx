import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import {
  act,
  cleanup,
  screen,
  waitFor
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Difficulty, GameMode, type Save, type SavesResponse } from "@/lib/types";
import { stringToBase64 } from "@/lib/utils";
import { renderWithSWR } from "@/test/swr-helper";
import Saves from "./page";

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

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
HTMLElement.prototype.hasPointerCapture ??= () => false;
HTMLElement.prototype.scrollIntoView ??= vi.fn();

const world: Save = {
  name: "world",
  displayName: stringToBase64("World"),
  path: "world",
  size: 1024,
  isPrimaryWorld: true,
  isSelected: true,
  defaultGameMode: GameMode.SURVIVAL,
  difficulty: Difficulty.EASY,
  isDifficultyLocked: false,
  isHardcore: false,
  datapacks: { vanilla: true, "file/example": false }
};

async function reopenSaves() {
  const load = Promise.withResolvers<SavesResponse>();
  api.sendGetRequest.mockReset().mockResolvedValueOnce({ saves: [world] }).mockReturnValue(load.promise);
  const { rerender } = renderWithSWR(<Saves />);
  await screen.findByTitle("[saves.list.item.edit]");
  rerender(<></>);
  rerender(<Saves />);
  await waitFor(() => expect(api.sendGetRequest).toHaveBeenCalledTimes(2));
  return load;
}

it("keeps cached saves read-only if the refresh fails", async () => {
  const load = await reopenSaves();
  const edit = screen.getByTitle("[saves.list.item.edit]");
  expect(edit).toBeDisabled();
  await act(async () => load.reject({ status: 500 }));
  expect(edit).toBeDisabled();
});

it("uses the latest difficulty when renaming a world and updates its datapack switches", async () => {
  const user = userEvent.setup();
  const load = await reopenSaves();
  const edit = screen.getByTitle("[saves.list.item.edit]");
  expect(edit).toBeDisabled();
  await user.click(screen.getByTitle("[saves.list.item.datapacks]"));
  expect(screen.getAllByRole("switch")[0]).not.toBeChecked();
  const updated = { ...world, difficulty: Difficulty.HARD, datapacks: { vanilla: true, "file/example": true } };
  await act(async () => load.resolve({ saves: [updated] }));
  expect(screen.getAllByRole("switch")[0]).toBeChecked();
  await user.click(screen.getByText("[dialog.close]"));
  await user.click(edit);
  const name = await screen.findByDisplayValue("World");
  await user.clear(name);
  await user.type(name, "Renamed");
  await user.click(screen.getByText("[dialog.save]"));
  expect(api.sendPostRequest).toHaveBeenCalledWith("/api/saves/world", expect.objectContaining({
    displayName: stringToBase64("Renamed"),
    difficulty: Difficulty.HARD
  }));
});
