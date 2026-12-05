import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  ArrowUpRight,
  Blocks,
  Cable,
  Images,
  Laptop,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  Settings2,
  Sun,
  X,
} from "lucide-react";
import { useAppStore } from "../lib/store";
import { openExternal } from "../lib/platform";
import {
  clampSidebarWidth,
  toggleWorkspaceSidebar,
  useNarrowSidebar,
} from "../lib/sidebarNavigation";
import { Sidebar } from "./Sidebar";
import "./navigation.css";

const destinations = [
  { id: "workbench", label: "工作台", Icon: PanelsTopLeft },
  { id: "providers", label: "供应商", Icon: Cable },
  { id: "extensions", label: "扩展", Icon: Blocks },
  { id: "images", label: "图像工作区", Icon: Images },
  { id: "settings", label: "设置", Icon: Settings2 },
] as const;
const themeCycle = { dark: "light", light: "system", system: "dark" } as const;
function Mark() {
  return (
    <span className="sn-mark" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
function Destinations({ mobile = false }: { mobile?: boolean }) {
  const view = useAppStore((s) => s.view),
    setView = useAppStore((s) => s.setView);
  const pending = useAppStore((s) => s.pendingApprovals.length);
  return (
    <nav className="sn-links" aria-label="主导航">
      {destinations
        .filter((d) => mobile || d.id !== "settings")
        .map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            className="sn-link"
            data-page={id}
            aria-current={view === id ? "page" : undefined}
            aria-label={label}
            title={label}
            onClick={() => setView(id)}
          >
            <Icon size={17} strokeWidth={1.65} />
            <span className="sn-text">{label}</span>
            {id === "workbench" && pending > 0 && (
              <span className="sn-pending" title="等待审批">
                {pending}
              </span>
            )}
          </button>
        ))}
    </nav>
  );
}
function Utilities() {
  const theme = useAppStore((s) => s.settings.theme),
    setTheme = useAppStore((s) => s.setTheme),
    view = useAppStore((s) => s.view),
    setView = useAppStore((s) => s.setView);
  const ThemeIcon = theme === "system" ? Laptop : theme === "dark" ? Moon : Sun;
  return (
    <footer className="sn-utilities">
      <button
        type="button"
        className="sn-settings"
        aria-current={view === "settings" ? "page" : undefined}
        title="设置"
        aria-label="设置"
        onClick={() =>
          setView("settings", () =>
            useAppStore.getState().setWorkspaceDrawer(false),
          )
        }
      >
        <Settings2 size={16} />
        <span className="sn-text">设置</span>
      </button>
      <button
        type="button"
        aria-label="切换主题"
        title="切换主题"
        onClick={() => void setTheme(themeCycle[theme])}
      >
        <ThemeIcon size={15} />
      </button>
      <button
        type="button"
        aria-label="GitHub 仓库"
        title="GitHub 仓库"
        onClick={() =>
          void openExternal(
            "https://github.com/zakolinxi/basalt-workbench",
          ).catch((e) =>
            useAppStore
              .getState()
              .notify("error", "打开 GitHub 失败", String(e)),
          )
        }
      >
        <ArrowUpRight size={16} />
      </button>
    </footer>
  );
}
function ResizeEdge() {
  const width = useAppStore((s) => s.layout.sidebarWidth),
    set = useAppStore((s) => s.setLayout);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current)
      set({
        sidebarWidth: clampSidebarWidth(
          drag.current.w + e.clientX - drag.current.x,
        ),
      });
  };
  return (
    <div
      className="sn-resize"
      role="separator"
      aria-label="调整侧栏宽度"
      aria-orientation="vertical"
      aria-valuemin={232}
      aria-valuemax={380}
      aria-valuenow={clampSidebarWidth(width)}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: clampSidebarWidth(width) };
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId);
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          set({
            sidebarWidth: clampSidebarWidth(
              width + (e.key === "ArrowLeft" ? -12 : 12),
            ),
          });
        }
      }}
    />
  );
}
function WorkspaceDrawer() {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => useAppStore.getState().setWorkspaceDrawer(false);
  useLayoutEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      className="sn-drawer"
      ref={dialog}
      aria-label="工作区与会话"
      onKeyDown={(e) => {
        if (
          e.target instanceof Element &&
          e.target.closest("dialog") === dialog.current &&
          e.ctrlKey &&
          e.key.toLowerCase() === "b"
        ) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) {
          const r = dialog.current!.getBoundingClientRect();
          if (
            e.clientX > r.right ||
            e.clientX < r.left ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <header className="sn-header">
        <Mark />
        <strong>Basalt</strong>
        <button
          type="button"
          autoFocus
          className="sn-collapse"
          aria-label="关闭侧栏"
          title="关闭侧栏"
          onClick={close}
        >
          <X size={17} />
        </button>
      </header>
      <Sidebar />
      <Utilities />
    </dialog>
  );
}
export function Rail() {
  const narrow = useNarrowSidebar(),
    collapsed = useAppStore((s) => s.layout.sidebarCollapsed),
    width = useAppStore((s) => s.layout.sidebarWidth),
    drawer = useAppStore((s) => s.workspaceDrawerOpen);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        !e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        e.key.toLowerCase() !== "b" ||
        document.querySelector(
          'dialog[open], [role="dialog"][aria-modal="true"]',
        )
      )
        return;
      e.preventDefault();
      toggleWorkspaceSidebar();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  const setView = useAppStore((s) => s.setView),
    version = useAppStore((s) => s.appVersion);
  useEffect(() => {
    if (!narrow && drawer) useAppStore.getState().setWorkspaceDrawer(false);
  }, [narrow, drawer]);
  if (narrow)
    return (
      <>
        <div className="sn-tabs">
          <Destinations mobile />
        </div>
        {drawer && <WorkspaceDrawer />}
      </>
    );
  return (
    <aside
      className="sn-shell"
      data-compact={collapsed}
      aria-label="应用侧栏"
      style={{ "--sn-width": `${clampSidebarWidth(width)}px` } as CSSProperties}
    >
      <header className="sn-header">
        {!collapsed && (
          <>
            <button
              className="sn-home"
              onClick={() => setView("workbench")}
              aria-label="Basalt 工作台"
            >
              <Mark />
              <strong>Basalt</strong>
            </button>
            <small data-i18n-skip="true">{version ? `v${version}` : ""}</small>
          </>
        )}
        <button
          type="button"
          className={collapsed ? "sn-expand" : "sn-collapse"}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
          title={collapsed ? "展开侧栏" : "收起侧栏"}
          onClick={toggleWorkspaceSidebar}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} />
          ) : (
            <PanelLeftClose size={16} />
          )}
        </button>
      </header>
      <Destinations />
      {!collapsed && <Sidebar />}
      <Utilities />
      {!collapsed && <ResizeEdge />}
    </aside>
  );
}
