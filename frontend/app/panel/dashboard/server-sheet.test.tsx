import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendGetRequest, sendPostRequest } from "@/lib/api";
import { base64ToString, stringToBase64 } from "@/lib/utils";
import { ServerSheet } from "./server-sheet";

vi.mock("@/lib/api", () => ({
  sendGetRequest: vi.fn(),
  sendPostRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/hooks/use-restart-alert", () => ({
  useRestartAlert: () => ({ restartAlert: null, openRestartAlert: vi.fn() })
}));

const propertiesContent = [
  "motd=A Minecraft Server",
  "query.port=25565",
  "rcon.password=secret",
  "rcon.port=25575",
  "server-port=25565"
].join("\n");

describe("server sheet", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendGetRequest).mockResolvedValue({
      properties: stringToBase64(propertiesContent)
    } as never);
    vi.mocked(sendPostRequest).mockResolvedValue({} as never);
  });

  it("submits edited values for properties whose keys contain dots", async () => {
    const user = userEvent.setup();
    render(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const rconPort = await screen.findByLabelText("rcon.port");
    expect(rconPort).toHaveValue(25575);

    await user.clear(rconPort);
    await user.type(rconPort, "25576");

    const rconPassword = screen.getByLabelText("rcon.password");
    await user.clear(rconPassword);
    await user.type(rconPassword, "newsecret");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [route, body] = vi.mocked(sendPostRequest).mock.calls[0];
    expect(route).toBe("/api/control/properties");

    const submitted = base64ToString(body as string);
    expect(submitted).toContain("rcon.port=25576");
    expect(submitted).toContain("rcon.password=newsecret");
    expect(submitted).toContain("query.port=25565");
    expect(submitted).not.toContain("rcon.port=25575");
    expect(submitted).not.toContain("rcon.password=secret");
  });

  it("keeps an unsaved edit attached to its property when the file is reordered", async () => {
    const user = userEvent.setup();
    const firstOrder = [
      "motd=A Minecraft Server",
      "server-port=25565",
      "query.port=25565"
    ].join("\n");
    const reordered = [
      "motd=A Minecraft Server",
      "query.port=25565",
      "server-port=25565"
    ].join("\n");

    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64(firstOrder)
    } as never);

    render(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const serverPort = await screen.findByLabelText("server-port");
    await user.clear(serverPort);
    await user.type(serverPort, "25566");

    // Close without saving; the file is reordered while both saved values stay equal
    await user.click(screen.getByRole("button", { name: "Close" }));
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64(reordered)
    } as never);

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const reopenedServerPort = await screen.findByLabelText("server-port");
    expect(reopenedServerPort).toHaveValue(25566);

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain("server-port=25566");
    expect(submitted).toContain("query.port=25565");
    expect(submitted).not.toContain("query.port=25566");
  });

  it("keeps edits to custom keys containing apostrophes", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "plugin's-mode=keep",
        "plugins-mode=keep2"
      ].join("\n"))
    } as never);

    render(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const custom = await screen.findByLabelText("plugin's-mode");
    await user.clear(custom);
    await user.type(custom, "edited");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain("plugin's-mode=edited");
    expect(submitted).toContain("plugins-mode=keep2");
    expect(submitted).not.toContain("plugins-mode=edited");
  });
});
