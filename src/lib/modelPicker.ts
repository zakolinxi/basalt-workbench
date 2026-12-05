import type { ModelEndpointView, Provider, ProviderModel, Route, Session } from "./types";

export const routeLabels: Record<ModelEndpointView["selection"], string> = {
  pinned: "手动固定", detected: "实测可用", recommended: "模型推荐", configured: "供应商默认",
};

// Keep provider and model together. In particular, never send a disabled provider's
// saved model ID to the next available provider.
export function composerRoute(providers: Provider[], session: Pick<Session, "providerId" | "model"> | null, route: Route): Route {
  const saved = providers.find(p => p.id === session?.providerId);
  const preset = providers.find(p => p.id === route.providerId);
  const p = saved ?? preset ?? providers[0];
  return { providerId: p?.id ?? "", model: (saved && session?.model) ||
    (preset && p === preset && route.model) || p?.defaultChatModel || p?.models[0]?.id || "" };
}

export function pickerResults(providers: Provider[], browsing: string | undefined, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return providers.flatMap(provider => {
    if (!terms.length && provider.id !== browsing) return [];
    return provider.models.filter(m => {
      const name = `${provider.name} ${m.name} ${m.id}`.toLowerCase();
      return terms.every(term => name.includes(term));
    }).map(model => ({ provider, model }));
  });
}

export function modelUnavailable(model: ProviderModel, mode: "agent" | "chat") {
  if (model.capabilities.chat === "unsupported") return "不支持对话";
  if (mode === "agent" && model.capabilities.tools === "unsupported") return "仅对话 · 无工具调用";
  return null;
}
