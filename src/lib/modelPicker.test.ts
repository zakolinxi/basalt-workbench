import { describe, expect, it } from "vitest";
import { composerRoute, modelUnavailable, pickerResults } from "./modelPicker";
import type { Provider, ProviderModel } from "./types";

const providers = ["cloud", "local"].map(id => ({
  id, name: id, defaultChatModel: `default-${id}`,
  models: [{ id: "shared-id", name: "Sonnet" }, { id: `${id}-alias`, name: "Coding" }],
})) as Provider[];
const route = { providerId: "cloud", model: "cloud-alias" };

describe("composer routes", () => {
  it("keeps a session override over global defaults including custom IDs", () => {
    expect(composerRoute(providers, {providerId: "local", model: "custom"}, route)).toEqual({providerId:"local", model:"custom"});
  });
  it("does not replace the manually selected model on the same provider", () => {
    expect(composerRoute(providers, {providerId:"cloud", model:"shared-id"}, route).model).toBe("shared-id");
  });
  it("uses the mode default until a selection is made", () => {
    expect(composerRoute(providers, null, route)).toEqual(route);
  });
  it("never transfers a stale model ID to another provider", () => {
    expect(composerRoute(providers.slice(1), route, route)).toEqual({providerId:"local", model:"default-local"});
    expect(composerRoute([], null, route)).toEqual({providerId:"", model:""});
  });
});

describe("picker search", () => {
  it("browses one catalog without changing the current session", () => {
    expect(pickerResults(providers, "local", "  ").map(x => x.provider.id)).toEqual(["local", "local"]);
  });
  it("searches across providers without merging identical model IDs", () => {
    expect(pickerResults(providers, "cloud", "sHaRed").map(x => x.provider.id)).toEqual(["cloud", "local"]);
    expect(pickerResults(providers, "cloud", "LOCAL sonnet").map(x => x.model.id)).toEqual(["shared-id"]);
    expect(pickerResults(providers, undefined, "missing")).toEqual([]);
  });
});

it("only blocks known-incompatible models for the selected mode", () => {
  const m = {capabilities:{chat:"verified", tools:"unsupported"}} as ProviderModel;
  expect(modelUnavailable(m, "agent")).toBeTruthy();
  expect(modelUnavailable(m, "chat")).toBeNull();
  m.capabilities.tools = "unverified";
  expect(modelUnavailable(m, "agent")).toBeNull();
});
