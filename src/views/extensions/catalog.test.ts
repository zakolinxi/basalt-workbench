import { describe, expect, it } from "vitest";
import { extensionLists, serverLocation, serverStatus } from "./catalog";
import type {
  Skill,
  McpServer,
  InstalledPlugin,
  ToolInfo,
} from "../../lib/types";
const skills = [
  {
    id: "s",
    name: "notes",
    description: "Review workflows",
    enabled: false,
    pluginId: "one",
  },
  { id: "t", name: "notes", enabled: true },
] as Skill[];
const servers = [
  {
    id: "m",
    name: "local docs",
    transport: "http",
    url: "https://user:secret@example.org/rpc?key=SENSITIVE",
    enabled: false,
    status: "ready",
    pluginId: "one",
  },
] as McpServer[];
const packs = [
  { id: "one", name: "Studio", description: "Documents", version: "2.0" },
] as InstalledPlugin[];
const tools = [
  { name: "a", source: "mcp", server: "local docs" },
  { name: "b", source: "builtin" },
] as ToolInfo[];
describe("extension catalogs", () => {
  it("filters by ownership rather than a shared display name", () =>
    expect(
      extensionLists(
        skills,
        servers,
        packs,
        tools,
        "notes",
        "disabled",
        "one",
      ).skills.map((s) => s.id),
    ).toEqual(["s"]));
  it("searches descriptions and component names across the selected catalog", () => {
    expect(
      extensionLists(skills, servers, packs, tools, "sTuDio review", "all")
        .skills,
    ).toHaveLength(1);
    expect(
      extensionLists(skills, servers, packs, tools, "local docs", "all")
        .plugins,
    ).toHaveLength(1);
  });
  it("filters tools by source and does not index connection secrets", () => {
    expect(
      extensionLists(skills, servers, packs, tools, "", "mcp").registry.map(
        (t) => t.name,
      ),
    ).toEqual(["a"]);
    expect(
      extensionLists(skills, servers, packs, tools, "SENSITIVE", "all").mcp,
    ).toEqual([]);
  });
  it("displays only an HTTP origin and treats disabled state as authoritative", () => {
    expect(serverLocation(servers[0])).toBe("https://example.org");
    expect(
      serverLocation({
        ...servers[0],
        transport: "stdio",
        command: "worker --token private",
      }),
    ).toBe("stdio");
    expect(serverStatus(servers[0])).toBe("已停用");
    expect(serverStatus({ ...servers[0], enabled: true })).toBe("上次发现成功");
  });
});
