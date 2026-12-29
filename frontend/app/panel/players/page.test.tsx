import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  expect,
  it,
  vi
} from "vitest";
import { VersionContext } from "@/contexts/api-context";
import { useServerInfo } from "@/hooks/use-server-info";
import { createMockVersionContext } from "@/test/contexts-helper";
import { renderWithSWR } from "@/test/swr-helper";
import { GameMode, type PermissionLevel, type Player } from "@/lib/types";
import { changeSettings } from "@/lib/settings";
import Players from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  sendPostRequest: vi.fn(),
  toastError: vi.fn()
}));
const { listeners, send } = vi.hoisted(() => ({
  listeners: new Map<string, (players: Player[]) => void>(),
  send: vi.fn()
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/components/skin-viewer", () => ({ SkinViewer: () => null }));
vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <main>{children}</main>
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/players",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() })
}));
vi.mock("@/lib/ws/players", () => ({
  PlayersClient: class {
    send = send;

    subscribe(type: string, listener: (players: Player[]) => void) {
      listeners.set(type, listener);
    }

    close() {
      listeners.clear();
    }
  }
}));

globalThis.ResizeObserver = globalThis.ResizeObserver ?? class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
HTMLElement.prototype.hasPointerCapture ??= () => false;
HTMLElement.prototype.scrollIntoView ??= vi.fn();

const player: Player = {
  name: "Alex",
  uuid: "00000000-0000-0000-0000-000000000001",
  isOnline: false,
  isOp: false,
  isBanned: false,
  gamemode: GameMode.SURVIVAL,
  position: { x: 0, y: 64, z: 0 }
};
const levelLabel = "[players.edit.form.permission-level.label]";
const opSwitch = () => screen.getByLabelText("[players.edit.form.op.label]");
const levelSelect = () => screen.getByLabelText(levelLabel);
const confirm = () => screen.getByRole("button", { name: "[dialog.confirm]" });

async function renderPlayers(players: Player[], defaultOpPermissionLevel?: PermissionLevel) {
  api.sendGetRequest.mockImplementation(async (path: string) => (
    path === "/api/players"
    ? { maxPlayerCount: 20, whitelist: false, defaultOpPermissionLevel }
    : { bannedIps: [] }
  ));
  const user = userEvent.setup();
  renderWithSWR(<Players />);
  await act(async () => listeners.get("init")?.(players));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  changeSettings("state.players.tab", "player-list");
});

it("shows the OP check and level badge only for operators in both lists", async () => {
  const user = await renderPlayers([
    { ...player, isOp: true, permissionLevel: 0 },
    { ...player, name: "Steve", uuid: "2", permissionLevel: 0 },
    {
      ...player,
      name: "Sam",
      uuid: "3",
      isBanned: true,
      isOp: true,
      permissionLevel: 2
    }
  ], 4);
  const badge = screen.getByTitle(levelLabel);
  expect(badge).toHaveAttribute("data-slot", "badge");
  expect(badge).toHaveTextContent("0");
  expect(badge.previousElementSibling).toHaveClass("lucide-check");
  expect(screen.getByText("Steve").closest("tr")?.querySelector(".lucide-check")).toBeNull();

  await user.click(screen.getByRole("tab", { name: /players.banned-list.title/ }));
  expect(screen.getByTitle(levelLabel)).toHaveTextContent("2");
});

it("restores the server default whenever OP is switched on and submits only on confirmation", async () => {
  const user = await renderPlayers([{ ...player, permissionLevel: 0 }], 3);
  await user.click(screen.getByText("Alex"));
  expect(screen.queryByLabelText(levelLabel)).not.toBeInTheDocument();
  await user.click(opSwitch());
  expect(levelSelect()).toHaveTextContent("3");
  await user.click(levelSelect());
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["0", "1", "2", "3", "4"]);
  await user.click(screen.getByRole("option", { name: "1" }));
  expect(levelSelect()).toHaveTextContent("1");
  await user.click(opSwitch());
  expect(screen.queryByLabelText(levelLabel)).not.toBeInTheDocument();
  await user.click(opSwitch());
  expect(levelSelect()).toHaveTextContent("3");
  expect(api.sendPostRequest).not.toHaveBeenCalled();
  await user.click(confirm());
  await waitFor(() => expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(`/api/players/op?uuid=${player.uuid}&level=3`));
  expect(send).toHaveBeenCalledWith("fetch", null);
});

it("keeps the current OP level until edited and accepts zero as the server default", async () => {
  const user = await renderPlayers([{ ...player, isOp: true, permissionLevel: 2 }], 0);
  await user.click(screen.getByText("Alex"));
  expect(levelSelect()).toHaveTextContent("2");
  await user.click(opSwitch());
  await user.click(opSwitch());
  expect(levelSelect()).toHaveTextContent("0");
  await user.click(confirm());
  await waitFor(() => expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(`/api/players/op?uuid=${player.uuid}&level=0`));
});

it("submits a level-only change and displays the refreshed zero-level operator", async () => {
  const user = await renderPlayers([{ ...player, isOp: true, permissionLevel: 2 }], 4);
  await user.click(screen.getByText("Alex"));
  await user.click(levelSelect());
  await user.click(screen.getByRole("option", { name: "0" }));
  expect(levelSelect()).toHaveTextContent("0");
  await user.click(confirm());
  await waitFor(() => expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(`/api/players/op?uuid=${player.uuid}&level=0`));
  expect(send).toHaveBeenCalledWith("fetch", null);

  act(() => listeners.get("init")?.([{ ...player, isOp: true, permissionLevel: 0 }]));
  expect(screen.getByTitle(levelLabel)).toHaveTextContent("0");
  await user.click(screen.getByText("Alex"));
  expect(opSwitch()).toBeChecked();
  expect(levelSelect()).toHaveTextContent("0");
});

it("keeps a rejected level change open for retry and discards cancelled edits", async () => {
  const user = await renderPlayers([{ ...player, isOp: true, permissionLevel: 0 }], 4);
  await user.click(screen.getByText("Alex"));
  expect(levelSelect()).toHaveTextContent("0");
  await user.click(levelSelect());
  await user.click(screen.getByRole("option", { name: "2" }));
  api.sendPostRequest.mockRejectedValueOnce({ status: 403 });
  await user.click(confirm());
  await waitFor(() => expect(api.toastError).toHaveBeenCalledOnce());
  expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(`/api/players/op?uuid=${player.uuid}&level=2`);
  expect(levelSelect()).toHaveTextContent("2");
  await user.click(screen.getByText("[dialog.cancel]"));
  await user.click(screen.getByText("Alex"));
  expect(levelSelect()).toHaveTextContent("0");
  await user.click(confirm());
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.sendPostRequest).toHaveBeenCalledOnce();
});

it("only revokes OP when the switch is turned off", async () => {
  const user = await renderPlayers([{ ...player, isOp: true, permissionLevel: 4 }], 3);
  await user.click(screen.getByText("Alex"));
  await user.click(opSwitch());
  expect(screen.queryByLabelText(levelLabel)).not.toBeInTheDocument();
  await user.click(confirm());
  await waitFor(() => expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(`/api/players/deop?uuid=${player.uuid}`));
});

it("keeps the check and plain OP request on servers without permission levels", async () => {
  const user = await renderPlayers([player, { ...player, name: "Steve", uuid: "2", isOp: true }]);
  expect(screen.getByText("Steve").closest("tr")?.querySelector(".lucide-check")).toBeInTheDocument();
  expect(screen.queryByTitle(levelLabel)).not.toBeInTheDocument();
  await user.click(screen.getByText("Alex"));
  await user.click(opSwitch());
  expect(screen.queryByLabelText(levelLabel)).not.toBeInTheDocument();
  await user.click(confirm());
  await waitFor(() => expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith(`/api/players/op?uuid=${player.uuid}`));
});

it.each([false, true])("retries only failed group changes after a partial save (refresh failed: %s)", async (failRefresh) => {
  const user = userEvent.setup();
  const groups: string[] = [];
  api.sendGetRequest.mockImplementation(async (path: string) => {
    if(path === "/api/luckperms/groups") return { groups: [{ name: "vip" }, { name: "staff" }] };
    if(path === "/api/luckperms/users?groupsOnly=1") return { users: [{ uuid: player.uuid, groups: [...groups] }] };
    if(path === `/api/luckperms/users/${player.uuid}`) {
      if(failRefresh && api.sendPostRequest.mock.calls.length === 2) throw { status: 500 };
      const nodes = groups.map((group) => ({ type: "inheritance", value: true, group, contexts: {} }));
      return { user: { nodes } };
    }
    return { maxPlayerCount: 20, whitelist: false };
  });
  api.sendPostRequest
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce({ status: 500 })
    .mockResolvedValueOnce(undefined);

  renderWithSWR(
    <VersionContext value={createMockVersionContext({ luckPerms: true })}>
      <Players />
    </VersionContext>
  );
  await act(async () => listeners.get("init")?.([player]));
  const edit = () => screen.getByRole("button", { name: "[players.action.edit-permission-groups]" });
  await user.click(edit());
  await user.click(await screen.findByRole("switch", { name: "vip" }));
  await user.click(screen.getByRole("switch", { name: "staff" }));
  const save = screen.getByRole("button", { name: "[dialog.save]" });
  groups.push("vip");
  await user.click(save);
  await waitFor(() => expect(api.toastError).toHaveBeenCalledWith(
    { status: 500 },
    "[players.action.edit-permission-groups.error.partial](1,2)",
    expect.any(Array)
  ));
  expect(screen.getByRole("switch", { name: "staff" })).toBeChecked();
  expect(save).toBeEnabled();

  groups.push("staff");
  await user.click(save);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.sendPostRequest.mock.calls.map(([, body]) => body.group)).toEqual(["vip", "staff", "staff"]);
  expect(await screen.findByText("+1")).toBeInTheDocument();
  expect(send).not.toHaveBeenCalledWith("fetch", null);

  groups.pop();
  await user.click(edit());
  await waitFor(() => expect(screen.getByRole("switch", { name: "staff" })).not.toBeChecked());
  expect(screen.getByRole("switch", { name: "vip" })).toBeChecked();
});

it("updates the dashboard and player whitelist status together without reading the old server value", async () => {
  function WhitelistStatus() {
    const { data } = useServerInfo();

    return <output>{String(data?.whitelist)}</output>;
  }

  api.sendGetRequest.mockImplementation(async (path: string) => (
    path === "/api/whitelist" ? { whitelist: [] } : { whitelist: false, maxPlayerCount: 20 }
  ));
  const user = userEvent.setup();
  renderWithSWR(
    <>
      <WhitelistStatus />
      <Players />
    </>
  );
  expect(await screen.findByText("false")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "[players.enable-whitelist]" }));
  expect(await screen.findByText("true")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "[players.edit-whitelist]" }));
  await user.click(await screen.findByRole("button", { name: "[players.disable-whitelist]" }));
  expect(await screen.findByText("false")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "[players.enable-whitelist]" })).toBeInTheDocument();
  expect(api.sendGetRequest).toHaveBeenCalledTimes(3);
  expect(send.mock.calls).toEqual([["fetch", null], ["fetch", null]]);
});

it("locks the whitelist until the write completes and preserves the draft on failure", async () => {
  const user = userEvent.setup();
  const save = Promise.withResolvers<void>();
  api.sendGetRequest.mockImplementation(async (path: string) => (
    path === "/api/whitelist" ? { whitelist: [] } : { whitelist: true, maxPlayerCount: 20 }
  ));
  api.sendPostRequest.mockReturnValueOnce(save.promise).mockResolvedValueOnce(undefined);
  renderWithSWR(<Players />);
  await user.click(await screen.findByRole("button", { name: "[players.edit-whitelist]" }));
  const editor = await screen.findByTestId("monaco-editor");
  const button = screen.getByText("[dialog.save]");
  const draft = JSON.stringify([{ name: player.name, uuid: player.uuid }]);
  fireEvent.change(editor, { target: { value: draft } });
  await user.click(button);
  expect(editor).toHaveAttribute("readonly");
  expect(button).toBeDisabled();
  await user.click(button);
  await user.keyboard("{Escape}");
  expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith("/api/whitelist/write", JSON.parse(draft));
  await act(async () => save.reject({ status: 500 }));
  expect(editor).toHaveValue(draft);
  expect(editor).not.toHaveAttribute("readonly");
  expect(button).toBeEnabled();
  await user.click(button);
  expect(screen.queryByTestId("monaco-editor")).not.toBeInTheDocument();
});

it("refreshes a confirmed OP change without losing the failed whitelist change", async () => {
  const user = await renderPlayers([{ ...player, isWhitelisted: false }]);
  api.sendPostRequest.mockResolvedValueOnce(undefined).mockRejectedValueOnce({ status: 500 });
  await user.click(screen.getByText("Alex"));
  await user.click(opSwitch());
  const whitelist = screen.getByLabelText("[players.edit.form.whitelist.label]");
  await user.click(whitelist);
  await user.click(confirm());
  await waitFor(() => expect(send).toHaveBeenCalledWith("fetch", null));
  await act(async () => listeners.get("init")?.([{ ...player, isOp: true, isWhitelisted: false }]));
  expect(whitelist).toBeChecked();
  await user.click(confirm());
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.sendPostRequest.mock.calls.map(([path]) => path)).toEqual([
    `/api/players/op?uuid=${player.uuid}`,
    `/api/whitelist/add?name=Alex&uuid=${player.uuid}`,
    `/api/whitelist/add?name=Alex&uuid=${player.uuid}`
  ]);
});

it("refreshes LuckPerms badges without waiting for a socket response or requesting them twice", async () => {
  const user = userEvent.setup();
  const memberships = vi.fn().mockResolvedValueOnce({ users: [] }).mockResolvedValue({
    users: [{ uuid: player.uuid, groups: ["vip"] }]
  });
  api.sendGetRequest.mockImplementation(async (path: string) => (
    path === "/api/luckperms/users?groupsOnly=1" ? memberships() : { maxPlayerCount: 20, whitelist: false }
  ));
  renderWithSWR(
    <VersionContext value={createMockVersionContext({ luckPerms: true })}>
      <Players />
    </VersionContext>
  );
  await act(async () => listeners.get("init")?.([player]));
  expect(memberships).toHaveBeenCalledOnce();
  await user.click(screen.getAllByTitle("[players.action.refresh]")[0]);
  expect(await screen.findByText("vip")).toBeVisible();
  await act(async () => listeners.get("init")?.([player]));
  expect(memberships).toHaveBeenCalledTimes(2);
});

it("waits for both LuckPerms queries before editing a cached membership", async () => {
  const user = userEvent.setup();
  const groups = Promise.withResolvers<void>();
  const membership = Promise.withResolvers<void>();
  const readGroups = vi.fn().mockResolvedValueOnce(undefined).mockReturnValue(groups.promise);
  const readUser = vi.fn().mockResolvedValueOnce(false).mockReturnValue(membership.promise.then(() => true));
  api.sendGetRequest.mockImplementation(async (path: string) => {
    if(path === "/api/luckperms/groups") {
      await readGroups();
      return { groups: [{ name: "vip" }] };
    }
    if(path === `/api/luckperms/users/${player.uuid}`) {
      const nodes = await readUser() ? [{ type: "inheritance", value: true, group: "vip", contexts: {} }] : [];
      return { user: { nodes } };
    }
    if(path === "/api/luckperms/users?groupsOnly=1") return { users: [] };
    return { whitelist: false, maxPlayerCount: 20 };
  });
  renderWithSWR(
    <VersionContext value={createMockVersionContext({ luckPerms: true })}>
      <Players />
    </VersionContext>
  );
  await act(async () => listeners.get("init")?.([player]));
  const edit = screen.getByRole("button", { name: "[players.action.edit-permission-groups]" });
  await user.click(edit);
  expect(await screen.findByRole("switch", { name: "vip" })).not.toBeChecked();
  await user.click(screen.getByText("[dialog.cancel]"));
  await user.click(edit);
  await waitFor(() => expect(readUser).toHaveBeenCalledTimes(2));
  expect(readGroups).toHaveBeenCalledTimes(2);
  const vip = () => screen.queryByRole("switch", { name: "vip" });
  if(vip()) expect(vip()).toBeDisabled();
  await act(async () => membership.resolve());
  if(vip()) expect(vip()).toBeDisabled();
  await act(async () => groups.resolve());
  expect(vip()).toBeEnabled();
  expect(vip()).toBeChecked();
  expect(screen.getByText("[dialog.save]")).toBeDisabled();
  expect(api.sendPostRequest).not.toHaveBeenCalled();
});
