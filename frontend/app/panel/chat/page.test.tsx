import type { ReactNode } from "react";
import {
  act, 
  cleanup, 
  fireEvent, 
  render, 
  screen 
} from "@testing-library/react";
import {
  afterEach, 
  beforeEach, 
  expect, 
  it, 
  vi 
} from "vitest";
import { VersionContext } from "@/contexts/api-context";
import { stringToBase64 } from "@/lib/utils";
import { createMockVersionContext } from "@/test/contexts-helper";
import ChatPage from "./page";

afterEach(() => cleanup());

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn()
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn()
  });
});

const { listeners, send, push } = vi.hoisted(() => ({
  listeners: new Map<string, (data: unknown) => void>(),
  send: vi.fn(),
  push: vi.fn()
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push })
}));

vi.mock("@/lib/ws/chat", () => ({
  ChatClient: class {
    send = send;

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

const message = (id: number) => ({ time: id, name: "Server", text: stringToBase64(`Message ${id}`) });

it("shows the initial snapshot and appends arriving messages", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage />
    </VersionContext.Provider>
  );
  act(() => {
    listeners.get("init")?.([message(1), message(2)]);
    listeners.get("message")?.(message(3));
  });
  expect(screen.getByText("Message 1")).toBeInTheDocument();
  expect(screen.getByText("Message 2")).toBeInTheDocument();
  expect(screen.getByText("Message 3")).toBeInTheDocument();
});

it("shows empty state when initial snapshot has no messages", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext()}>
      <ChatPage />
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.([]));
  expect(screen.getByText(/chat\.empty\.title|暂无聊天消息|No chat messages yet/)).toBeInTheDocument();
});

it("sends trimmed messages directly and clears the draft", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage />
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.([]));
  const input = screen.getByRole("textbox");
  expect(input).toHaveAttribute("maxLength", "256");
  send.mockClear();
  fireEvent.change(input, { target: { value: "  Hello  " } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).toHaveBeenLastCalledWith("send", stringToBase64("Hello"));
  expect(input).toHaveValue("");
});

it("clears messages when clicking clear and receiving clear packet", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage />
    </VersionContext.Provider>
  );
  act(() => listeners.get("init")?.([message(1), message(2)]));
  expect(screen.getByText("Message 1")).toBeInTheDocument();

  send.mockClear();
  fireEvent.click(screen.getByRole("button", { name: /chat\.clear|清空聊天|Clear chat/ }));
  expect(send).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /dialog\.confirm|确定|Confirm/ }));
  expect(send).toHaveBeenLastCalledWith("clear", null);

  act(() => listeners.get("clear")?.(null));
  expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  expect(screen.getByText(/chat\.empty\.title|暂无聊天消息|No chat messages yet/)).toBeInTheDocument();
});

it("opens search dialog and filters messages by query and tab", () => {
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Forge" })}>
      <ChatPage />
    </VersionContext.Provider>
  );
  act(() => {
    listeners.get("init")?.([
      { time: 1, name: "Steve", uuid: "u-1", text: stringToBase64("Hello world") },
      { time: 2, name: "Server", text: stringToBase64("Server notice") }
    ]);
  });

  fireEvent.click(screen.getByRole("button", { name: /chat\.history|历史记录|History/ }));
  expect(screen.getByText(/chat\.search\.idle\.description|输入关键词|Enter keywords/)).toBeInTheDocument();

  const searchInput = screen.getByRole("textbox", { name: /chat\.search\.placeholder|搜索聊天记录|Search chat history/ });
  fireEvent.change(searchInput, { target: { value: "Steve" } });
  const matches = screen.getAllByText("Hello world");
  expect(matches).toHaveLength(2);

  fireEvent.click(matches[1]);
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  expect(screen.queryByRole("textbox", { name: /chat\.search\.placeholder|搜索聊天记录|Search chat history/ })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /chat\.history|历史记录|History/ }));
  const reopenedInput = screen.getByRole("textbox", { name: /chat\.search\.placeholder|搜索聊天记录|Search chat history/ });
  expect(reopenedInput).toHaveValue("Steve");

  fireEvent.change(reopenedInput, { target: { value: "nonexistent" } });
  expect(screen.getByText(/chat\.search\.empty\.title|未找到匹配的聊天记录|No matching messages found/)).toBeInTheDocument();
});

it("redirects to dashboard on unsupported Pumpkin servers", () => {
  push.mockClear();
  render(
    <VersionContext.Provider value={createMockVersionContext({ serverType: "Pumpkin" })}>
      <ChatPage />
    </VersionContext.Provider>
  );
  expect(push).toHaveBeenCalledWith("/panel/dashboard");
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});
