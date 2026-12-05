import { useEffect, useState } from "react";
import {
  AudioLines,
  Boxes,
  ChevronRight,
  Image,
  Search,
  X,
} from "lucide-react";
import type { Provider } from "../../lib/types";
import { catalogSearch } from "../../lib/providerRegistry";
import { providerProtocolLabel } from "../../lib/format";

export function RegistryList({
  providers,
  selectedId,
  onOpen,
  onNew,
}: {
  providers: Provider[];
  selectedId: string | null;
  onOpen: (p: Provider) => void;
  onNew: () => void;
}) {
  const [tab, setTab] = useState<"mine" | "templates">(
    providers.some((p) => !p.isTemplate) ? "mine" : "templates",
  );
  const [query, setQuery] = useState("");
  const selectedTemplate = providers.find(
    (p) => p.id === selectedId,
  )?.isTemplate;
  useEffect(() => {
    if (selectedTemplate !== undefined) {
      setTab(selectedTemplate ? "templates" : "mine");
      setQuery("");
    }
  }, [selectedId, selectedTemplate]);
  const items = providers.filter((p) => p.isTemplate === (tab === "templates"));
  const shown = catalogSearch(items, query);
  return (
    <nav className="pr-library" aria-label="供应商目录">
      <div className="pr-libtools">
        <div className="pr-segment" role="group" aria-label="配置来源">
          {(
            [
              ["mine", "我的供应商"],
              ["templates", "模板"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
              <small>
                {
                  providers.filter(
                    (p) => p.isTemplate === (key === "templates"),
                  ).length
                }
              </small>
            </button>
          ))}
        </div>
        <div className="pr-search">
          <Search size={14} />
          <input
            aria-label="搜索供应商或协议"
            placeholder="搜索供应商或协议"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => setQuery("")}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>
      <div className="pr-librows">
        {shown.map((p) => {
          const Icon = p.category === "image" ? Image : AudioLines;
          return (
            <button
              type="button"
              className="pr-librow"
              key={p.id}
              aria-current={p.id === selectedId ? "page" : undefined}
              onClick={() => onOpen(p)}
            >
              <span className="pr-service-icon">
                <Icon size={16} />
              </span>
              <span className="pr-label">
                <strong
                  title={p.name}
                  data-i18n-skip={p.isTemplate ? undefined : "true"}
                >
                  {p.name}
                </strong>
                <small>{providerProtocolLabel(p.protocol)}</small>
              </span>
              {!p.enabled && !p.isTemplate ? (
                <span className="pr-off">已禁用</span>
              ) : (
                <ChevronRight size={13} />
              )}
            </button>
          );
        })}
        {!shown.length && (
          <div className="pr-list-empty">
            <Boxes size={20} />
            <p>
              {query
                ? "没有匹配的供应商"
                : tab === "mine"
                  ? "尚未添加供应商"
                  : "没有可用模板"}
            </p>
            <button
              type="button"
              onClick={() =>
                query
                  ? setQuery("")
                  : tab === "mine"
                    ? setTab("templates")
                    : onNew()
              }
            >
              {query ? "清除搜索" : tab === "mine" ? "浏览模板" : "手动配置"}
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
