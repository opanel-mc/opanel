import type { ReactNode } from "react";
import userEvent from "@testing-library/user-event";
import {
  act,
  cleanup,
  render,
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
  render(<Players />);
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
