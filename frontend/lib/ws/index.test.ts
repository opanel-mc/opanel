// @vitest-environment node

import { afterEach, expect, it, vi } from "vitest";
import { checkAuthStatus } from "../api";
import { WebSocketClient } from ".";

vi.mock("../api", () => ({
  checkAuthStatus: vi.fn(),
  wsUrl: "ws://localhost"
}));

class Client extends WebSocketClient<never> {
  protected onOpen() {}
  protected onError() {}
  protected onClose = vi.fn();
}

afterEach(() => {
  vi.unstubAllGlobals();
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

  vi.mocked(checkAuthStatus).mockResolvedValueOnce("unavailable");
  if(auth) vi.mocked(checkAuthStatus).mockResolvedValueOnce(auth as Awaited<ReturnType<typeof checkAuthStatus>>);
  const client = new Client("/socket/terminal");
  await Promise.resolve();
  expect(location.href).toBe("/panel");
  expect(close).not.toHaveBeenCalled();
  if(disposed) client.close();

  socket.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
  await Promise.resolve();
  expect(location.href).toBe(expectedPath);
  expect(checkAuthStatus).toHaveBeenCalledTimes(auth ? 2 : 1);
});
