import { describe, it, expect } from "vitest";
import {
  availableProtocols,
  reconcilePins,
  routeExplanation,
} from "./gatewayRouting";
import type { ProviderModel, ModelEndpointView } from "./types";
const m = (id: string, p?: string) =>
  ({ id, name: id, protocolOverride: p }) as ProviderModel;
describe("gateway configuration", () => {
  it("keeps legacy OpenAI and native policies", () => {
    expect(availableProtocols("openai_chat")).toEqual([
      "openai_chat",
      "openai_responses",
    ]);
    expect(availableProtocols("ollama", ["anthropic"])).toEqual(["ollama"]);
  });
  it("never offers undeclared protocols in explicit mode", () =>
    expect(
      availableProtocols("openai_chat", ["anthropic", "openai_chat"]),
    ).toEqual(["openai_chat", "anthropic"]));
  it("removes only pins that are no longer authorized", () => {
    const rows = [m("a", "anthropic"), m("b", "openai_chat"), m("c")];
    const next = reconcilePins(rows, "openai_chat", []);
    expect(next[0].protocolOverride).toBeNull();
    expect(next[1]).toBe(rows[1]);
    expect(next[2]).toBe(rows[2]);
    expect(rows[0].protocolOverride).toBe("anthropic");
  });
  it("does not invent a reason when connected to an older desktop", () =>
    expect(
      routeExplanation({ protocol: "openai_chat" } as ModelEndpointView),
    ).toBe(""));
});
