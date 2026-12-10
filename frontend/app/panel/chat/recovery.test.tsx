import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { requestAuthCheck, sendGetRequest } from "@/lib/api";
import { createMockVersionContext } from "@/test/contexts-helper";
import PanelLayout from "../layout";
import ChatPage from "./page";

afterEach(() => cleanup());
afterEach(() => vi.unstubAllGlobals());

vi.mock("@/lib/api", () => ({ wsUrl: "ws://localhost", requestAuthCheck: vi.fn(async () => ({})), sendGetRequest: vi.fn() }));
const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/panel/chat" }));
vi.mock("@/components/app-sidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/bulletin", () => ({ Bulletin: () => null }));
vi.mock("@/components/ui/sidebar", () => {
  const wrapper = ({ children }: { children: ReactNode }) => <>{children}</>;
  return { SidebarInset: wrapper, SidebarProvider: wrapper };
});
vi.mock("../sub-page", () => ({ SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

function openPanel(supported: boolean, failFirst = false, children: ReactNode = <ChatPage/>) {
  const sockets: EventTarget[] = [];
  vi.stubGlobal("WebSocket", class extends EventTarget {
    constructor() { super(); sockets.push(this); }
    close() {}
  });
  vi.mocked(sendGetRequest).mockImplementation(async (route) => {
    if(route === "/api/extension-res") return { pages: [], code: 0, error: "" };
    if(failFirst) {
      failFirst = false;
      throw new Error("Version temporarily unavailable");
    }
    return createMockVersionContext({ serverType: supported ? "Paper" : "Pumpkin" });
  });
  render(<PanelLayout>{children}</PanelLayout>);
  return sockets;
}

it.each([true, false])("recovers a failed version request with chat support %s", async (supported) => {
  vi.mocked(sendGetRequest).mockClear();
  const sockets = openPanel(supported, true);
  fireEvent.click(await screen.findByRole("button", { name: /common.retry/ }));
  if(supported) await screen.findByRole("textbox");
  else await screen.findByText(/chat.unavailable/);
  const versionRequests = vi.mocked(sendGetRequest).mock.calls.filter(([route]) => route === "/api/version");
  expect(versionRequests.map(([, , timeout]) => timeout)).toEqual([10_000, 10_000]);
  expect(sockets).toHaveLength(supported ? 1 : 0);
});

it.each(["timeout", "server error"])("can retry after an authentication %s", async (failure) => {
  vi.mocked(requestAuthCheck).mockClear().mockRejectedValueOnce(
    failure === "timeout" ? new Error("timeout") : { isAxiosError: true, response: { status: 500 } }
  );
  const sockets = openPanel(true);
  fireEvent.click(await screen.findByRole("button", { name: /common.retry/ }));
  await screen.findByRole("textbox");
  expect(vi.mocked(requestAuthCheck).mock.calls).toEqual([[10_000], [10_000]]);
  expect(push).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
});

it("redirects a rejected session before opening chat", async () => {
  vi.mocked(requestAuthCheck).mockRejectedValueOnce({ isAxiosError: true, response: { status: 401 } });
  const sockets = openPanel(true);
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  expect(sockets).toHaveLength(0);
});

it("offers login only for rejected sessions and preserves the draft during retry", async () => {
  const sockets = openPanel(true);
  const draft = await screen.findByRole("textbox");
  fireEvent.change(draft, { target: { value: "draft" } });
  act(() => sockets[0].dispatchEvent(new CloseEvent("close", { code: 1008, reason: "Unauthorized." })));
  expect(screen.getByRole("link")).toHaveAttribute("href", "/login");
  fireEvent.click(screen.getByRole("button", { name: /chat.reconnect/ }));
  act(() => sockets[1].dispatchEvent(new CloseEvent("close", { code: 1006 })));
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /chat.reconnect/ })).toBeInTheDocument();
  expect(draft).toHaveValue("draft");
});

it("leaves select-all to the focused draft or search field", async () => {
  openPanel(true);
  const draft = await screen.findByRole("textbox");
  fireEvent.click(screen.getByRole("button", { name: /chat.search/ }));
  const search = screen.getByRole("textbox", { name: /chat.search/ });
  for(const input of [draft, search]) {
    input.focus();
    expect(fireEvent.keyDown(input, { key: "a", ctrlKey: true })).toBe(true);
    expect(input).toHaveFocus();
  }
});

it("keeps a non-chat page mounted through version failure and retry", async () => {
  let failVersion!: (error: Error) => void;
  const pendingVersion = new Promise<never>((_, reject) => { failVersion = reject; });
  openPanel(true, false, <input aria-label="Command draft"/>);
  const version = createMockVersionContext();
  vi.mocked(sendGetRequest)
    .mockImplementationOnce(() => pendingVersion)
    .mockResolvedValueOnce({ code: 0, error: "" })
    .mockResolvedValueOnce(version);
  const draft = await screen.findByRole("textbox", { name: "Command draft" });
  fireEvent.change(draft, { target: { value: "say test" } });
  act(() => failVersion(new Error("Version timed out")));
  expect(await screen.findByRole("alert")).toHaveTextContent(/common.error.server-info/);
  fireEvent.click(screen.getByRole("button", { name: /common.retry/ }));
  await vi.waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(screen.getByRole("textbox", { name: "Command draft" })).toBe(draft);
  expect(draft).toHaveValue("say test");
});

it("waits for shell authentication before mounting the requested page", async () => {
  let authenticate!: () => void;
  const pending = new Promise<void>((resolve) => { authenticate = resolve; });
  vi.mocked(requestAuthCheck).mockImplementationOnce(async () => {
    await pending;
    return { code: 0, error: "" };
  });
  openPanel(true, false, <div>Dashboard</div>);
  expect(screen.queryByText("Dashboard")).toBeNull();
  await act(async () => authenticate());
  await screen.findByText("Dashboard");
});

it("shows a connection error when disconnected before history arrives", async () => {
  const sockets = openPanel(true);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  act(() => sockets[0].dispatchEvent(new CloseEvent("close", { code: 1006 })));
  expect(screen.getByRole("status")).toHaveTextContent(/dashboard.error/);
});

it("refocuses the open search field without changing the draft", async () => {
  openPanel(true);
  const draft = await screen.findByRole("textbox");
  fireEvent.change(draft, { target: { value: "draft" } });
  fireEvent.click(screen.getByRole("button", { name: /chat.search/ }));
  draft.focus();
  fireEvent.keyDown(draft, { key: "f", ctrlKey: true });
  expect(screen.getByRole("textbox", { name: /chat.search/ })).toHaveFocus();
  expect(draft).toHaveValue("draft");
});

it("hides the pending text while the version error is visible", async () => {
  openPanel(true, true);
  expect(await screen.findByRole("alert")).toHaveTextContent(/common.error.server-info/);
  expect(screen.queryByText(/chat.connecting/)).not.toBeInTheDocument();
});
