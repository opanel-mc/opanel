// @vitest-environment node

import { afterEach, expect, it, vi } from "vitest";
import { WebSocketClient } from ".";

vi.mock("../api", () => ({
  checkAuthStatus: async () => "unavailable",
  wsUrl: "ws://localhost"
}));

class Client extends WebSocketClient<never> {
  protected onOpen() {}
  protected onError() {}
  protected onClose = vi.fn();
}

afterEach(() => vi.unstubAllGlobals());

it.each([
  [1008, "Unauthorized.", false, "/login"],
  [1008, "Forbidden chat connection.", false, "/panel"],
  [1000, "Unauthorized.", false, "/panel"],
  [1008, "Unauthorized.", true, "/panel"]
])("handles close code %i, reason %s, and disposed=%s", async (code, reason, disposed, expectedPath) => {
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

  const client = new Client("/socket/terminal");
  await Promise.resolve();
  expect(location.href).toBe("/panel");
  expect(close).not.toHaveBeenCalled();
  if(disposed) client.close();

  socket.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
  expect(location.href).toBe(expectedPath);
});
