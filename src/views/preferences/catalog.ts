import type { Preferences } from "../../lib/preferences";

export const categories = [
  {
    id: "appearance",
    title: "外观与编辑器",
    subtitle: "调整工作台的配色、排版与阅读体验。",
  },
  {
    id: "routing",
    title: "模型路由",
    subtitle: "按任务选择供应商与模型，会话中手动选择的模型优先。",
  },
  {
    id: "agent",
    title: "Agent 与审批",
    subtitle: "决定哪些操作需要批准，以及如何隔离和审查变更。",
  },
  {
    id: "recovery",
    title: "故障恢复",
    subtitle: "控制 Agent 请求失败后的等待、重试与备用模型。",
  },
  {
    id: "remote",
    title: "手机连接",
    subtitle: "管理本机的远程网关和配对设备。",
  },
  {
    id: "system",
    title: "系统与数据",
    subtitle: "配置默认终端、网络请求与本地存储。",
  },
] as const;
export type Category = (typeof categories)[number]["id"];
type Group = {
  id: string;
  category: Category;
  title: string;
  terms: string;
  fields: (keyof Preferences)[];
};
export const groups = [
  {
    id: "display",
    category: "appearance",
    title: "工作台外观",
    terms:
      "主题 配色 外观 直角 圆角 深色 浅色 跟随系统 玄武 森林 薄荷 蜜蜂 羊皮纸 雾蓝 鸢紫 ocean iris theme palette dark light system colors corners",
    fields: ["theme", "palette", "cornerStyle"],
  },
  {
    id: "reading",
    category: "appearance",
    title: "语言与字号",
    terms:
      "界面语言 中文 英文 日语 韩语 字体 聊天 对话 编辑器 Monaco font size language English 日本語 한국어",
    fields: ["language", "editorFontSize", "chatFontSize"],
  },
  {
    id: "chat-routes",
    category: "routing",
    title: "对话与工具",
    terms:
      "默认聊天 Agent 规划 执行 代码审查 视觉理解 provider model chat plan execute review vision",
    fields: ["chat", "agentPlan", "agentExecute", "review", "vision"],
  },
  {
    id: "image-routes",
    category: "routing",
    title: "图像生成与编辑",
    terms: "生图 图片 参考图 绘图 image edit generation",
    fields: ["image", "imageEdit"],
  },
  {
    id: "permissions",
    category: "agent",
    title: "审批策略",
    terms:
      "权限 自动审批 完全访问 每次询问 写入 命令 permission approval ask full",
    fields: ["approval"],
  },
  {
    id: "isolation",
    category: "agent",
    title: "审查与隔离",
    terms: "独立自动审查 Git 分支隔离 branch auto review isolation",
    fields: ["autoReview", "agentBranchIsolation"],
  },
  {
    id: "retry",
    category: "recovery",
    title: "重试策略",
    terms: "自动重试 退避时间 毫秒 重试次数 retry backoff 429 5xx",
    fields: ["maxRetries", "backoffMs"],
  },
  {
    id: "fallback",
    category: "recovery",
    title: "备用路由",
    terms: "降级供应商 降级模型 故障转移 fallback provider",
    fields: ["fallback"],
  },
  {
    id: "pairing",
    category: "remote",
    title: "远程访问",
    terms:
      "手机连接 局域网 二维码 配对码 监听端口 LAN WiFi QR port pairing remote",
    fields: [],
  },
  {
    id: "runtime",
    category: "system",
    title: "终端与网络",
    terms: "终端 Shell PowerShell CMD WSL 请求 User-Agent UA",
    fields: ["terminalShell", "userAgent"],
  },
  {
    id: "storage",
    category: "system",
    title: "安全与数据",
    terms:
      "数据目录 本地路径 凭据 API Key 密钥 安全 项目边界 审批 版本 storage credentials version",
    fields: [],
  },
  {
    id: "shortcuts",
    category: "system",
    title: "快捷键",
    terms: "按键 搜索 保存 快捷键 shortcuts keyboard Ctrl Enter",
    fields: [],
  },
] as const satisfies readonly Group[];
export type GroupId = (typeof groups)[number]["id"];
export function searchSettings(
  query: string,
  translate: (s: string) => string = (s) => s,
) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return groups.filter((group) => {
    const category = categories.find((c) => c.id === group.category)!;
    const tokens = [category.title, group.title, ...group.terms.split(" ")];
    const haystack = [...tokens, ...tokens.map(translate)]
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
