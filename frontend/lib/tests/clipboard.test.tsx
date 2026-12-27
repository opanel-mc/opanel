import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { copyToClipboard } from "../utils";

afterEach(() => cleanup());

afterEach(() => {
  Reflect.deleteProperty(document, "execCommand");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("copies the selected text inside a sheet when the Clipboard API is unavailable", async () => {
  render(
    <Sheet open>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle>Player</SheetTitle>
        <button type="button">Copy</button>
      </SheetContent>
    </Sheet>
  );
  const button = screen.getByRole("button", { name: "Copy" });
  button.focus();
  let copied = "";
  document.execCommand = (command) => {
    const target = document.activeElement;
    if(command === "copy" && target instanceof HTMLTextAreaElement) {
      copied = target.value.slice(target.selectionStart, target.selectionEnd);
    }
    return true;
  };

  await copyToClipboard("Alex");

  expect(copied).toBe("Alex");
  expect(button).toHaveFocus();
  expect(document.querySelector("textarea")).toBeNull();
  expect(toast.success).toHaveBeenCalledWith("[common.copy.success]");
});

it("reports failure instead of copying an unrelated selection when focus is blocked", async () => {
  vi.spyOn(HTMLTextAreaElement.prototype, "focus").mockImplementation(() => {});
  document.execCommand = vi.fn(() => true);

  await copyToClipboard("Alex");

  expect(document.execCommand).not.toHaveBeenCalled();
  expect(document.querySelector("textarea")).toBeNull();
  expect(toast.error).toHaveBeenCalledWith("[common.copy.error]");
  expect(toast.success).not.toHaveBeenCalled();
});
