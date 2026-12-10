import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VersionContext } from "@/contexts/api-context";
import { createMockVersionContext } from "@/test/contexts-helper";
import ChatPage from "./page";

afterEach(() => cleanup());

const { listeners, send } = vi.hoisted(() => ({
  listeners: new Map<string, (data: unknown) => void>(),
  send: vi.fn(() => true)
}));

vi.mock("@/lib/ws/chat", () => ({
  ChatClient: class {
    send = send;

    isOpen() { return true; }

    constructor(onDisconnect: () => void) {
      listeners.set("disconnect", onDisconnect);
    }

    subscribe(type: string, listener: (data: unknown) => void) {
      listeners.set(type, listener);
    }

    close() {
      listeners.clear();
    }
  }
}));

vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));

const message = (id: number) => ({ id, time: id, name: "Server", text: `Message ${id}` });
it("shows the server snapshot and replaces it on reconnect", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ chat: true, serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => {
    listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 2, messages: [message(1), message(2)] });
    listeners.get("message")?.(message(3));
  });
  expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  expect(screen.getByText("Message 2")).toBeInTheDocument();
  expect(screen.getByText("Message 3")).toBeInTheDocument();

  act(() => listeners.get("disconnect")?.(undefined));
  fireEvent.click(screen.getByRole("button", { name: /chat\.reconnect|Reconnect|重新连接/ }));
  act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [message(3), message(4)] }));
  expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  expect(screen.queryByText("Message 2")).not.toBeInTheDocument();
  expect(screen.getByText("Message 3")).toBeInTheDocument();
  expect(screen.getByText("Message 4")).toBeInTheDocument();
});

it("accepts the initial snapshot after offering reconnect", () => {
  vi.useFakeTimers();
  try {
    render(
      <VersionContext.Provider value={createMockVersionContext({ chat: true })}>
        <ChatPage/>
      </VersionContext.Provider>
    );
    act(() => vi.advanceTimersByTime(10_000));
    const reconnect = /chat\.reconnect|Reconnect|重新连接/;
    expect(screen.getByRole("button", { name: reconnect })).toBeInTheDocument();

    act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [message(1)] }));
    expect(screen.getByText("Message 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: reconnect })).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it("opens search from the toolbar and filters cached and arriving messages", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ chat: true, serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({
    playerCapturePaused: false, messageLimit: 3000,
    messages: [{ ...message(1), name: "Alex" }, { ...message(2), text: "alex said hello" }, message(3)]
  }));
  const search = /chat\.search|Search chat messages|\u641c\u7d22\u804a\u5929\u6d88\u606f/;
  const toggle = screen.getByRole("button", { name: search });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");

  const input = screen.getByRole("textbox", { name: search });
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "alex" } });
  expect(screen.getByText("Message 1")).toBeInTheDocument();
  expect(screen.getByText("alex said hello")).toBeInTheDocument();
  expect(screen.queryByText("Message 3")).not.toBeInTheDocument();

  act(() => listeners.get("message")?.({ ...message(4), text: "Hi Alex" }));
  expect(screen.getByText("Hi Alex")).toBeInTheDocument();

  expect(screen.queryByRole("button", { name: /search\.regex|Regular expression|\u6b63\u5219\u8868\u8fbe\u5f0f/ })).not.toBeInTheDocument();
  const matchCase = screen.getByRole("button", { name: /search\.case-sensitive|Match case|\u533a\u5206\u5927\u5c0f\u5199/ });
  fireEvent.click(matchCase);
  expect(matchCase).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  expect(screen.getByText("alex said hello")).toBeInTheDocument();

  act(() => listeners.get("message")?.({ ...message(5), text: "[literal]" }));
  fireEvent.change(input, { target: { value: "[" } });
  expect(screen.getByText("[literal]")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.queryByRole("textbox", { name: search })).not.toBeInTheDocument();
  expect(screen.getByText("Message 3")).toBeInTheDocument();
});

it("clears the draft on in-game delivery even if panel sync fails", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ chat: true, serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [] }));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Hello" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).toHaveBeenLastCalledWith("send", { requestId: 1, text: "Hello" });
  act(() => listeners.get("send-result")?.({ requestId: 1, status: "unsynced" }));
  expect(input).toHaveValue("");
  expect(screen.getByText(/chat\.sent-unsynced|消息已在游戏内广播/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("unlocks a timed-out send and ignores its late confirmation", () => {
  vi.useFakeTimers();
  try {
    render(
      <VersionContext.Provider value={createMockVersionContext({ chat: true, serverType: "Forge" })}>
        <ChatPage/>
      </VersionContext.Provider>
    );
    act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [] }));
    const input = screen.getByRole("textbox");
    send.mockClear();
    fireEvent.change(input, { target: { value: "First" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).toHaveAttribute("readonly");

    act(() => vi.advanceTimersByTime(10_000));
    expect(input).not.toHaveAttribute("readonly");
    expect(input).toHaveValue("First");
    expect(screen.getByRole("alert")).toHaveTextContent(/chat\.error\.send-unknown|无法确认消息是否已发送|Delivery could not be confirmed/);
    expect(send).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: "Second" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(send).toHaveBeenLastCalledWith("send", { requestId: 2, text: "Second" });
    act(() => listeners.get("send-result")?.({ requestId: 1, status: "sent" }));
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveValue("Second");

    act(() => listeners.get("send-result")?.({ requestId: 2, status: "failed" }));
    expect(input).not.toHaveAttribute("readonly");
    expect(input).toHaveValue("Second");

    fireEvent.keyDown(input, { key: "Enter" });
    act(() => listeners.get("disconnect")?.(undefined));
    act(() => vi.advanceTimersByTime(10_000));
    expect(input).not.toHaveAttribute("readonly");
    expect(input).toHaveValue("Second");
    expect(screen.getByRole("alert")).toHaveTextContent(/chat\.error\.send-unknown|无法确认消息是否已发送|Delivery could not be confirmed/);
    expect(send).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

it("refreshes the Paper capture notice from the reconnect snapshot", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ chat: true, serverType: "Paper" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  const paused = /chat\.capture-paused|Player chat capture was paused when you connected|连接时检测到玩家消息采集已暂停/;
  act(() => listeners.get("init")?.({ playerCapturePaused: true, messageLimit: 3000, messages: [] }));
  expect(screen.getByText(paused)).toBeInTheDocument();
  act(() => listeners.get("disconnect")?.(undefined));
  fireEvent.click(screen.getByRole("button", { name: /chat\.reconnect|Reconnect|重新连接/ }));
  act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [] }));
  expect(screen.queryByText(paused)).not.toBeInTheDocument();
});

it("shows the connection state and keeps cached messages after a disconnect", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ chat: true })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [message(1)] }));
  act(() => listeners.get("disconnect")?.(undefined));
  expect(screen.getByText("Message 1")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(/dashboard\.error|无法连接到服务器|Unable to connect/);
});

it("reports the connection state instead of an empty history after a disconnect", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ chat: true })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  const empty = /chat\.empty|暂无聊天消息|No chat messages yet/;
  act(() => listeners.get("init")?.({ playerCapturePaused: false, messageLimit: 3000, messages: [] }));
  expect(screen.getByText(empty)).toBeInTheDocument();
  act(() => listeners.get("disconnect")?.(undefined));
  expect(screen.queryByText(empty)).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(/dashboard\.error|无法连接到服务器|Unable to connect/);
});
