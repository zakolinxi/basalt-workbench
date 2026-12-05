import type {
  InstalledPlugin,
  McpServer,
  Skill,
  ToolInfo,
} from "../../lib/types";
export type Tab = "skills" | "mcp" | "plugins" | "registry";
export type Filter =
  | "all"
  | "enabled"
  | "disabled"
  | "builtin"
  | "skill"
  | "mcp";
export const tabText = {
  skills: {
    label: "Skills",
    description: "管理可复用的工作流说明，启用前可先阅读内容。",
  },
  plugins: {
    label: "插件包",
    description: "查看本机安装的插件，以及每个包提供的组件。",
  },
  mcp: {
    label: "MCP 服务器",
    description: "分别管理服务器配置、连接和工具调用权限。",
  },
  registry: {
    label: "工具注册表",
    description: "当前注册的工具。MCP 工具来自上次发现结果，不代表服务在线。",
  },
};
export function extensionLists(
  skills: Skill[],
  servers: McpServer[],
  plugins: InstalledPlugin[],
  tools: ToolInfo[],
  query: string,
  filter: Filter,
  owner?: string | null,
) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const names = new Map(plugins.map((p) => [p.id, p.name]));
  // Index ownership once rather than scanning every component for each package.
  const components = new Map<string, string[]>();
  if (terms.length) {
    for (const entry of [...skills, ...servers]) {
      if (!entry.pluginId) continue;
      let entries = components.get(entry.pluginId);
      if (!entries) components.set(entry.pluginId, (entries = []));
      entries.push(entry.name);
    }
  }
  const matches = (...parts: (string | null | undefined)[]) => {
    if (!terms.length) return true;
    const text = parts.filter(Boolean).join(" ").toLowerCase();
    return terms.every((t) => text.includes(t));
  };
  const state = (enabled: boolean) =>
    filter === "all" ||
    (filter === "enabled" && enabled) ||
    (filter === "disabled" && !enabled);
  return {
    skills: skills.filter(
      (s) =>
        (!owner || s.pluginId === owner) &&
        state(s.enabled) &&
        matches(s.name, s.description, names.get(s.pluginId ?? "")),
    ),
    mcp: servers.filter(
      (s) =>
        (!owner || s.pluginId === owner) &&
        state(s.enabled) &&
        matches(s.name, s.transport, names.get(s.pluginId ?? "")),
    ),
    plugins: plugins.filter((p) =>
      matches(
        p.name,
        p.version,
        p.description,
        components.get(p.id)?.join(" "),
      ),
    ),
    registry: tools.filter(
      (t) =>
        (filter === "all" || filter === t.source) &&
        matches(t.name, t.description, t.source, t.server),
    ),
  };
}
export function serverLocation(server: McpServer) {
  if (server.transport === "stdio") {
    const command = server.command.trim();
    const name = command.split(/[\\/]/).pop() || "";
    return !/[\s;&|=]/.test(command) && /^[\p{L}\p{N}_.-]{1,120}$/u.test(name)
      ? name
      : "stdio";
  }
  try {
    return new URL(server.url).origin;
  } catch {
    return "HTTP";
  }
}
export function serverStatus(server: McpServer) {
  if (!server.enabled) return "已停用";
  return (
    (
      {
        ready: "上次发现成功",
        connecting: "正在连接",
        error: "连接失败",
      } as Record<string, string>
    )[server.status] ?? "待连接"
  );
}
