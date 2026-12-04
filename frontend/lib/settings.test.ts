import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storageKey = "opanel.settings";

async function importSettings() {
  vi.resetModules();
  return import("./settings");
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
