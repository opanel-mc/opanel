import type { ReactNode } from "react";
import {
  act,
  cleanup, 
  fireEvent, 
  screen, 
  waitFor 
} from "@testing-library/react";
import {
  afterEach, 
  beforeEach, 
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";
import { toast } from "sonner";
import { renderWithSWR } from "@/test/swr-helper";
import { createMockTerminalWsClient, createTerminalSettingsState } from "@/test/terminal-helper";
import { createMockVersionContext } from "@/test/contexts-helper";
import { mockUseIsMobile, setMockUseIsMobile } from "@/test/test-helper";
import { VersionContext } from "@/contexts/api-context";
import { sendGetRequest, sendPostRequest, toastError } from "@/lib/api";
import Terminal from "./page";

mockUseIsMobile();

let shortcutName: string;

const { wsRef, settingsRef, changeSettingsSpy } = vi.hoisted(() => ({
  wsRef: {
    current: null as ReturnType<typeof createMockTerminalWsClient> | null
  },
  settingsRef: {
    current: null as ReturnType<typeof createTerminalSettingsState> | null
  },
  changeSettingsSpy: vi.fn()
}));

vi.mock("@/hooks/use-websocket", () => ({
  useWebSocket: () => wsRef.current?.client ?? null
}));

vi.mock("@/lib/api", () => ({
  sendGetRequest: vi.fn(async () => ({ shortcuts: { "Set Day": "time set noon", List: "list" } })),
  sendPostRequest: vi.fn(),
  sendDeleteRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/lib/settings", () => ({
  getSettings: (key: keyof ReturnType<typeof createTerminalSettingsState>) => settingsRef.current?.[key],
  changeSettings: (key: keyof ReturnType<typeof createTerminalSettingsState>, value: unknown) => {
    changeSettingsSpy(key, value);
    if(settingsRef.current) {
      (settingsRef.current as Record<string, unknown>)[key] = value;
    }
  }
}));

vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <div data-testid="terminal-sub-page">{children}</div>
}));

vi.mock("@/components/terminal-viewer", () => ({
  TerminalViewer: () => <div data-testid="terminal-viewer"/>
}));

vi.mock("@/components/autocomplete-input", () => ({
  AutocompleteInput: ({
    ref, 
    onInput, 
    onKeyDown, 
    itemList, 
    enabled, 
    prefix, 
    ...props 
  }: any) => (
    <input
      data-testid="terminal-input"
      data-prefix={prefix}
      data-item-list={JSON.stringify(itemList)}
      {...props}
      ref={(elem) => {
        if(ref) {
          ref.current = elem;
        }
      }}
      onInput={onInput}
      onKeyDown={onKeyDown}/>
  )
}));

vi.mock("./create-shortcut-dialog", () => ({
  CreateShortcutDialog: ({ children, onCreate }: { children: ReactNode, onCreate?: (data: { name: string, command: string }) => void }) => (
    <>
      {children}
      <button
        type="button"
        onClick={() => onCreate?.({ name: shortcutName, command: "say hello" })}>
        create-shortcut
      </button>
    </>
  )
}));

describe("test terminal page", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    shortcutName = "Hello Shortcut";
    wsRef.current = createMockTerminalWsClient();
    settingsRef.current = createTerminalSettingsState();
  });

  it("should subscribe terminal websocket and send autocomplete request", async () => {
    renderWithSWR(<Terminal />);

    await waitFor(() => {
      expect(wsRef.current?.client.subscribe).toHaveBeenCalledWith("autocomplete", expect.any(Function));
    });

    const input = screen.getByTestId("terminal-input");
    fireEvent.input(input, { target: { value: "/say hi" } });

    await waitFor(() => {
      expect(wsRef.current?.client.send).toHaveBeenCalledWith(
        "autocomplete",
        expect.objectContaining({ command: "say hi" })
      );
    });
  });

  it("should not overwrite the stored history with the initial snapshot on mount", async () => {
    settingsRef.current = createTerminalSettingsState({
      history: ["help"]
    });
    renderWithSWR(<Terminal />);

    await waitFor(() => {
      expect(wsRef.current?.client.subscribe).toHaveBeenCalledWith("autocomplete", expect.any(Function));
    });

    expect(changeSettingsSpy).not.toHaveBeenCalledWith(
      "state.terminal.history",
      expect.anything()
    );
  });

  it("should send command and persist history when pressing Enter", async () => {
    renderWithSWR(<Terminal />);

    const input = screen.getByTestId("terminal-input");
    fireEvent.input(input, { target: { value: "say test" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "say test");
    });

    expect(screen.queryByRole("button", { name: "say test" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "[terminal.history]" }));
    expect(screen.getByRole("button", { name: "say test" })).toBeInTheDocument();
    expect(changeSettingsSpy).toHaveBeenCalledWith(
      "state.terminal.history",
      expect.arrayContaining(["say test"])
    );
  });

  it("should persist multiple commands in order in history", async () => {
    settingsRef.current = createTerminalSettingsState({
      history: ["help"],
      shortcuts: [{ name: "Set Day", command: "time set day" }]
    });
    renderWithSWR(<Terminal />);

    const input = screen.getByTestId("terminal-input");
    fireEvent.input(input, { target: { value: "say one" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.input(input, { target: { value: "say two" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.input(input, { target: { value: "say three" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "say one");
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "say two");
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "say three");
    });

    expect(changeSettingsSpy).toHaveBeenLastCalledWith(
      "state.terminal.history",
      ["help", "say one", "say two", "say three"]
    );

    fireEvent.click(screen.getByRole("button", { name: "[terminal.history]" }));
    expect(screen.getByRole("button", { name: "say one" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "say two" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "say three" })).toBeInTheDocument();
  });

  it("should fill command from history on click, then execute and focus input on double click", async () => {
    settingsRef.current = createTerminalSettingsState({
      history: ["say from history"],
      shortcuts: [{ name: "Set Day", command: "time set day" }]
    });
    renderWithSWR(<Terminal />);

    fireEvent.click(screen.getByRole("button", { name: "[terminal.history]" }));
    const historyButton = screen.getByRole("button", { name: "say from history" });
    const input = screen.getByTestId("terminal-input") as HTMLInputElement;
    input.blur();

    fireEvent.click(historyButton);

    expect(input.value).toBe("say from history");
    expect(wsRef.current?.client.send).not.toHaveBeenCalledWith("command", "say from history");

    fireEvent.doubleClick(historyButton);
    await waitFor(() => {
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "say from history");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(input).toHaveFocus();
    });
  });

  it("should warn when trying to send empty command", () => {
    renderWithSWR(<Terminal />);

    const input = screen.getByTestId("terminal-input");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(toast.warning).toHaveBeenCalled();
    expect(wsRef.current?.client.send).not.toHaveBeenCalledWith("command", expect.any(String));
  });

  describe("mcdr command autocomplete", () => {
    const mcdrVersionCtx = createMockVersionContext({ mcdr: true });

    it("should set autocomplete item list to MCDR commands when typing MCDR prefix", async () => {
      renderWithSWR(
        <VersionContext.Provider value={mcdrVersionCtx}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");
      fireEvent.input(input, { target: { value: "!!" } });

      await waitFor(() => {
        const itemList = JSON.parse(input.getAttribute("data-item-list") ?? "[]") as string[];
        expect(itemList).toContain("MCDR");
        expect(itemList).toContain("help");
      });
    });

    it("should switch AutocompleteInput prefix to !! when typing MCDR command, and revert to / after clearing it", async () => {
      renderWithSWR(
        <VersionContext.Provider value={mcdrVersionCtx}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");

      expect(input).toHaveAttribute("data-prefix", "/");

      fireEvent.input(input, { target: { value: "!!" } });
      await waitFor(() => {
        expect(input).toHaveAttribute("data-prefix", "!!");
      });

      fireEvent.input(input, { target: { value: "/say hi" } });
      await waitFor(() => {
        expect(input).toHaveAttribute("data-prefix", "/");
      });
    });

    it("should not send WebSocket autocomplete request when typing MCDR command prefix", () => {
      renderWithSWR(
        <VersionContext.Provider value={mcdrVersionCtx}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");
      fireEvent.input(input, { target: { value: "!!MCDR" } });

      expect(wsRef.current?.client.send).not.toHaveBeenCalledWith("autocomplete", expect.any(Object));
    });

    it("should resume WebSocket autocomplete after switching from MCDR prefix to normal command", async () => {
      renderWithSWR(
        <VersionContext.Provider value={mcdrVersionCtx}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");
      fireEvent.input(input, { target: { value: "!!MCDR" } });
      fireEvent.input(input, { target: { value: "/say hi" } });

      await waitFor(() => {
        expect(wsRef.current?.client.send).toHaveBeenCalledWith(
          "autocomplete",
          expect.objectContaining({ command: "say hi" })
        );
      });
    });

    it("should not trigger MCDR mode when mcdr is disabled even if input starts with !!", async () => {
      renderWithSWR(
        <VersionContext.Provider value={createMockVersionContext({ mcdr: false })}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");
      fireEvent.input(input, { target: { value: "!!MCDR" } });

      await waitFor(() => {
        expect(input).toHaveAttribute("data-prefix", "/");
      });

      const itemList = JSON.parse(input.getAttribute("data-item-list") ?? "[]") as string[];
      expect(itemList).not.toContain("MCDR");
      expect(itemList).not.toContain("help");
    });

    it("should not trigger MCDR mode when input starts with single ! (not !!)", async () => {
      renderWithSWR(
        <VersionContext.Provider value={mcdrVersionCtx}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");
      fireEvent.input(input, { target: { value: "!single" } });

      await waitFor(() => {
        expect(input).toHaveAttribute("data-prefix", "/");
      });

      const itemList = JSON.parse(input.getAttribute("data-item-list") ?? "[]") as string[];
      expect(itemList).not.toContain("MCDR");
      expect(itemList).not.toContain("help");
    });

    it("should reset autocomplete item list when clearing MCDR prefix back to empty", async () => {
      renderWithSWR(
        <VersionContext.Provider value={mcdrVersionCtx}>
          <Terminal />
        </VersionContext.Provider>
      );

      const input = screen.getByTestId("terminal-input");
      fireEvent.input(input, { target: { value: "!!" } });

      await waitFor(() => {
        const itemList = JSON.parse(input.getAttribute("data-item-list") ?? "[]") as string[];
        expect(itemList).toContain("MCDR");
      });

      fireEvent.input(input, { target: { value: "" } });

      await waitFor(() => {
        const itemList = JSON.parse(input.getAttribute("data-item-list") ?? "[]") as string[];
        expect(itemList).toEqual([]);
        expect(input).toHaveAttribute("data-prefix", "/");
      });
    });
  });

  describe("mobile view", () => {
    beforeEach(() => {
      setMockUseIsMobile(true);
    });

    afterEach(() => {
      setMockUseIsMobile(false);
    });

    it("should hide fullscreen button on mobile", () => {
      renderWithSWR(<Terminal />);

      const fullscreenButton = screen.getByTitle("[terminal.fullscreen]");
      expect(fullscreenButton).toHaveClass("hidden");
    });
  });

  it("keeps shortcuts created before the initial load when the follow-up read fails", async () => {
    const load = Promise.withResolvers<{ code: number, error: string, shortcuts: Record<string, string> }>();
    vi.mocked(sendGetRequest).mockReturnValueOnce(load.promise).mockRejectedValueOnce({ status: 500 });
    renderWithSWR(<Terminal />);
    fireEvent.click(screen.getByRole("button", { name: "create-shortcut" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: "Hello Shortcut" })).toBeVisible();
    await act(async () => load.resolve({ code: 0, error: "", shortcuts: {} }));
    expect(screen.getByRole("button", { name: "Hello Shortcut" })).toBeVisible();
  });

  it("shows a newly created __proto__ shortcut without reloading the list", async () => {
    shortcutName = "__proto__";
    renderWithSWR(<Terminal />);
    await screen.findByRole("button", { name: "List" });

    fireEvent.click(screen.getByRole("button", { name: "create-shortcut" }));
    fireEvent.click(await screen.findByRole("button", { name: "__proto__" }));
    expect(screen.getByTestId("terminal-input")).toHaveValue("say hello");
    expect(screen.getByRole("button", { name: "List" })).toBeVisible();
    expect(sendGetRequest).toHaveBeenCalledOnce();
  });

  it("should create shortcut and execute it only on double click", async () => {
    renderWithSWR(<Terminal />);

    const input = screen.getByTestId("terminal-input") as HTMLInputElement;
    const listButton = await screen.findByRole("button", { name: "List" });
    const setDayButton = screen.getByRole("button", { name: "Set Day" });
    expect(sendGetRequest).toHaveBeenCalledWith("/api/terminal/shortcuts");
    expect(setDayButton).toAppearBefore(listButton);
    input.blur();
    fireEvent.click(setDayButton);

    expect(input.value).toBe("time set day");
    expect(input).toHaveFocus();
    expect(wsRef.current?.client.send).not.toHaveBeenCalledWith("command", "time set day");

    fireEvent.doubleClick(setDayButton);
    await waitFor(() => {
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "time set day");
    });

    fireEvent.click(screen.getByRole("button", { name: "create-shortcut" }));
    const helloShortcutButton = await screen.findByRole("button", { name: "Hello Shortcut" });
    expect(sendPostRequest).toHaveBeenCalledWith("/api/terminal/shortcuts", {
      name: "Hello Shortcut", 
      command: "say hello"
    });
    expect(changeSettingsSpy).not.toHaveBeenCalledWith("terminal.shortcuts", expect.anything());
    input.blur();
    fireEvent.click(helloShortcutButton);

    expect(input.value).toBe("say hello");
    expect(input).toHaveFocus();
    expect(wsRef.current?.client.send).not.toHaveBeenCalledWith("command", "say hello");

    fireEvent.doubleClick(helloShortcutButton);
    await waitFor(() => {
      expect(wsRef.current?.client.send).toHaveBeenCalledWith("command", "say hello");
    });

    expect(changeSettingsSpy).toHaveBeenCalledWith(
      "state.terminal.history",
      expect.arrayContaining(["say hello"])
    );
  });
});
