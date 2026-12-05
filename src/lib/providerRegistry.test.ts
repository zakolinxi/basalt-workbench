import { describe, expect, it } from "vitest";
import { catalogAdvice, catalogSearch } from "./providerRegistry";
import type { Provider, ProviderTestResult } from "./types";
const registry = [
  {
    name: "主账户",
    protocol: "openai_responses",
    category: "chat",
    models: [{ id: "demo-gpt", name: "Demo" }],
  },
  { name: "Studio", protocol: "gemini_images", category: "image", models: [] },
] as Provider[];
const result = (
  overrides: Partial<ProviderTestResult> = {},
): ProviderTestResult => ({
  ok: false,
  message: "private response body",
  latencyMs: 3,
  ...overrides,
});
describe("registry search and catalog feedback", () => {
  it("matches model IDs and the protocol across multiple terms", () =>
    expect(catalogSearch(registry, "RESPONSES demo-GPT")).toEqual([
      registry[0],
    ]));
  it("matches image category and does not match other services", () =>
    expect(catalogSearch(registry, "图像 Gemini")).toEqual([registry[1]]));
  it("distinguishes an empty catalog from preserved manual models", () =>
    expect(catalogAdvice(result({ ok: true, discoveredCount: 0 }))).toContain(
      "手动添加",
    ));
  it("only maps structured HTTP errors, including older desktop responses", () => {
    expect(catalogAdvice(result({ httpStatus: 401 }))).toContain("密钥");
    expect(catalogAdvice(result({ httpStatus: 404 }))).toContain("Base URL");
    expect(catalogAdvice(result({ httpStatus: 429 }))).toContain("限流");
    expect(catalogAdvice(result({ message: "401 429 secret" }))).not.toMatch(
      /密钥|限流|secret/,
    );
  });
  it("never describes a successful catalog read as a validated generation", () =>
    expect(catalogAdvice(result({ ok: true }))).toContain("不代表"));
});
