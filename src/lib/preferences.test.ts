import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import {
  editDraft,
  initialRoute,
  preferencesOf,
  routeIssue,
  settingsWithDraft,
} from "./preferences";
import { useAppStore as store } from "./store";
import { searchSettings } from "../views/preferences/catalog";
import type { Provider, Settings } from "./types";

const defaults = structuredClone(store.getState().settings);
const cloud = {
  id: "cloud",
  category: "chat",
  enabled: true,
  models: [
    {
      id: "text",
      capabilities: {
        chat: "verified",
        tools: "unsupported",
        vision: "unsupported",
      },
    },
    {
      id: "multi",
      capabilities: {
        chat: "verified",
        tools: "unverified",
        vision: "unverified",
      },
    },
  ],
  defaultChatModel: "text",
  defaultVisionModel: "multi",
} as Provider;

describe("settings editor", () => {
  let server: Settings;
  beforeEach(() => {
    server = structuredClone(defaults);
    store.setState({
      settings: structuredClone(defaults),
      providers: [cloud],
      cornerStyle: "round",
      preferenceDraft: {},
      savingPreferences: false,
      preferenceError: null,
    });
    vi.spyOn(api, "settingsGet").mockImplementation(async () =>
      structuredClone(server),
    );
    vi.spyOn(api, "settingsSet").mockImplementation(
      async (s) => (server = structuredClone(s)),
    );
  });
  afterEach(() => vi.restoreAllMocks());
  it("keeps drafts out of runtime and applies nothing on discard", () => {
    store.getState().editPreferences({ approval: "full", theme: "light" });
    store.getState().setView("providers");
    expect(store.getState().preferenceDraft.approval).toBe("full");
    expect(store.getState().settings.autoApproveCommands).toBe(false);
    store.getState().discardPreferences();
    expect(store.getState().preferenceDraft).toEqual({});
    expect(api.settingsSet).not.toHaveBeenCalled();
  });
  it("does not persist unsaved approvals when theme is changed from the rail", async () => {
    store.getState().editPreferences({ approval: "full" });
    await store.getState().setTheme("light");
    expect(server.theme).toBe("light");
    expect(server.autoApproveWrites).toBe(false);
    expect(store.getState().preferenceDraft).toEqual({ approval: "full" });
    await store.getState().savePreferences();
    expect(server.autoApproveWrites && server.autoApproveCommands).toBe(true);
    expect(store.getState().preferenceDraft).toEqual({});
  });
  it("rebases individual routes onto the latest saved document", async () => {
    const other = { providerId: "other", model: "v2" };
    server.routing.review = other;
    server.recovery.maxRetries = 5;
    store
      .getState()
      .editPreferences({ vision: { providerId: "cloud", model: "multi" } });
    await store.getState().savePreferences();
    expect(server.routing.review).toEqual(other);
    expect(server.recovery.maxRetries).toBe(5);
    expect(server.routing.vision.model).toBe("multi");
  });
  it("retains the draft on failure and permits retry", async () => {
    vi.mocked(api.settingsSet).mockRejectedValueOnce(new Error("offline"));
    store.getState().editPreferences({ editorFontSize: 19 });
    await store.getState().savePreferences();
    expect(store.getState().preferenceError).toBe("offline");
    expect(store.getState().settings.editorFontSize).toBe(
      defaults.editorFontSize,
    );
    expect(store.getState().preferenceDraft.editorFontSize).toBe(19);
    await store.getState().savePreferences();
    expect(server.editorFontSize).toBe(19);
    expect(store.getState().preferenceError).toBeNull();
  });
  it("serializes external actions and ignores duplicate saves", async () => {
    store.getState().editPreferences({ theme: "light" });
    await Promise.all([
      store.getState().savePreferences(),
      store.getState().savePreferences(),
      store.getState().setApprovalMode("auto"),
    ]);
    expect(api.settingsSet).toHaveBeenCalledTimes(2);
    expect(server.theme).toBe("light");
    expect(server.autoApproveWrites).toBe(true);
  });
  it("rejects invalid retry intervals without an RPC", async () => {
    store.getState().editPreferences({ backoffMs: NaN });
    await store.getState().savePreferences();
    expect(store.getState().preferenceError).toContain("10000");
    expect(api.settingsGet).not.toHaveBeenCalled();
  });
  it("discarding a route by returning it to its original value clears the dirty flag", () => {
    const base = preferencesOf(defaults, "round");
    expect(
      editDraft(
        base,
        { chat: { providerId: "cloud", model: "x" } },
        { chat: { ...base.chat } },
      ),
    ).toEqual({});
    const legacy = {
      ...defaults,
      autoApproveCommands: true,
      autoApproveWrites: false,
    };
    expect(
      settingsWithDraft(legacy, { palette: "mint" }).autoApproveWrites,
    ).toBe(false);
    expect(
      settingsWithDraft(legacy, { cornerStyle: "sharp" }),
    ).not.toHaveProperty("cornerStyle");
  });
  it("only suggests suitable models, while allowing unlisted aliases", () => {
    expect(initialRoute("chat", cloud).model).toBe("text");
    expect(initialRoute("vision", cloud).model).toBe("multi");
    expect(initialRoute("agentExecute", cloud).model).toBe("multi");
    expect(initialRoute("image", cloud).providerId).toBe("");
    expect(
      routeIssue("agentExecute", { providerId: "cloud", model: "text" }, [
        cloud,
      ]),
    ).toBeTruthy();
    expect(
      routeIssue("chat", { providerId: "cloud", model: "alias" }, [cloud]),
    ).toBeNull();
    expect(
      routeIssue("chat", { providerId: "cloud", model: "alias" }, [
        { ...cloud, enabled: false },
      ]),
    ).toBeTruthy();
  });
  it("searches setting labels, aliases and translations, not just navigation titles", () => {
    expect(searchSettings("Git 分支").map((g) => g.id)).toEqual(["isolation"]);
    expect(searchSettings("429").map((g) => g.id)).toEqual(["retry"]);
    expect(
      searchSettings("clavier", (s) => (s === "快捷键" ? "clavier" : s)).map(
        (g) => g.id,
      ),
    ).toEqual(["shortcuts"]);
    expect(searchSettings("no-such-option")).toEqual([]);
  });
});
