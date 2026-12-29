import type { ScheduledTask } from "@/lib/types";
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
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";
import { renderWithSWR } from "@/test/swr-helper";
import { stringToBase64 } from "@/lib/utils";
import Tasks from "./page";

afterEach(() => cleanup());

const api = vi.hoisted(() => ({
  sendGetRequest: vi.fn(),
  sendPostRequest: vi.fn(),
  sendPatchRequest: vi.fn(),
  sendDeleteRequest: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/components/navbar", () => ({ Navbar: () => null }));
vi.mock("@/lib/api", () => api);

const morning: ScheduledTask = {
  id: "a",
  name: stringToBase64("Morning"),
  cron: "0 8 * * *",
  commands: ["say hello"],
  enabled: false
};
const evening = { ...morning, id: "b", name: stringToBase64("Evening"), cron: "0 20 * * *" };
const nameInput = () => screen.getByLabelText("[tasks.form.name.label]");
const saveButton = () => screen.getByRole("button", { name: /\[dialog\.save\]/ });
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

async function openTasks() {
  const user = userEvent.setup();
  renderWithSWR(<Tasks />);
  await screen.findByText("Morning");
  const editor = await screen.findByTestId("monaco-editor");
  return { user, editor };
}

describe("scheduled task operations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.sendGetRequest.mockResolvedValue({ tasks: [morning, evening] });
  });

  it("waits for the current task definition before allowing edits to a cached task", async () => {
    const user = userEvent.setup();
    const load = Promise.withResolvers<{ tasks: ScheduledTask[] }>();
    const { rerender } = renderWithSWR(<Tasks />);
    await screen.findByText("Morning");
    rerender(<></>);
    api.sendGetRequest.mockReturnValueOnce(load.promise);
    rerender(<Tasks />);

    await user.click(screen.getByText("Morning"));
    expect(saveButton()).toBeDisabled();
    expect(nameInput()).toBeDisabled();
    await user.keyboard("{Control>}s{/Control}");
    expect(api.sendPostRequest).not.toHaveBeenCalled();

    const updated = { ...morning, commands: ["say new"], cron: "0 9 * * *" };
    await act(async () => load.resolve({ tasks: [updated] }));
    expect(await screen.findByTestId("monaco-editor")).toHaveValue("say new");
    change(nameInput(), "Renamed");
    await user.click(saveButton());
    expect(api.sendPostRequest).toHaveBeenCalledExactlyOnceWith("/api/tasks/a", {
      name: "Renamed",
      cron: updated.cron,
      commands: updated.commands
    });
  });

  it("keeps a cached definition read-only if validation fails and retries on return", async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithSWR(<Tasks />);
    await screen.findByText("Morning");
    rerender(<></>);
    api.sendGetRequest.mockRejectedValueOnce({ status: 500 });
    rerender(<Tasks />);
    await waitFor(() => expect(api.toastError).toHaveBeenCalledOnce());
    await user.click(screen.getByText("Morning"));
    expect(nameInput()).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    rerender(<></>);
    rerender(<Tasks />);
    await user.click(screen.getByText("Morning"));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(api.sendGetRequest).toHaveBeenCalledTimes(3);
  });

  it("does not duplicate a newly created task already returned by a later list request", async () => {
    const user = userEvent.setup();
    const save = Promise.withResolvers<{ taskId: string }>();
    api.sendGetRequest.mockResolvedValueOnce({ tasks: [] });
    api.sendPostRequest.mockReturnValueOnce(save.promise);
    const { rerender } = renderWithSWR(<Tasks />);
    await screen.findByText("[tasks.create]");
    change(nameInput(), "Morning");
    change(await screen.findByTestId("monaco-editor"), "say hello");
    await user.click(screen.getByRole("button", { name: "[dialog.create]" }));
    expect(api.sendPostRequest).toHaveBeenCalledOnce();
    rerender(<></>);
    rerender(<Tasks />);
    await screen.findByText("Morning");
    await act(async () => save.resolve({ taskId: morning.id }));
    expect(screen.getAllByText("Morning")).toHaveLength(1);
    expect(screen.getAllByRole("switch")[0]).not.toBeChecked();
  });

  it("starts a new draft when the selected cached task disappears during refresh", async () => {
    const user = userEvent.setup();
    const reload = Promise.withResolvers<{ tasks: ScheduledTask[] }>();
    const save = Promise.withResolvers<{ taskId: string }>();
    api.sendPostRequest.mockReturnValueOnce(save.promise);
    const { rerender } = renderWithSWR(<Tasks />);
    await screen.findByText("Morning");
    rerender(<></>);
    api.sendGetRequest.mockReturnValueOnce(reload.promise);
    rerender(<Tasks />);
    await user.click(screen.getByText("Morning"));
    expect(nameInput()).toHaveValue("Morning");
    await act(async () => reload.resolve({ tasks: [evening] }));
    expect(nameInput()).toHaveValue("");
    const editor = await screen.findByTestId("monaco-editor");
    change(nameInput(), "New task");
    change(editor, "say new");
    const create = screen.getByRole("button", { name: "[dialog.create]" });
    await user.click(create);
    expect(create).toBeDisabled();
    await act(async () => save.resolve({ taskId: "new" }));
    expect(nameInput()).toHaveValue("");
    expect(editor).toHaveValue("");
    await user.click(create);
    expect(api.sendPostRequest).toHaveBeenCalledOnce();
  });

  it("blocks creation during initial loading and re-enables it after a failed request", async () => {
    const load = Promise.withResolvers<never>();
    api.sendGetRequest.mockReturnValueOnce(load.promise);
    const user = userEvent.setup();
    renderWithSWR(<Tasks />);
    const create = screen.getByRole("button", { name: "[dialog.create]" });
    expect(create).toBeDisabled();
    expect(nameInput()).toBeDisabled();
    await act(async () => load.reject(new Error("Failed")));
    expect(api.toastError).toHaveBeenCalledTimes(1);
    expect(create).toBeEnabled();
    api.sendPostRequest.mockResolvedValueOnce({ taskId: "new" });
    change(nameInput(), "New task");
    change(await screen.findByTestId("monaco-editor"), "say hello");
    await user.click(create);
    expect(await screen.findByText("New task")).toBeInTheDocument();
    expect(api.sendGetRequest).toHaveBeenCalledExactlyOnceWith("/api/tasks");
  });

  it("saves tasks independently and keeps the submitted draft when a save fails", async () => {
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    api.sendPostRequest.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { user, editor } = await openTasks();
    await user.click(screen.getByText("Morning"));
    change(editor, "say updated");
    await user.click(saveButton());
    expect(saveButton()).toBeDisabled();

    await user.click(screen.getByText("Evening"));
    expect(saveButton()).toBeEnabled();
    change(nameInput(), "Evening draft");
    await user.keyboard("{Control>}s{/Control}");
    await waitFor(() => expect(saveButton()).toBeDisabled());
    await user.click(screen.getByText("Morning"));
    expect(saveButton()).toBeDisabled();
    await user.keyboard("{Control>}s{/Control}");
    expect(api.sendPostRequest).toHaveBeenCalledTimes(2);
    await user.click(screen.getByText("[tasks.create]"));
    expect(screen.getByRole("button", { name: "[dialog.create]" })).toBeEnabled();

    await user.click(screen.getByText("Evening"));
    await act(async () => first.resolve());
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(nameInput()).toHaveValue("Evening draft");
    await act(async () => second.reject(new Error("Save failed")));
    expect(saveButton()).toBeEnabled();
    expect(nameInput()).toHaveValue("Evening draft");
    expect(screen.getByText("Evening")).toBeInTheDocument();
  });

  it("uses the confirmed commands on a follow-up edit after switching back during a save", async () => {
    const save = Promise.withResolvers<void>();
    api.sendPostRequest.mockReturnValueOnce(save.promise);
    const { user, editor } = await openTasks();
    await user.click(screen.getByText("Morning"));
    change(nameInput(), "早晨");
    change(editor, "say updated");
    await user.click(saveButton());
    await user.click(screen.getByText("Evening"));
    await user.click(screen.getByText("Morning"));
    expect(screen.getByTestId("monaco-editor")).toBe(editor);
    expect(editor).toHaveValue("say updated");
    expect(saveButton()).toBeDisabled();
    await act(async () => save.resolve());
    expect(screen.getByText("早晨")).toBeInTheDocument();
    expect(screen.getAllByRole("switch")[0]).not.toBeChecked();
    expect(saveButton()).toBeEnabled();
    change(screen.getByLabelText("[tasks.form.cron.simple.hours]"), "9");
    await user.click(saveButton());
    expect(api.sendPostRequest).toHaveBeenLastCalledWith("/api/tasks/a", {
      name: "早晨", 
      cron: "0 9 * * *", 
      commands: ["say updated"]
    });
    expect(screen.getByText("0 9 * * *")).toBeInTheDocument();
    expect(api.sendGetRequest).toHaveBeenCalledTimes(1);
  });

  it("appends confirmed creations and only clears the submitted draft", async () => {
    const first = Promise.withResolvers<{ taskId: string }>();
    api.sendPostRequest.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ taskId: "new" });
    const { user, editor } = await openTasks();
    change(nameInput(), "公告");
    change(editor, "say hello");
    await user.click(screen.getByRole("button", { name: "[dialog.create]" }));
    expect(api.sendPostRequest).toHaveBeenCalledWith("/api/tasks", {
      name: stringToBase64("公告"), 
      cron: "0 0 * * *", 
      commands: ["say hello"]
    });
    await user.click(screen.getByText("[tasks.create]"));
    change(nameInput(), "Next");
    change(editor, "say next");
    await act(async () => first.resolve({ taskId: "notice" }));
    expect(screen.getByText("公告")).toBeInTheDocument();
    expect(nameInput()).toHaveValue("Next");
    expect(editor).toHaveValue("say next");
    await user.keyboard("{Control>}s{/Control}");
    expect(await screen.findByText("Next")).toBeInTheDocument();
    expect(nameInput()).toHaveValue("");
    expect(editor).toHaveValue("");
    await user.click(screen.getByText("Next"));
    expect(editor).toHaveValue("say next");
    await user.click(saveButton());
    expect(api.sendPostRequest).toHaveBeenLastCalledWith("/api/tasks/new", expect.anything());
    expect(api.sendGetRequest).toHaveBeenCalledTimes(1);
  });

  it.each(["current", "draft", "other"])("removes a deleted row and respects the %s selection", async (selection) => {
    const deletion = Promise.withResolvers<void>();
    api.sendDeleteRequest.mockReturnValueOnce(deletion.promise);
    const { user, editor } = await openTasks();
    await user.click(screen.getByText("Morning"));
    await user.click(screen.getAllByTitle("[tasks.delete]")[0]);
    await user.click(screen.getByRole("button", { name: "[dialog.confirm]" }));
    expect(api.sendDeleteRequest).toHaveBeenCalledExactlyOnceWith("/api/tasks/a");
    expect(saveButton()).toBeDisabled();
    expect(screen.getAllByRole("switch")[0]).toBeDisabled();
    await user.keyboard("{Control>}s{/Control}");
    expect(api.sendPostRequest).not.toHaveBeenCalled();
    if(selection !== "current") {
      await user.click(screen.getByText(selection === "draft" ? "[tasks.create]" : "Evening"));
      change(nameInput(), "Unsaved");
      change(editor, "say draft");
    }
    await act(async () => deletion.resolve());
    expect(screen.queryByText("Morning")).not.toBeInTheDocument();
    expect(nameInput()).toHaveValue(selection === "current" ? "" : "Unsaved");
    expect(editor).toHaveValue(selection === "current" ? "" : "say draft");
    expect(api.sendGetRequest).toHaveBeenCalledTimes(1);
  });

  it("keeps a draft that restores the original commands when toggling a saved task", async () => {
    const { user, editor } = await openTasks();
    await user.click(screen.getByText("Morning"));
    change(editor, "say new");
    await user.click(saveButton());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    change(editor, "say hello");
    await user.click(screen.getAllByRole("switch")[0]);
    expect(screen.getAllByRole("switch")[0]).toBeChecked();
    expect(editor).toHaveValue("say hello");
  });

  it("applies only confirmed toggles and preserves the current draft", async () => {
    const toggle = Promise.withResolvers<void>();
    api.sendPatchRequest.mockReturnValueOnce(toggle.promise).mockRejectedValueOnce(new Error("Failed"));
    const { user, editor } = await openTasks();
    await user.click(screen.getByText("Morning"));
    change(editor, "say draft");
    const [first, second] = screen.getAllByRole("switch");
    await user.click(first);
    expect(first).toBeDisabled();
    expect(first).not.toBeChecked();
    expect(saveButton()).toBeDisabled();
    expect(second).toBeEnabled();
    await act(async () => toggle.resolve());
    expect(first).toBeChecked();
    expect(saveButton()).toBeEnabled();
    expect(editor).toHaveValue("say draft");
    await user.click(first);
    expect(api.sendPatchRequest).toHaveBeenLastCalledWith("/api/tasks/a?enabled=0");
    expect(first).toBeChecked();
    expect(api.toastError).toHaveBeenCalledTimes(1);
    expect(api.sendGetRequest).toHaveBeenCalledTimes(1);
  });
});
