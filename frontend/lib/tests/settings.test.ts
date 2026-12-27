import {
  afterEach, 
  beforeEach, 
  describe, 
  expect, 
  it, 
  vi 
} from "vitest";

const storageKey = "opanel.settings";

async function importSettings() {
  vi.resetModules();
  return import("../settings");
}

function settingsWrites(spy: { mock: { calls: unknown[][] } }): number {
  return spy.mock.calls.filter(([key]) => key === storageKey).length;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("settings storage", () => {
  it("does not rewrite the stored settings when reading repeatedly", async () => {
    const { getSettings } = await importSettings();
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    getSettings("system.language");
    getSettings("terminal.font-size");
    getSettings("state.terminal.history");

    expect(settingsWrites(setItemSpy)).toBe(0);
  });

  it("writes back once when the stored settings are missing keys", async () => {
    localStorage.setItem(storageKey, JSON.stringify({ "system.language": "en-us" }));
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    const { getSettings } = await importSettings();

    expect(settingsWrites(setItemSpy)).toBe(1);
    expect(getSettings("system.language")).toBe("en-us");
    expect(getSettings("terminal.font-size")).toBe(12);
    expect(settingsWrites(setItemSpy)).toBe(1);

    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    expect(stored["system.language"]).toBe("en-us");
    expect(stored["terminal.font-size"]).toBe(12);
  });

  it("persists changeSettings once and serves the new value afterwards", async () => {
    const { changeSettings, getSettings } = await importSettings();
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    changeSettings("system.language", "en-us");
    expect(settingsWrites(setItemSpy)).toBe(1);
    expect(getSettings("system.language")).toBe("en-us");

    setItemSpy.mockClear();
    expect(getSettings("system.language")).toBe("en-us");
    expect(settingsWrites(setItemSpy)).toBe(0);
  });

  it("resetSettings updates the cached snapshot", async () => {
    const { changeSettings, getSettings, resetSettings } = await importSettings();

    changeSettings("system.language", "en-us");
    resetSettings();

    expect(getSettings("system.language")).toBe("zh-cn");
    expect(getSettings("terminal.font-size")).toBe(12);
  });

  it("does not clobber settings saved by another tab when changing a key", async () => {
    const { changeSettings, getSettings } = await importSettings();
    expect(getSettings("system.language")).toBe("zh-cn");

    // Another tab saves command history; the storage event has not been delivered yet
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    stored["state.terminal.history"] = ["say from another tab"];
    localStorage.setItem(storageKey, JSON.stringify(stored));

    changeSettings("terminal.font-size", 14);

    const persisted = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    expect(persisted["state.terminal.history"]).toEqual(["say from another tab"]);
    expect(persisted["terminal.font-size"]).toBe(14);
    expect(getSettings("terminal.font-size")).toBe(14);
  });

  it("keeps the cached snapshot consistent with storage when the write fails", async () => {
    const { changeSettings, getSettings, resetSettings } = await importSettings();
    changeSettings("system.language", "en-us");
    expect(getSettings("system.language")).toBe("en-us");

    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => changeSettings("system.language", "zh-cn")).toThrow();
    expect(() => resetSettings()).toThrow();
    setItemSpy.mockRestore();

    expect(getSettings("system.language")).toBe("en-us");
    const persisted = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    expect(persisted["system.language"]).toBe("en-us");
  });

  it("invalidates the cached snapshot when another tab updates the storage", async () => {
    const { getSettings } = await importSettings();
    expect(getSettings("system.language")).toBe("zh-cn");

    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    stored["system.language"] = "en-us";
    localStorage.setItem(storageKey, JSON.stringify(stored));
    window.dispatchEvent(new StorageEvent("storage", { key: storageKey }));

    expect(getSettings("system.language")).toBe("en-us");
  });
});
