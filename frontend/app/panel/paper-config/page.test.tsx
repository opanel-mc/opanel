import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VersionContext } from "@/contexts/api-context";
import { changeSettings } from "@/lib/settings";
import { stringToBase64 } from "@/lib/utils";
import { createMockVersionContext } from "@/test/contexts-helper";
import { renderWithSWR } from "@/test/swr-helper";
import PaperConfig from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  sendPostRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/components/restart-alert", () => ({ toastRestartAlert: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));

it("keeps a new file's draft when a save of the same text in another file finishes", async () => {
  const user = userEvent.setup();
  const save = Promise.withResolvers<void>();
  api.sendGetRequest.mockResolvedValue({ bukkit: stringToBase64("a"), spigot: stringToBase64("b") });
  api.sendPostRequest.mockReturnValue(save.promise);
  changeSettings("state.paper-config.current-editing", "bukkit");
  renderWithSWR(
    <VersionContext value={createMockVersionContext()}>
      <PaperConfig />
    </VersionContext>
  );

  const editor = await screen.findByDisplayValue("a");
  await user.clear(editor);
  await user.type(editor, "new");
  await user.keyboard("{Control>}s{/Control}");
  expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(
    "/api/control/paper-config?target=bukkit",
    stringToBase64("new")
  );

  await user.click(screen.getByText("spigot.yml"));
  expect(editor).toHaveValue("b");
  await user.clear(editor);
  await user.type(editor, "new");
  await act(async () => save.resolve());
  expect(editor).toHaveValue("new");
  expect(screen.getByText("[paper-config.editor.status-bar.edited]")).toBeInTheDocument();

  await user.click(screen.getByText("bukkit.yml"));
  expect(editor).toHaveValue("new");
  expect(screen.getByText("[paper-config.editor.status-bar.saved]")).toBeInTheDocument();
});
