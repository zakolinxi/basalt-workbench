import { approvalMode, approvalPatch } from "./permissions";
import type {
  ApprovalMode,
  CornerStyle,
  Provider,
  ProviderModel,
  Route,
  Routing,
  Settings,
} from "./types";

// Edit semantic units: a route (including its provider) and a permission mode
// must never be split when rebasing a draft onto a newer settings snapshot.
export type Preferences = Omit<
  Settings,
  "routing" | "recovery" | "autoApproveWrites" | "autoApproveCommands"
> &
  Routing & {
    cornerStyle: CornerStyle;
    approval: ApprovalMode;
    maxRetries: number;
    backoffMs: number;
    fallback: Route;
  };
export type PreferenceDraft = Partial<Preferences>;
export function preferencesOf(
  settings: Settings,
  cornerStyle: CornerStyle,
): Preferences {
  const {
    routing,
    recovery,
    autoApproveCommands,
    autoApproveWrites,
    ...general
  } = settings;
  return {
    ...general,
    ...routing,
    approval: approvalMode(settings),
    cornerStyle,
    maxRetries: recovery.maxRetries,
    backoffMs: recovery.backoffMs,
    fallback: {
      providerId: recovery.fallbackProviderId,
      model: recovery.fallbackModel,
    },
  };
}

function same(
  a: Preferences[keyof Preferences],
  b: Preferences[keyof Preferences],
) {
  return typeof a === "object" && typeof b === "object"
    ? a.providerId === b.providerId && a.model === b.model
    : Object.is(a, b);
}
export function editDraft(
  base: Preferences,
  draft: PreferenceDraft,
  edit: PreferenceDraft,
): PreferenceDraft {
  const next = { ...draft, ...edit };
  for (const key of Object.keys(next) as (keyof Preferences)[]) {
    if (same(next[key]!, base[key])) delete next[key];
  }
  return next;
}
export function settingsWithDraft(
  base: Settings,
  draft: PreferenceDraft,
): Settings {
  const {
    cornerStyle,
    approval,
    fallback,
    maxRetries,
    backoffMs,
    chat,
    agentPlan,
    agentExecute,
    review,
    vision,
    image,
    imageEdit,
    ...general
  } = { ...preferencesOf(base, "round"), ...draft };
  return {
    ...base,
    ...general,
    ...(draft.approval ? approvalPatch(approval) : {}),
    routing: {
      ...base.routing,
      chat,
      agentPlan,
      agentExecute,
      review,
      vision,
      image,
      imageEdit,
    },
    recovery: {
      ...base.recovery,
      maxRetries,
      backoffMs,
      fallbackProviderId: fallback.providerId,
      fallbackModel: fallback.model,
    },
  };
}

export const ROUTE_FIELDS = {
  chat: { title: "默认聊天", cap: "chat" },
  agentPlan: { title: "Agent 规划", cap: "chat" },
  agentExecute: { title: "Agent 执行", cap: "tools" },
  review: { title: "代码审查", cap: "chat" },
  vision: { title: "视觉理解", cap: "vision" },
  image: { title: "图像生成", cap: "imageGen" },
  imageEdit: { title: "图像编辑", cap: "imageEdit" },
  fallback: { title: "降级供应商", cap: "tools" },
} as const;
export type RouteKey = keyof typeof ROUTE_FIELDS;
export const routeCategory = (key: RouteKey) =>
  key === "image" || key === "imageEdit" ? "image" : "chat";
export function compatibleModel(key: RouteKey, model: ProviderModel) {
  return (
    model.capabilities[ROUTE_FIELDS[key].cap] !== "unsupported" &&
    (routeCategory(key) !== "chat" || model.capabilities.chat !== "unsupported")
  );
}
export function initialRoute(key: RouteKey, provider?: Provider): Route {
  if (
    !provider ||
    provider.isTemplate ||
    !provider.enabled ||
    provider.category !== routeCategory(key)
  )
    return { providerId: "", model: "" };
  const defaults =
    key === "vision"
      ? [provider.defaultVisionModel, provider.defaultChatModel]
      : [
          routeCategory(key) === "image"
            ? provider.defaultImageModel
            : provider.defaultChatModel,
        ];
  const models = provider.models.filter((m) => compatibleModel(key, m));
  return {
    providerId: provider.id,
    model:
      defaults.find((id) => models.some((m) => m.id === id)) ||
      models[0]?.id ||
      "",
  };
}
export function routeIssue(key: RouteKey, route: Route, providers: Provider[]) {
  if (!route.providerId) return route.model ? "请先选择供应商" : null;
  const p = providers.find(
    (p) =>
      p.id === route.providerId &&
      !p.isTemplate &&
      p.category === routeCategory(key),
  );
  if (!p?.enabled) return "供应商不可用，请更换或清除路由";
  const modelId =
    route.model.trim() || (key === "fallback" ? p.defaultChatModel : "");
  if (!modelId) return "请选择模型或填写自定义模型 ID";
  const model = p.models.find((m) => m.id === modelId);
  if (model && !compatibleModel(key, model)) return "模型不支持此用途";
  return null; // A gateway may expose aliases not present in its model catalog.
}
export function firstDraftProblem(
  draft: PreferenceDraft,
  providers: Provider[],
): { key: keyof Preferences; message: string } | null {
  if (
    draft.backoffMs !== undefined &&
    (!Number.isInteger(draft.backoffMs) ||
      draft.backoffMs < 100 ||
      draft.backoffMs > 10000)
  )
    return { key: "backoffMs", message: "退避时间须为 100–10000 的整数" };
  if (draft.userAgent && /[\r\n]/.test(draft.userAgent))
    return { key: "userAgent", message: "User-Agent 不能包含换行" };
  for (const k of Object.keys(ROUTE_FIELDS) as RouteKey[]) {
    if (draft[k]) {
      const issue = routeIssue(k, draft[k], providers);
      if (issue) return { key: k, message: issue };
    }
  }
  return null;
}
