import type { Provider, ProviderTestResult } from "./types";
import { providerProtocolLabel } from "./format";

export function catalogSearch(items: Provider[], query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((p) => {
    const search = [
      p.name,
      providerProtocolLabel(p.protocol),
      p.protocol,
      p.category === "image" ? "图像 image" : "对话 chat",
      ...p.models.map((m) => `${m.name} ${m.id}`),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((w) => search.includes(w));
  });
}
// Keep the actionable diagnosis separate from untrusted upstream text. A missing
// status on an older desktop must not be mistaken for an authentication failure.
export function catalogAdvice(result: ProviderTestResult) {
  if (result.ok)
    return result.discoveredCount === 0
      ? "目录未返回模型；可以手动添加模型 ID。"
      : "目录读取成功不代表模型已通过对话或图像测试。";
  switch (result.httpStatus) {
    case 401:
    case 403:
      return "检查密钥是否有效，以及是否有权读取模型目录。";
    case 404:
    case 405:
      return "检查 Base URL 和协议。若网关不提供目录，可以手动添加模型。";
    case 429:
      return "目录请求受到限流；请稍后手动重试。";
    default:
      return "检查地址、协议及网络连接，然后重新读取目录。";
  }
}
