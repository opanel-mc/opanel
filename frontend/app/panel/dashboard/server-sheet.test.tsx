import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach, 
  beforeEach, 
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import { sendGetRequest, sendPostRequest, toastError } from "@/lib/api";
import { base64ToString, stringToBase64 } from "@/lib/utils";
import { ServerSheet } from "./server-sheet";

globalThis.ResizeObserver = globalThis.ResizeObserver ?? class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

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
    renderWithSWR(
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
    expect(submitted).toContain("motd=A Minecraft Server");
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

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const serverPort = await screen.findByLabelText("server-port");
    await user.clear(serverPort);
    await user.type(serverPort, "25566");

    // Close without saving; the file is reordered while both saved values stay equal
    await user.keyboard("{Escape}");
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

  it("blocks a stale properties rewrite when refetching the file fails", async () => {
    const user = userEvent.setup();
    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    const open = screen.getByRole("button", { name: "open properties" });
    await user.click(open);
    const port = await screen.findByLabelText("server-port");
    await user.clear(port);
    await user.type(port, "25566");
    await user.keyboard("{Escape}");

    vi.mocked(sendGetRequest).mockRejectedValueOnce({ status: 500 });
    await user.click(open);
    await waitFor(() => expect(toastError).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: "[dialog.save]" })).toBeDisabled();
    expect(sendPostRequest).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    await user.click(open);
    await waitFor(() => expect(screen.getByRole("button", { name: "[dialog.save]" })).toBeEnabled());
    expect(screen.getByLabelText("server-port")).toHaveValue(25566);
  });

  it("keeps edits to custom keys containing apostrophes", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "plugin's-mode=keep",
        "plugins-mode=keep2"
      ].join("\n"))
    } as never);

    renderWithSWR(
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

  it("submits boolean properties toggled via the switch", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "allow-flight=true",
        "motd=A Minecraft Server"
      ].join("\n"))
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));
    await user.click(await screen.findByRole("switch"));

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain("allow-flight=false");
    expect(submitted).toContain("motd=A Minecraft Server");
  });

  it("keeps edits to keys containing characters special to RHF paths", async () => {
    const user = userEvent.setup();
    const hostileKey = 'a[b]c"d|e%f';
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        `${hostileKey}=one`,
        "server-port=25565"
      ].join("\n"))
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const hostile = await screen.findByLabelText(hostileKey);
    await user.clear(hostile);
    await user.type(hostile, "two");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain(`${hostileKey}=two`);
    expect(submitted).toContain("server-port=25565");
  });

  it("submits edits to lines with an empty key", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64("=orphan")
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const input = await screen.findByRole("textbox");
    await user.clear(input);
    await user.type(input, "edited");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain("=edited");
  });

  it("resets to the refetched file when its content changed while closed", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "motd=first",
        "server-port=25565"
      ].join("\n"))
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const serverPort = await screen.findByLabelText("server-port");
    await user.clear(serverPort);
    await user.type(serverPort, "25566");

    await user.keyboard("{Escape}");
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "motd=second",
        "server-port=25565"
      ].join("\n"))
    } as never);

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const reopened = await screen.findByLabelText("server-port");
    expect(reopened).toHaveValue(25565);

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain("motd=second");
    expect(submitted).toContain("server-port=25565");
    expect(submitted).not.toContain("server-port=25566");
  });

  it("keeps large numeric seeds and leading zeros intact", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "motd=A Minecraft Server",
        "level-name=001",
        "level-seed=9223372036854775807",
        "rcon.password=012345",
        "server-port=25565"
      ].join("\n"))
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const serverPort = await screen.findByLabelText("server-port");
    await user.clear(serverPort);
    await user.type(serverPort, "25566");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    const submitted = base64ToString(body as string);
    expect(submitted).toContain("level-seed=9223372036854775807");
    expect(submitted).toContain("level-name=001");
    expect(submitted).toContain("rcon.password=012345");
    expect(submitted).toContain("server-port=25566");
  });

  it.each(["NaN", "Infinity", "-Infinity"])("preserves %s in numeric properties when saving other edits", async (value) => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "motd=A Minecraft Server",
        `max-tick-time=${value}`,
        "server-port=25565"
      ].join("\n"))
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const serverPort = await screen.findByLabelText("server-port");
    await user.clear(serverPort);
    await user.type(serverPort, "25566");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [route, body] = vi.mocked(sendPostRequest).mock.calls[0];
    expect(route).toBe("/api/control/properties");
    expect(base64ToString(body as string)).toBe([
      "motd=A Minecraft Server",
      `max-tick-time=${value}`,
      "server-port=25566"
    ].join("\n") + "\n");
  });

  it("keeps undeclared and non-canonical values intact on a full rewrite", async () => {
    const user = userEvent.setup();
    vi.mocked(sendGetRequest).mockResolvedValueOnce({
      properties: stringToBase64([
        "motd=A Minecraft Server",
        "management-server-secret=0123456789012345678901234567890123456789",
        "my-mod.enabled=true",
        "my-mod.max=50",
        "server-port=025565"
      ].join("\n"))
    } as never);

    renderWithSWR(
      <ServerSheet asChild>
        <button type="button">open properties</button>
      </ServerSheet>
    );

    await user.click(screen.getByRole("button", { name: "open properties" }));

    const modMax = await screen.findByLabelText("my-mod.max");
    await user.clear(modMax);
    await user.type(modMax, "60");

    await user.click(screen.getByRole("button", { name: "[dialog.save]" }));

    await waitFor(() => expect(sendPostRequest).toHaveBeenCalledTimes(1));

    const [, body] = vi.mocked(sendPostRequest).mock.calls[0];
    expect(base64ToString(body as string)).toBe([
      "motd=A Minecraft Server",
      "management-server-secret=0123456789012345678901234567890123456789",
      "my-mod.enabled=true",
      "my-mod.max=60",
      "server-port=025565"
    ].join("\n") + "\n");
  });
});
