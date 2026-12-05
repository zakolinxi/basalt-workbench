import { useEffect, useRef, useState } from "react";
import {
  CheckCheck,
  ChevronRight,
  Circle,
  Database,
  Monitor,
  Radio,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Waypoints,
  X,
} from "lucide-react";
import { Button } from "../components/ui";
import { TitlebarDrag } from "../components/WindowControls";
import { translateFor } from "../lib/i18n";
import {
  firstDraftProblem,
  preferencesOf,
  type PreferenceDraft,
} from "../lib/preferences";
import { useAppStore } from "../lib/store";
import {
  categories,
  groups,
  searchSettings,
  type Category,
  type GroupId,
} from "./preferences/catalog";
import { PreferenceSection } from "./preferences/PreferenceSection";
import "./preferences/preferences.css";

const icons = {
  appearance: Monitor,
  routing: Waypoints,
  agent: ShieldCheck,
  recovery: RotateCcw,
  remote: Radio,
  system: Database,
};
export function SettingsView() {
  const settings = useAppStore((s) => s.settings);
  const corner = useAppStore((s) => s.cornerStyle);
  const draft = useAppStore((s) => s.preferenceDraft);
  const edit = useAppStore((s) => s.editPreferences);
  const discard = useAppStore((s) => s.discardPreferences);
  const save = useAppStore((s) => s.savePreferences);
  const saving = useAppStore((s) => s.savingPreferences);
  const failure = useAppStore((s) => s.preferenceError);
  const providers = useAppStore((s) => s.providers);
  const version = useAppStore((s) => s.appVersion);
  const [category, setCategory] = useState<Category>("appearance");
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<GroupId | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const p = { ...preferencesOf(settings, corner), ...draft };
  const dirty = Object.keys(draft).length > 0;
  const issue = firstDraftProblem(draft, providers);
  const issueGroup =
    issue &&
    groups.find((g) =>
      (g.fields as readonly (keyof PreferenceDraft)[]).includes(issue.key),
    );
  const searching = Boolean(query.trim());
  const results = searchSettings(query, (s) =>
    translateFor(settings.language, s),
  );
  const current = categories.find((c) => c.id === category)!;
  const groupDirty = (fields: readonly (keyof PreferenceDraft)[]) =>
    fields.some((f) => Object.hasOwn(draft, f));
  const select = (c: Category, group: GroupId | null = null) => {
    setCategory(c);
    setQuery("");
    setTarget(group);
  };
  useEffect(() => {
    const pane = scrollRef.current;
    if (!pane) return;
    if (target && !searching) {
      const dest = pane.querySelector<HTMLElement>(`#pref-${target}`);
      dest?.focus({ preventScroll: true });
      dest?.scrollIntoView({ block: "start" });
    } else pane.scrollTop = 0;
  }, [category, target, searching]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || e.shiftKey || !(e.ctrlKey || e.metaKey))
        return;
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [save]);

  return (
    <div className="view pref-view">
      <header className="pref-top">
        <div className="pref-brand">
          <Settings2 size={18} />
          <h1>设置</h1>
          <span aria-hidden="true">/</span>
          <small>PREFERENCES</small>
        </div>
        <TitlebarDrag />
        <div className="pref-search">
          <Search size={15} />
          <input
            ref={searchRef}
            type="search"
            aria-label="搜索设置"
            placeholder="搜索设置"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setTarget(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key === "Enter" && !e.nativeEvent.isComposing && results[0])
                select(results[0].category, results[0].id);
            }}
          />
          {query ? (
            <button
              aria-label="清除搜索"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
            >
              <X size={13} />
            </button>
          ) : (
            <kbd>Ctrl F</kbd>
          )}
        </div>
      </header>
      <div className="pref-shell">
        <nav className="pref-nav" aria-label="设置分类">
          <span className="pref-nav-caption">设置分类</span>
          <div className="pref-nav-items">
            {categories.map((c) => {
              const Icon = icons[c.id];
              const changed = groups.some(
                (g) => g.category === c.id && groupDirty(g.fields),
              );
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-current={
                    !searching && category === c.id ? "page" : undefined
                  }
                  onClick={() => select(c.id)}
                >
                  <Icon size={16} />
                  <span>{c.title}</span>
                  {changed && (
                    <i className="pref-dirty-dot" aria-label="有未保存更改" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="pref-nav-foot">
            <span className="pref-monogram" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>
              Basalt Workbench<small>v{version || "—"}</small>
            </span>
          </div>
        </nav>
        <div className="pref-workspace">
          <div className="pref-scroll" ref={scrollRef}>
            <div className="pref-document">
              <div className="pref-heading">
                <div className="pref-eyebrow">
                  <SlidersHorizontal size={12} /> WORKSPACE PREFERENCES{" "}
                  <span>/</span>{" "}
                  {searching
                    ? "SEARCH"
                    : String(categories.indexOf(current) + 1).padStart(2, "0")}
                </div>
                <h2>{searching ? "搜索结果" : current.title}</h2>
                <p>
                  {searching ? (
                    <>
                      <b>{results.length}</b> <span>个匹配分组</span>
                    </>
                  ) : (
                    current.subtitle
                  )}
                </p>
              </div>
              {searching ? (
                <div className="pref-results">
                  {results.length ? (
                    results.map((g) => {
                      const c = categories.find((c) => c.id === g.category)!;
                      const Icon = icons[g.category];
                      return (
                        <button
                          key={g.id}
                          onClick={() => select(g.category, g.id)}
                        >
                          <Icon size={17} />
                          <span>
                            <small>{c.title}</small>
                            <strong>{g.title}</strong>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      );
                    })
                  ) : (
                    <div className="pref-empty">
                      <Search size={26} />
                      <strong>没有找到匹配的设置</strong>
                      <p>试试「主题」「审批」或「模型」。</p>
                      <Button
                        size="sm"
                        onClick={() => {
                          setQuery("");
                          searchRef.current?.focus();
                        }}
                      >
                        清除搜索
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <fieldset className="pref-groups" disabled={saving}>
                  {groups
                    .filter((g) => g.category === category)
                    .map((g) => (
                      <section
                        key={g.id}
                        id={`pref-${g.id}`}
                        className="pref-card"
                        aria-labelledby={`title-${g.id}`}
                        tabIndex={-1}
                      >
                        <div className="pref-card-head">
                          <h3 id={`title-${g.id}`}>{g.title}</h3>
                          {groupDirty(g.fields) ? (
                            <span className="pref-mark">待保存</span>
                          ) : g.id === "pairing" ? (
                            <span className="pref-mark live">立即生效</span>
                          ) : null}
                        </div>
                        <PreferenceSection id={g.id} p={p} edit={edit} />
                      </section>
                    ))}
                </fieldset>
              )}
            </div>
          </div>
          <footer className="pref-savebar">
            <div
              className={`pref-state ${failure || issue ? "error" : dirty ? "dirty" : ""}`}
              role="status"
              aria-live="polite"
            >
              {dirty ? <Circle size={13} /> : <CheckCheck size={15} />}
              <div>
                <strong>
                  {saving
                    ? "正在保存…"
                    : dirty
                      ? "有未保存更改"
                      : "所有更改已保存"}
                </strong>
                <small>
                  {failure ||
                    issue?.message ||
                    (draft.approval
                      ? "包含审批策略变更"
                      : dirty
                        ? "切换页面会保留本次草稿。"
                        : "设置在当前工作台生效。")}
                </small>
              </div>
              {issueGroup && (
                <button
                  className="pref-locate"
                  onClick={() => select(issueGroup.category, issueGroup.id)}
                >
                  定位问题
                </button>
              )}
            </div>
            <div className="pref-save-actions">
              <Button
                variant="ghost"
                disabled={!dirty || saving}
                onClick={discard}
              >
                <RotateCcw size={13} />
                撤销更改
              </Button>
              <Button
                variant="primary"
                disabled={!dirty || !!issue}
                loading={saving}
                onClick={() => void save()}
              >
                <Save size={13} />
                保存设置
              </Button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
