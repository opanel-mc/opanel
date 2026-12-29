import type { EconomyAccount, EconomyResponse } from "@/lib/types";
import { type ReactElement, type ReactNode, cloneElement } from "react";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import { VersionContext } from "@/contexts/api-context";
import { createMockVersionContext } from "@/test/contexts-helper";
import { mockUseIsMobile } from "@/test/test-helper";
import { getBalanceDistribution } from "./balance-chart-card";
import Economy from "./page";

afterEach(() => cleanup());

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  sendGetRequest: get,
  sendPostRequest: post
}));

vi.mock("../sub-page", () => ({
  SubPage: ({ children }: { children: ReactNode }) => <div>{children}</div>
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/panel/economy",
  useRouter: () => ({ replace: vi.fn() })
}));

vi.mock("recharts", async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number, height: number }> }) => (
    cloneElement(children, { width: 640, height: 192 })
  )
}));

const offlineUuid = "adcc6e36-4a25-4c27-a78d-9497f7128764";
const noAccount: EconomyAccount = {
  uuid: "af63d819-10ec-4a8d-82ca-0fea4802868f",
  name: "Robin",
  isOnline: false,
  status: "NO_ACCOUNT"
};
const economy: EconomyResponse = {
  totalBalance: "10.00 coins",
  provider: "TestEconomy",
  currencyUnit: "coin",
  fractionalDigits: 2,
  accounts: [
    noAccount,
    {
      uuid: "zero",
      name: "Zero",
      isOnline: true,
      status: "AVAILABLE",
      balance: 0,
      formattedBalance: "0.00 coins"
    },
    {
      uuid: "negative",
      isOnline: false,
      status: "AVAILABLE",
      balance: -2,
      formattedBalance: "-2.00 coins"
    },
    {
      uuid: offlineUuid,
      name: "Alex",
      isOnline: false,
      status: "AVAILABLE",
      balance: 12,
      formattedBalance: "12.00 coins"
    }
  ]
};

function renderPage(enabled = true) {
  return renderWithSWR(
    <VersionContext value={createMockVersionContext({ economy: enabled })}>
      <Economy />
    </VersionContext>
  );
}

async function openDialog(action: "deposit" | "withdraw") {
  const user = userEvent.setup();
  renderPage();
  const row = await screen.findByRole("row", { name: /Alex/ });
  const label = `[economy.${action}]`;
  await user.click(within(row).getByRole("button", { name: label }));
  const dialog = within(screen.getByRole("dialog"));
  return {
    user,
    input: dialog.getByLabelText("[economy.form.amount.label]"),
    submit: dialog.getByRole("button", { name: label })
  };
}

describe("economy page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseIsMobile();
    get.mockResolvedValue(economy);
    post.mockResolvedValue(undefined);
  });

  it("does not request balances when the server has no economy", () => {
    renderPage(false);
    expect(screen.getByText("[economy.error.503]")).toBeVisible();
    expect(get).not.toHaveBeenCalled();
  });

  it("shows cached balances but prevents adjustments until the current request succeeds", async () => {
    const { rerender } = renderPage();
    await screen.findByText("12.00 coins");
    rerender(<></>);
    const load = Promise.withResolvers<EconomyResponse>();
    get.mockReturnValueOnce(load.promise);
    rerender(
      <VersionContext value={createMockVersionContext({ economy: true })}>
        <Economy />
      </VersionContext>
    );
    expect(get).toHaveBeenCalledTimes(2);
    const row = within(screen.getByRole("row", { name: /Alex/ }));
    expect(row.getByText("12.00 coins")).toBeVisible();
    expect(row.getByRole("button", { name: "[economy.deposit]" })).toBeDisabled();
    expect(row.getByRole("button", { name: "[economy.withdraw]" })).toBeDisabled();
    fireEvent.click(row.getByRole("button", { name: "[economy.deposit]" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => load.resolve(economy));
    expect(row.getByRole("button", { name: "[economy.deposit]" })).toBeEnabled();
    expect(row.getByRole("button", { name: "[economy.withdraw]" })).toBeEnabled();
  });

  it("sorts players without accounts last and only offers to create an account for them", async () => {
    renderPage();
    expect(await screen.findByText("10.00 coins")).toBeVisible();
    expect(get).toHaveBeenCalledWith("/api/economy");
    expect(screen.getByText("TestEconomy")).toBeVisible();
    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Alex");
    expect(rows[1]).toHaveTextContent("[online-badge.offline]");
    expect(rows[2]).toHaveTextContent("0.00 coins");
    expect(within(rows[2]).getByRole("button", { name: "[economy.deposit]" })).toBeEnabled();
    expect(rows[3]).toHaveTextContent("-2.00 coins");
    expect(rows[4]).toHaveTextContent("Robin");
    expect(within(rows[4]).getByText("[economy.no-account]")).toBeVisible();
    expect(within(rows[4]).queryByRole("button", { name: "[economy.deposit]" })).not.toBeInTheDocument();
    expect(within(rows[4]).queryByRole("button", { name: "[economy.withdraw]" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "[economy.create-account]" })).toBeEnabled();
    expect(post).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("[economy.balance]"));
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("-2.00 coins");
    expect(screen.getAllByRole("row")[4]).toHaveTextContent("Robin");
  });

  it("shows an offline player on a server without any accounts and lets the admin cancel creation", async () => {
    const user = userEvent.setup();
    get.mockResolvedValueOnce({ ...economy, accounts: [noAccount], totalBalance: "0.00 coins" });
    renderPage();
    expect(await screen.findByText("Robin")).toBeVisible();
    expect(screen.getByText("0.00 coins")).toBeVisible();
    expect(screen.getByText("[table.empty]")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "[economy.create-account]" }));
    expect(screen.getByText("[economy.create-account.alert.title]")).toBeVisible();
    expect(screen.getByText("[economy.create-account.alert.description](Robin)")).toBeVisible();
    await user.click(screen.getByText("[dialog.cancel]"));
    expect(post).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("creates an account once by UUID and reloads the provider's initial balance", async () => {
    const user = userEvent.setup();
    const pending = Promise.withResolvers<void>();
    post.mockReturnValueOnce(pending.promise);
    renderPage();
    const create = await screen.findByRole("button", { name: "[economy.create-account]" });
    await user.click(create);
    expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByText("[dialog.confirm]"));
    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/economy/create-account?uuid=${noAccount.uuid}`);
    expect(create).toBeDisabled();
    expect(get).toHaveBeenCalledTimes(1);

    const created: EconomyAccount = {
      ...noAccount,
      status: "AVAILABLE",
      balance: 50,
      formattedBalance: "50.00 coins"
    };
    get.mockResolvedValueOnce({
      ...economy,
      totalBalance: "60.00 coins",
      accounts: [created, ...economy.accounts.slice(1)]
    });
    pending.resolve();
    expect(await screen.findByText("60.00 coins")).toBeVisible();
    const row = within(screen.getByRole("row", { name: /Robin/ }));
    expect(row.getByText("50.00 coins")).toBeVisible();
    expect(row.getByRole("button", { name: "[economy.deposit]" })).toBeEnabled();
    expect(row.getByRole("button", { name: "[economy.withdraw]" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "[economy.create-account]" })).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("reports a rejected creation without assuming a balance", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce({ status: 409 });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "[economy.create-account]" }));
    await user.click(screen.getByText("[dialog.confirm]"));
    expect(toast.error).toHaveBeenCalledWith("[economy.create-account.error]", {
      description: "[economy.create-account.error.409]"
    });
    expect(screen.getByText("[economy.no-account]")).toBeVisible();
    expect(screen.getByRole("button", { name: "[economy.create-account]" })).toBeEnabled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows player names without a UUID or copy button and labels unnamed players", async () => {
    renderPage();
    const row = await screen.findByRole("row", { name: /Alex/ });
    const name = within(row).getAllByRole("cell")[0];
    expect(name).toHaveTextContent(/^Alex$/);
    expect(within(name).queryByRole("button")).not.toBeInTheDocument();
    expect(row).not.toHaveTextContent(offlineUuid);
    expect(screen.getByText("<[players.unnamed]>")).toBeVisible();
  });

  it("keeps a separate online column on mobile and filters by name or UUID without changing the chart", async () => {
    mockUseIsMobile(true);
    renderPage();
    const input = await screen.findByLabelText("[players.search.placeholder]");
    expect(screen.getByText("[players.player-list.columns.is-online]")).toBeVisible();
    const bars = document.querySelectorAll(".recharts-bar-rectangle").length;
    expect(bars).toBeGreaterThan(0);
    for(const value of [" alex ", "ADCC6E36"]) {
      fireEvent.change(input, { target: { value } });
      expect(screen.getAllByRole("row")).toHaveLength(2);
      const cells = screen.getAllByRole("cell");
      expect(cells[0]).toHaveTextContent(/^Alex$/);
      expect(within(cells[0]).getByAltText("Alex")).toBeVisible();
      expect(cells[1]).toHaveTextContent("[online-badge.offline]");
      expect(screen.getByText("10.00 coins")).toBeVisible();
      expect(document.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(bars);
    }
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("reports a failed load and allows retrying an empty economy", async () => {
    get.mockRejectedValueOnce({ status: 500 }).mockResolvedValueOnce({ ...economy, accounts: [], totalBalance: "0" });
    renderPage();
    expect(await screen.findByText("[economy.fetch.error]")).toBeVisible();
    expect(toast.error).toHaveBeenCalledWith("[economy.fetch.error]", { description: "[common.error.500]" });
    fireEvent.click(screen.getByRole("button", { name: "[economy.action.refresh]" }));
    expect(await screen.findByText("[players.empty]")).toBeVisible();
    expect(screen.getByText("[table.empty]")).toBeVisible();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each(["deposit", "withdraw"] as const)("submits an offline %s and reloads the economy", async (action) => {
    const { user, input, submit } = await openDialog(action);
    expect(screen.getByText("[economy.adjust.description](Alex,12.00 coins)")).toBeVisible();
    const unit = screen.getByText("coin");
    expect(unit).toBeVisible();
    expect(input).toHaveAccessibleDescription("coin");
    await user.click(unit);
    expect(input).toHaveFocus();
    await user.type(input, "1.250");
    const updated = action === "deposit" ? "11.25 coins" : "8.75 coins";
    get.mockResolvedValueOnce({ ...economy, totalBalance: updated });
    await user.click(submit);
    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/economy/${action}?uuid=${offlineUuid}`, { amount: 1.25 });
    expect(await screen.findByText(updated)).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("clears the amount when reopening a cancelled adjustment from the same row", async () => {
    const { user, input } = await openDialog("deposit");
    await user.type(input, "25");
    await user.click(screen.getByRole("button", { name: "[dialog.cancel]" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const row = within(screen.getByRole("row", { name: /Alex/ }));
    await user.click(row.getByRole("button", { name: "[economy.deposit]" }));
    expect(screen.getByLabelText("[economy.form.amount.label]")).toHaveValue("");
    expect(post).not.toHaveBeenCalled();
  });

  it("leaves the amount input usable when the provider has no currency unit", async () => {
    get.mockResolvedValueOnce({ ...economy, currencyUnit: "" });
    const { user, input, submit } = await openDialog("deposit");
    expect(input).not.toHaveAttribute("aria-describedby");
    await user.type(input, "2");
    await user.click(submit);
    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/economy/deposit?uuid=${offlineUuid}`, { amount: 2 });
  });

  it("rejects invalid, rounded and over-precision amounts without sending a request", async () => {
    const { user, input, submit } = await openDialog("deposit");
    for(const value of ["0", "-1", "0x10", "1e300", "9007199254740993", "2.345"]) {
      fireEvent.change(input, { target: { value } });
      await user.click(submit);
      expect(input).toHaveAttribute("aria-invalid", "true");
    }
    expect(screen.getByText("[economy.form.amount.precision](2)")).toBeVisible();
    expect(input).toHaveAccessibleDescription("[economy.form.amount.precision](2)");
    expect(post).not.toHaveBeenCalled();
  });

  it("keeps the entered amount when the provider rejects a withdrawal", async () => {
    post.mockRejectedValueOnce({ status: 409, response: { data: { error: "Insufficient funds" } } });
    const { user, input, submit } = await openDialog("withdraw");
    await user.type(input, "20");
    await user.click(submit);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("[economy.withdraw.error]", {
      description: "Insufficient funds"
    }));
    expect(input).toHaveValue("20");
    expect(submit).toBeEnabled();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("prevents a second submission while the first request is pending", async () => {
    const pending = Promise.withResolvers<void>();
    post.mockReturnValueOnce(pending.promise);
    const { user, input, submit } = await openDialog("deposit");
    await user.type(input, "5");
    await user.click(submit);
    expect(submit).toBeDisabled();
    expect(input).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.click(submit);
    expect(post).toHaveBeenCalledTimes(1);
    pending.resolve();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("accepts fractional amounts without a precision limit", async () => {
    get.mockResolvedValueOnce({ ...economy, fractionalDigits: -1 });
    const { user, input, submit } = await openDialog("deposit");
    await user.type(input, "0.0000001");
    await user.click(submit);
    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/economy/deposit?uuid=${offlineUuid}`, { amount: 1e-7 });
  });

  it("allows only whole amounts for integer currency", async () => {
    get.mockResolvedValueOnce({ ...economy, fractionalDigits: 0 });
    const { user, input, submit } = await openDialog("withdraw");
    await user.type(input, "2.01");
    await user.click(submit);
    expect(post).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input, "2.00");
    await user.click(submit);
    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/economy/withdraw?uuid=${offlineUuid}`, { amount: 2 });
  });
});

describe("balance distribution", () => {
  function accountWithBalance(balance: number, i: number): EconomyAccount {
    return {
      uuid: String(i),
      isOnline: false,
      status: "AVAILABLE",
      balance,
      formattedBalance: String(balance)
    };
  }

  it("counts each balance once, separating debt and zero and skipping players without accounts", () => {
    const accounts = [noAccount, ...[-1, 0, 0.01, 0.02, 0.03, 0.1].map(accountWithBalance)];
    expect(getBalanceDistribution(accounts).map(({ players }) => players)).toEqual([1, 1, 2, 1, 0, 0, 1]);
  });

  it("handles an empty server or no positive balances", () => {
    expect(getBalanceDistribution([])).toEqual([]);
    expect(getBalanceDistribution(economy.accounts.slice(0, 3)).map(({ players }) => players)).toEqual([1, 1]);
  });

  it("counts all balances in a large player history", () => {
    const accounts = new Array<EconomyAccount>(600_000).fill(accountWithBalance(1, 0));
    accounts.push(accountWithBalance(5, 1));
    const ranges = getBalanceDistribution(accounts);
    expect(ranges.map(({ players }) => players)).toEqual([600_000, 0, 0, 0, 1]);
  });

  it("includes the largest balance even if the last boundary rounds down", () => {
    const ranges = getBalanceDistribution([accountWithBalance(0.35000000000000003, 0)]);
    expect(ranges.at(-1)?.players).toBe(1);
  });
});
