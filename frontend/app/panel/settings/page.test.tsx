import type { editor } from "monaco-editor";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import {
  afterEach, 
  beforeEach, 
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import * as monacoEditor from "@/components/monaco-editor";
import { renderWithSWR } from "@/test/swr-helper";
import * as globalInfo from "@/lib/global";
import { sendGetRequest, sendPostRequest, toastError } from "@/lib/api";
import { stringToBase64 } from "@/lib/utils";
import { Extensions } from "./extensions";
import { LaunchCommandDialog } from "./launch-command-dialog";
import Settings from "./page";

globalThis.ResizeObserver = globalThis.ResizeObserver ?? class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mockReplace = vi.fn();
let mockTab: string | null = null;
let mockPathname: string;
let mockQueryString: string;
let mockHasOpenLaunchCommand = false;

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => ({
    get: (key: string) => (key === "tab" ? mockTab : null),
    has: (key: string) => key === "openLaunchCommand" ? mockHasOpenLaunchCommand : false,
    toString: () => mockQueryString
  })
}));

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn((key: string) => {
    if(key === "dashboard.ping-interval") return 5000;
    if(
      key === "dashboard.monitor-interval"
      || key === "terminal.font-size"
      || key === "monaco.font-size"
    ) return 14;
    if(
      key === "terminal.max-log-lines"
      || key === "code-of-conduct.auto-saving-interval"
    ) return 1000;
    if(key === "terminal.log-levels") return ["INFO", "WARN", "ERROR"];
    if(key === "system.language") return "zh-CN";
    return "";
  }),
  changeSettings: vi.fn(),
  resetSettings: vi.fn(),
  monacoSettingsOptions: {}
}));

vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <div data-testid="sub-page">{children}</div>
}));

vi.mock("@/lib/api", () => ({
  apiUrl: "",
  sendDeleteRequest: vi.fn(),
  sendGetRequest: vi.fn(() => Promise.resolve({ enabled: false })),
  sendPostRequest: vi.fn(() => Promise.resolve()),
  toastError: vi.fn()
}));

function launchCommandDialog(open: boolean) {
  return <LaunchCommandDialog open={open} onOpenChange={vi.fn()}>Open</LaunchCommandDialog>;
}

describe("test settings page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(globalInfo, "serverType", "get").mockReturnValue("Paper");
    mockPathname = "/panel/settings";
    mockQueryString = "";
    mockHasOpenLaunchCommand = false;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    mockTab = null;
  });

  it("should show Paper features without waiting for the version response", () => {
    renderWithSWR(<Settings />);

    expect(screen.getByRole("tab", { name: "[settings.extensions.title]" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "[settings.system.oidc.configure]" })).toBeInTheDocument();
    expect(sendGetRequest).toHaveBeenCalledWith("/api/map");
  });

  it("should hide unsupported Pumpkin features using the frontend platform", () => {
    vi.spyOn(globalInfo, "serverType", "get").mockReturnValue("Pumpkin");

    renderWithSWR(<Settings />);

    expect(screen.queryByRole("tab", { name: "[settings.extensions.title]" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "[settings.system.oidc.configure]" })).not.toBeInTheDocument();
    expect(sendGetRequest).not.toHaveBeenCalledWith("/api/map");
  });

  it("should disable the map setting for Pumpkin without a version response", () => {
    vi.spyOn(globalInfo, "serverType", "get").mockReturnValue("Pumpkin");
    mockTab = "server";
    mockQueryString = "tab=server";

    const { container } = renderWithSWR(<Settings />);

    const mapSetting = container.querySelector<HTMLElement>("[id='server.map-feature']")!;
    expect(within(mapSetting).getByRole("switch")).toBeDisabled();
    expect(sendGetRequest).not.toHaveBeenCalledWith("/api/map");
  });

  it("reflects the confirmed map switch without a second read", async () => {
    mockTab = "server";
    const { container } = renderWithSWR(<Settings />);
    const setting = container.querySelector<HTMLElement>("[id='server.map-feature']")!;
    const toggle = within(setting).getByRole("switch");
    await waitFor(() => expect(toggle).toBeEnabled());
    await userEvent.click(toggle);
    expect(sendPostRequest).toHaveBeenCalledWith("/api/map?enabled=1");
    expect(toggle).toBeChecked();
    expect(sendGetRequest).toHaveBeenCalledExactlyOnceWith("/api/map");
  });

  it("requires a fresh launch command and an edit before saving on reopen", async () => {
    const user = userEvent.setup();
    const command = { code: 0, error: "", launchCommand: "java -Xmx2G -jar server.jar" };
    const reload = Promise.withResolvers<typeof command>();
    vi.mocked(sendGetRequest).mockResolvedValueOnce(command).mockReturnValueOnce(reload.promise);
    const { rerender } = renderWithSWR(launchCommandDialog(true));
    await screen.findByDisplayValue(command.launchCommand);
    rerender(launchCommandDialog(false));
    rerender(launchCommandDialog(true));
    expect(sendGetRequest).toHaveBeenNthCalledWith(2, "/api/control/launch-command");
    const editor = await screen.findByTestId("monaco-editor");
    const save = screen.getByText("[dialog.save]");
    expect(editor).toHaveAttribute("readonly");
    expect(save).toBeDisabled();
    const launchCommand = "java -Xmx8G -jar server.jar";
    await act(async () => reload.resolve({ ...command, launchCommand }));
    expect(editor).toHaveValue(launchCommand);
    expect(editor).not.toHaveAttribute("readonly");
    expect(save).toBeDisabled();
    await user.type(editor, " nogui");
    await user.click(save);
    expect(sendPostRequest).toHaveBeenCalledExactlyOnceWith("/api/control/launch-command", launchCommand + " nogui");
  });

  it("ignores Monaco's reset after cancelling a launch command but allows clearing it manually", async () => {
    const user = userEvent.setup();
    const renderEditor = vi.spyOn(monacoEditor, "default");
    const command = { code: 0, error: "", launchCommand: "java -jar server.jar" };
    vi.mocked(sendGetRequest).mockResolvedValueOnce(command).mockResolvedValueOnce(command);
    const { rerender } = renderWithSWR(launchCommandDialog(true));
    await user.type(await screen.findByDisplayValue(command.launchCommand), " nogui");
    const onChange = renderEditor.mock.lastCall![0].onChange!;

    rerender(launchCommandDialog(false));
    // Monaco resets its read-only model during the dialog's exit animation.
    act(() => onChange("", { isFlush: true } as editor.IModelContentChangedEvent));
    rerender(launchCommandDialog(true));

    const input = await screen.findByDisplayValue(command.launchCommand);
    await waitFor(() => expect(input).not.toHaveAttribute("readonly"));
    const save = screen.getByText("[dialog.save]");
    expect(save).toBeDisabled();
    await user.clear(input);
    await user.click(save);
    expect(sendPostRequest).toHaveBeenCalledExactlyOnceWith("/api/control/launch-command", "");
  });

  it("invalidates extension actions after a write finishes on another tab", async () => {
    const user = userEvent.setup();
    const pending = Promise.withResolvers<{ code: number, error: string }>();
    const extension = {
      name: "Example",
      extId: "example",
      enabled: true,
      fileName: stringToBase64("example.jar"),
      description: stringToBase64("Example extension"),
      author: "OPanel",
      size: 1024,
      version: "1.0",
      hasWebIndex: false
    };
    const list = { code: 0, error: "", extensions: [extension] };
    vi.mocked(sendGetRequest).mockResolvedValueOnce(list).mockRejectedValueOnce({ status: 500 });
    vi.mocked(sendPostRequest).mockReturnValueOnce(pending.promise);
    const { rerender } = renderWithSWR(<Extensions />);
    await user.click(await screen.findByTitle("[extensions.action.toggle.disable]"));
    expect(sendPostRequest).toHaveBeenCalledWith("/api/extensions/example.jar?enabled=0");
    rerender(<></>);
    await act(async () => pending.resolve({ code: 0, error: "" }));
    rerender(<Extensions />);
    await waitFor(() => expect(toastError).toHaveBeenCalledOnce());
    expect(screen.queryByTitle("[extensions.action.toggle.disable]")).not.toBeInTheDocument();
  });

  it("should select general tab when URL has no tab query", () => {
    mockTab = null;
    mockQueryString = "";

    renderWithSWR(<Settings />);

    const selectedTab = screen.getByRole("tab", { selected: true });
    expect(selectedTab).toHaveTextContent("[settings.general.title]");
  });

  it("should select general tab when URL has invalid tab query", () => {
    mockTab = "invalid-tab";
    mockQueryString = "tab=invalid-tab";

    renderWithSWR(<Settings />);

    const selectedTab = screen.getByRole("tab", { selected: true });
    expect(selectedTab).toHaveTextContent("[settings.general.title]");
  });

  it("should select the tab matching the tab query when valid", () => {
    mockTab = "terminal";
    mockQueryString = "tab=terminal";

    renderWithSWR(<Settings />);

    const selectedTab = screen.getByRole("tab", { selected: true });
    expect(selectedTab).toHaveTextContent("[settings.terminal.title]");
  });

  it("should call replace with new tab in query when user switches tab", async () => {
    mockTab = null;
    mockQueryString = "";

    renderWithSWR(<Settings />);

    const terminalTab = screen.getByRole("tab", { name: "[settings.terminal.title]" });
    await userEvent.click(terminalTab);

    expect(mockReplace).toHaveBeenCalledWith("/panel/settings?tab=terminal");
  });

  it("should preserve other query params when switching tab", async () => {
    mockTab = "general";
    mockQueryString = "tab=general&foo=bar";

    renderWithSWR(<Settings />);

    const terminalTab = screen.getByRole("tab", { name: "[settings.terminal.title]" });
    await userEvent.click(terminalTab);

    const callUrl = mockReplace.mock.calls[0][0];
    expect(callUrl).toContain("tab=terminal");
    expect(callUrl).toContain("foo=bar");
  });

  it("should switch to server tab and remove openLaunchCommand from URL when openLaunchCommand param is present", () => {
    mockHasOpenLaunchCommand = true;
    mockTab = null;
    mockQueryString = "openLaunchCommand";

    renderWithSWR(<Settings />);

    expect(mockReplace).toHaveBeenCalledWith("/panel/settings?");
  });

  it("should show warning toast when openLaunchCommand param is present", () => {
    mockHasOpenLaunchCommand = true;
    mockTab = null;
    mockQueryString = "openLaunchCommand";

    renderWithSWR(<Settings />);

    expect(vi.mocked(toast.warning)).toHaveBeenCalledWith("[settings.server.launch-command.required]");
  });
});
