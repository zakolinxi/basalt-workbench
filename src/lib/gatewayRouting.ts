import type { ModelEndpointView, ProviderModel } from "./types";
export const gatewayProtocols = [
  "openai_chat",
  "openai_responses",
  "anthropic",
  "gemini",
] as const;
export const openAITransport = (p: string) =>
  p === "openai_chat" || p === "openai_responses";
// Presentation/validation only. The backend, not this list, decides which adapter runs.
export function availableProtocols(
  configured: string,
  declared: readonly string[] = [],
) {
  if (!openAITransport(configured)) return [configured];
  if (!declared.length) return ["openai_chat", "openai_responses"];
  return gatewayProtocols.filter(
    (p) => p === configured || declared.includes(p),
  );
}
export function reconcilePins(
  models: ProviderModel[],
  configured: string,
  declared: readonly string[],
) {
  const allowed = availableProtocols(configured, declared);
  return models.map((m) =>
    m.protocolOverride && !allowed.includes(m.protocolOverride)
      ? { ...m, protocolOverride: null }
      : m,
  );
}
const reasons = {
  invalid_model_path: "当前模型 ID 无法用于原生接口，不会发起检测。",
  model_pin: "使用此模型保存的固定接口。",
  verified_endpoint: "采用当前供应商和模型的实测结果。",
  declared_family: "模型家族与网关声明支持的接口匹配。",
  official_family: "使用官方地址对应的模型家族建议。",
  unknown_model: "未识别的模型别名，使用供应商默认接口。",
  family_unavailable: "建议接口未启用或不接受此模型 ID，使用默认接口。",
  provider_default: "沿用供应商配置，不根据网关别名猜测协议。",
};
export function routeExplanation(route: ModelEndpointView) {
  return (route.reason && reasons[route.reason]) || "";
}
