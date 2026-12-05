import {
  useId,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from "react";
import { Check, ChevronDown, Monitor, Moon, Sun } from "lucide-react";
import { AgentIdentity } from "../../components/AgentIdentity";
import { resolveTheme, watchSystemTheme } from "../../lib/theme";
import { LANGUAGE_OPTIONS } from "../../lib/i18n";
import {
  type Preferences,
  type PreferenceDraft,
  type RouteKey,
  routeCategory,
  routeIssue,
  initialRoute,
  compatibleModel,
  ROUTE_FIELDS,
} from "../../lib/preferences";
import type { Provider, Route } from "../../lib/types";

export type Edit = (patch: PreferenceDraft) => void;
export function Row({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="pref-row">
      <div>
        <div className="pref-label">{title}</div>
        {note && <p>{note}</p>}
      </div>
      <div className="pref-control">{children}</div>
    </div>
  );
}
export function Choice<T extends string>({
  label,
  value,
  onChange,
  children,
  disabled,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <span className="pref-select">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {children}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}
const themes = [
  { id: "dark", label: "深色", Icon: Moon },
  { id: "light", label: "浅色", Icon: Sun },
  { id: "system", label: "跟随系统", Icon: Monitor },
] as const;
const palettes = [
  { id: "basalt", label: "玄武", color: "#305c50" },
  { id: "forest", label: "森林", color: "#397452" },
  { id: "mint", label: "薄荷", color: "#397d78" },
  { id: "honey", label: "蜜蜂", color: "#927532" },
  { id: "parchment", label: "羊皮纸", color: "#a46a4c" },
  { id: "ocean", label: "雾蓝", color: "#417ba3" },
  { id: "iris", label: "鸢紫", color: "#8264a9" },
] as const;
export function Display({ p, edit }: { p: Preferences; edit: Edit }) {
  const sampleTheme = useSyncExternalStore(
    watchSystemTheme,
    () => resolveTheme(p.theme),
    () => "dark",
  );
  return (
    <>
      <div className="pref-theme-zone">
        <div className="pref-label">主题</div>
        <div className="pref-themes" role="group" aria-label="主题">
          {themes.map(({ id, label, Icon }) => (
            <button
              type="button"
              key={id}
              className="pref-theme"
              aria-pressed={p.theme === id}
              onClick={() => edit({ theme: id })}
            >
              <span className={`pref-mini ${id}`} aria-hidden="true">
                <span className="mini-screen">
                  <i />
                  <b />
                  <em />
                </span>
              </span>
              <span className="pref-theme-name">
                <Icon size={14} />
                {label}
                {p.theme === id && <Check className="pref-tick" size={14} />}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="pref-colors">
        <div className="pref-label">界面配色</div>
        <div className="pref-color-list" role="group" aria-label="界面配色">
          {palettes.map(({ id, label, color }) => (
            <button
              type="button"
              key={id}
              className="pref-color-choice"
              style={{ "--swatch": color } as CSSProperties}
              aria-pressed={p.palette === id}
              onClick={() => edit({ palette: id })}
            >
              <i aria-hidden="true">
                {p.palette === id && <Check size={13} />}
              </i>
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div
          className="palette-sample"
          data-theme={sampleTheme}
          data-palette={p.palette}
        >
          <div className="palette-mini-app" aria-hidden="true">
            <div className="palette-mini-rail">
              <i />
              <i />
              <i />
            </div>
            <div className="palette-mini-chat">
              <div className="palette-mini-agent">
                <AgentIdentity model="workspace" />
              </div>
              <i className="palette-mini-line" />
              <i className="palette-mini-line short" />
              <i className="palette-mini-bubble" />
              <i className="palette-mini-button" />
            </div>
          </div>
          <span className="palette-mini-caption">主题预览 · 保存后应用</span>
        </div>
      </div>
      <Row title="界面圆角" note="仅保存在当前设备。">
        <div className="pref-segment" role="group" aria-label="界面圆角">
          {(
            [
              ["sharp", "直角"],
              ["round", "圆角"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={p.cornerStyle === id}
              onClick={() => edit({ cornerStyle: id })}
            >
              {label}
            </button>
          ))}
        </div>
      </Row>
    </>
  );
}
export function Reading({ p, edit }: { p: Preferences; edit: Edit }) {
  return (
    <>
      <Row title="界面语言" note="不改变模型回复或代码的语言。">
        <Choice
          label="界面语言"
          value={p.language}
          onChange={(language) => edit({ language })}
        >
          {LANGUAGE_OPTIONS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </Choice>
      </Row>
      {(
        [
          ["editorFontSize", "编辑器字号", 10, 24],
          ["chatFontSize", "对话字号", 11, 22],
        ] as const
      ).map(([key, label, min, max]) => (
        <Row key={key} title={label}>
          <div className="pref-slider">
            <input
              aria-label={label}
              type="range"
              min={min}
              max={max}
              value={p[key]}
              onChange={(e) => edit({ [key]: Number(e.target.value) })}
            />
            <output>{p[key]} px</output>
          </div>
        </Row>
      ))}
      <div className="pref-type-preview">
        <span>字号预览</span>
        <code style={{ fontSize: p.editorFontSize }}>
          const workspace = "Basalt";
        </code>
        <p style={{ fontSize: p.chatFontSize }}>打开项目，开始对话。</p>
      </div>
    </>
  );
}
export function RouteRow({
  field,
  value,
  providers,
  onChange,
}: {
  field: RouteKey;
  value: Route;
  providers: Provider[];
  onChange: (r: Route) => void;
}) {
  const id = useId();
  const list = providers.filter(
    (p) => p.category === routeCategory(field) && !p.isTemplate,
  );
  const provider = list.find((p) => p.id === value.providerId);
  const issue = routeIssue(field, value, providers);
  const title = ROUTE_FIELDS[field].title;
  return (
    <div className="pref-route">
      <div className="pref-label">{title}</div>
      <Choice
        label={`${title} · 供应商`}
        value={value.providerId}
        onChange={(v) =>
          onChange(
            initialRoute(
              field,
              list.find((p) => p.id === v),
            ),
          )
        }
      >
        <option value="">未设置</option>
        {!provider && value.providerId && (
          <option disabled value={value.providerId}>
            {value.providerId} · 不可用
          </option>
        )}
        {list.map((p) => (
          <option key={p.id} value={p.id} disabled={!p.enabled}>
            {p.name}
            {!p.enabled ? "（已禁用）" : ""}
          </option>
        ))}
      </Choice>
      <input
        className="input mono"
        aria-label={`${title} · 模型 ID`}
        disabled={!provider?.enabled}
        list={id}
        value={value.model}
        placeholder={provider ? "模型 ID" : "先选择供应商"}
        onChange={(e) => onChange({ ...value, model: e.target.value.trim() })}
      />
      <datalist id={id}>
        {provider?.models
          .filter((m) => compatibleModel(field, m))
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
      </datalist>
      {issue && <p className="pref-route-issue">{issue}</p>}
    </div>
  );
}
