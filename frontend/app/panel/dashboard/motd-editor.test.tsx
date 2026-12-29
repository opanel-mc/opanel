import userEvent from "@testing-library/user-event";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import { MotdEditor } from "./motd-editor";

afterEach(() => cleanup());

it("syncs a clean MOTD, preserves edits during refresh and discards a cancelled draft", async () => {
  const user = userEvent.setup();
  const editor = (motd: string) => <MotdEditor motd={motd}>Edit</MotdEditor>;
  const { rerender } = renderWithSWR(editor("Old"));
  await user.click(screen.getByText("Edit"));
  const input = screen.getByRole("textbox");
  rerender(editor("Updated"));
  expect(input).toHaveValue("Updated");
  await user.clear(input);
  await user.type(input, "Draft");
  rerender(editor("External"));
  expect(input).toHaveValue("Draft");
  await user.click(screen.getByText("[dialog.cancel]"));
  await user.click(screen.getByText("Edit"));
  expect(screen.getByRole("textbox")).toHaveValue("External");
});
