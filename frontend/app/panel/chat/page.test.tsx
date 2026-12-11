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
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => {
    listeners.get("init")?.({ messageLimit: 2, messages: [message(1), message(2)] });
    listeners.get("message")?.(message(3));
  });
  expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  expect(screen.getByText("Message 2")).toBeInTheDocument();
  expect(screen.getByText("Message 3")).toBeInTheDocument();

  act(() => listeners.get("disconnect")?.(undefined));
  fireEvent.click(screen.getByRole("button", { name: /chat\.reconnect|Reconnect|重新连接/ }));
  act(() => listeners.get("init")?.({ messageLimit: 3000, messages: [message(3), message(4)] }));
  expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  expect(screen.queryByText("Message 2")).not.toBeInTheDocument();
  expect(screen.getByText("Message 3")).toBeInTheDocument();
  expect(screen.getByText("Message 4")).toBeInTheDocument();
});

it("accepts the initial snapshot after offering reconnect", () => {
  vi.useFakeTimers();
  try {
    render(
      <VersionContext.Provider value={createMockVersionContext()}>
        <ChatPage/>
      </VersionContext.Provider>
    );
    act(() => vi.advanceTimersByTime(10_000));
    const reconnect = /chat\.reconnect|Reconnect|重新连接/;
    expect(screen.getByRole("button", { name: reconnect })).toBeInTheDocument();

    act(() => listeners.get("init")?.({ messageLimit: 3000, messages: [message(1)] }));
    expect(screen.getByText("Message 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: reconnect })).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it("opens search from the toolbar and filters cached and arriving messages", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({
    messageLimit: 3000,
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

it("sends trimmed messages directly and clears the draft", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({ messageLimit: 3000, messages: [] }));
  const input = screen.getByRole("textbox");
  send.mockClear();
  fireEvent.change(input, { target: { value: "  Hello  " } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).toHaveBeenLastCalledWith("send", "Hello");
  expect(input).toHaveValue("");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("rejects messages longer than 256 characters and preserves the draft", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({ messageLimit: 3000, messages: [] }));
  const input = screen.getByRole("textbox");
  send.mockClear();
  const longText = "a".repeat(257);
  fireEvent.change(input, { target: { value: longText } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).not.toHaveBeenCalled();
  expect(input).toHaveValue(longText);
  expect(screen.getByRole("alert")).toHaveTextContent(/chat\.error\.invalid|请输入 1 至 256|Enter a single line/);
});

it("shows the connection state and keeps cached messages after a disconnect", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext()}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.({ messageLimit: 3000, messages: [message(1)] }));
  act(() => listeners.get("disconnect")?.(undefined));
  expect(screen.getByText("Message 1")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(/dashboard\.error|无法连接到服务器|Unable to connect/);
});

it("reports the connection state instead of an empty history after a disconnect", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext()}>
      <ChatPage/>
    </VersionContext.Provider>
  );
  const empty = /chat\.empty|暂无聊天消息|No chat messages yet/;
  act(() => listeners.get("init")?.({ messageLimit: 3000, messages: [] }));
  expect(screen.getByText(empty)).toBeInTheDocument();
  act(() => listeners.get("disconnect")?.(undefined));
  expect(screen.queryByText(empty)).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(/dashboard\.error|无法连接到服务器|Unable to connect/);
});
