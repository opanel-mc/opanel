// @vitest-environment node

import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";
import { checkAuthStatus } from "../api";
import { WebSocketClient } from ".";

vi.mock("../api", () => ({
  checkAuthStatus: vi.fn(),
  wsUrl: "ws://localhost"
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(() => 1), dismiss: vi.fn() } }));

class Client extends WebSocketClient<never> {
  protected onOpen() {}
  protected onError() {}
  protected onClose = vi.fn();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.dismiss).mockClear();
  vi.mocked(checkAuthStatus).mockReset();
});

it.each([
  [1008, "Unauthorized.", false, "unauthorized", "/login"],
  [1008, "Unauthorized.", false, "authenticated", "/panel"],
  [1008, "Unauthorized.", false, "unavailable", "/panel"],
  [1008, "Forbidden chat connection.", false, null, "/panel"],
  [1000, "Unauthorized.", false, null, "/panel"],
  [1008, "Unauthorized.", true, null, "/panel"]
])("handles close code %i, reason %s, disposed=%s, and current auth %s", async (code, reason, disposed, auth, expectedPath) => {
  const socket = new EventTarget();
  const close = vi.fn();
  Object.assign(socket, { close });
  const location = { href: "/panel" };
  vi.stubGlobal("window", { location });
  vi.stubGlobal("WebSocket", class {
    constructor() {
      return socket;
    }
  });

  let resolveInitialCheck = (_status: "unauthorized") => {};
  vi.mocked(checkAuthStatus).mockReturnValueOnce(new Promise((resolve) => {
    resolveInitialCheck = resolve;
  }));
  if(auth) vi.mocked(checkAuthStatus).mockResolvedValueOnce(auth as Awaited<ReturnType<typeof checkAuthStatus>>);
  const client = new Client("/socket/terminal");
  await Promise.resolve();
  expect(location.href).toBe("/panel");
  expect(close).not.toHaveBeenCalled();
  if(disposed) client.close();

  socket.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
  if(auth) resolveInitialCheck("unauthorized");
  await Promise.resolve();
  expect(location.href).toBe(expectedPath);
  expect(checkAuthStatus).toHaveBeenCalledTimes(auth ? 2 : 1);
  expect(toast.error).toHaveBeenCalledTimes(auth === "unavailable" ? 1 : 0);
  if(auth === "unavailable") {
    expect(toast.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ duration: Infinity, dismissible: false }));
    const button = vi.mocked(toast.error).mock.calls[0]?.[1]?.action;
    expect(button).toEqual(expect.objectContaining({ onClick: expect.any(Function) }));
    vi.mocked(checkAuthStatus).mockResolvedValue("unavailable");
    const otherClient = new Client("/socket/monitor");
    socket.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
    await Promise.resolve();
    expect(toast.error).toHaveBeenCalledTimes(1);

    client.close();
    expect(toast.dismiss).not.toHaveBeenCalled();
    otherClient.close();
    expect(toast.dismiss).toHaveBeenCalledWith(1);
    if(button && typeof button === "object" && "onClick" in button) button.onClick(new Event("click") as unknown as Parameters<typeof button.onClick>[0]);
    expect(location.href).toBe("/panel");

    vi.mocked(toast.error).mockReturnValueOnce(2);
    const nextClient = new Client("/socket/terminal");
    socket.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
    await Promise.resolve();
    expect(toast.error).toHaveBeenCalledTimes(2);
    if(button && typeof button === "object" && "onClick" in button) button.onClick(new Event("click") as unknown as Parameters<typeof button.onClick>[0]);
    expect(location.href).toBe("/panel");
    nextClient.close();
    expect(toast.dismiss).toHaveBeenLastCalledWith(2);
  }
});
