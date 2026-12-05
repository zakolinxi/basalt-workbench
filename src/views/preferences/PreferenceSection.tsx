import { ArrowRight, FolderOpen, Layers3, ShieldCheck } from "lucide-react";
import { Button, Switch } from "../../components/ui";
import { RemoteAccessPanel } from "../../components/RemoteAccessPanel";
import { api, errorMessage } from "../../lib/api";
import { APPROVAL_OPTIONS } from "../../lib/permissions";
import type { Preferences } from "../../lib/preferences";
import { useAppStore } from "../../lib/store";
import type { GroupId } from "./catalog";
import { Choice, Display, Reading, RouteRow, Row, type Edit } from "./Controls";

const keys = [
  ["Ctrl + N", "新建会话"],
  ["Ctrl + Shift + N", "切换到 Agent 输入框"],
  ["Ctrl + B", "切换侧栏"],
  ["Ctrl + `", "切换终端"],
  ["Ctrl + F", "搜索设置"],
  ["Ctrl + S", "保存设置"],
  ["Ctrl + S", "保存当前文件（编辑模式）"],
  ["Enter / Shift + Enter", "发送 / 换行"],
];

export function PreferenceSection({
  id,
  p,
  edit,
}: {
  id: GroupId;
  p: Preferences;
  edit: Edit;
}) {
  const providers = useAppStore((s) => s.providers);
  const dataDir = useAppStore((s) => s.dataDir);
  const version = useAppStore((s) => s.appVersion);
  const setView = useAppStore((s) => s.setView);
  const notify = useAppStore((s) => s.notify);
  const openData = () =>
    void api
      .openPath(dataDir)
      .catch((e) => notify("error", "无法打开数据目录", errorMessage(e)));
  switch (id) {
    case "display":
      return <Display p={p} edit={edit} />;
    case "reading":
      return <Reading p={p} edit={edit} />;
    case "chat-routes":
    case "image-routes": {
      const chat = id === "chat-routes";
      const available = providers.some(
        (x) =>
          !x.isTemplate &&
          x.enabled &&
          x.category === (chat ? "chat" : "image"),
      );
      return (
        <>
          <div className="pref-guidance">
            <Layers3 size={16} />
            <span>
              {available
                ? "选择已有模型，或填写网关的自定义模型 ID。"
                : "此分类还没有启用的供应商。"}
            </span>
            <Button size="xs" onClick={() => setView("providers")}>
              打开供应商管理 <ArrowRight size={12} />
            </Button>
          </div>
          {(chat
            ? ([
                "chat",
                "agentPlan",
                "agentExecute",
                "review",
                "vision",
              ] as const)
            : (["image", "imageEdit"] as const)
          ).map((k) => (
            <RouteRow
              key={k}
              field={k}
              value={p[k]}
              providers={providers}
              onChange={(r) => edit({ [k]: r })}
            />
          ))}
          {!chat && (
            <p className="pref-footnote">
              未设置编辑路由时，回退到图像生成路由。
            </p>
          )}
        </>
      );
    }
    case "permissions":
      return (
        <div className="pref-permissions" role="group" aria-label="审批策略">
          {APPROVAL_OPTIONS.map((o, i) => (
            <button
              type="button"
              key={o.value}
              onClick={() => edit({ approval: o.value })}
              aria-pressed={p.approval === o.value}
              className="pref-permission"
            >
              <span className="pref-radio" />
              <span>
                <strong>{o.label}</strong>
                <small>{o.description}</small>
              </span>
              <code>0{i + 1}</code>
            </button>
          ))}
          {p.approval !== "ask" && (
            <p className="pref-caution">
              自动执行的操作不会逐项询问。请仅在信任的项目中使用。
            </p>
          )}
        </div>
      );
    case "isolation":
      return (
        <>
          <Row
            title="独立自动审查"
            note="存在文件变更时，再调用审查模型检查一次，可能产生额外费用。"
          >
            <Switch
              label="独立自动审查"
              checked={p.autoReview}
              onChange={(autoReview) => edit({ autoReview })}
            />
          </Row>
          <Row
            title="Git 分支隔离"
            note="为 Git 项目中的 Agent 任务创建独立分支。"
          >
            <Switch
              label="Git 分支隔离"
              checked={p.agentBranchIsolation}
              onChange={(agentBranchIsolation) =>
                edit({ agentBranchIsolation })
              }
            />
          </Row>
          <div className="pref-links">
            <Button size="sm" onClick={() => setView("extensions")}>
              打开扩展与工具注册表 <ArrowRight size={12} />
            </Button>
          </div>
        </>
      );
    case "retry":
      return (
        <>
          <Row title="自动重试" note="仅在尚未输出内容且发生瞬时错误时重试。">
            <Choice
              label="自动重试"
              value={String(p.maxRetries)}
              onChange={(v) => edit({ maxRetries: Number(v) })}
            >
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n ? `重试 ${n} 次` : "不重试"}
                </option>
              ))}
            </Choice>
          </Row>
          <Row title="退避时间" note="首次重试前等待的毫秒数，范围 100–10000。">
            <div className="pref-number">
              <input
                type="number"
                className="input mono"
                aria-label="退避时间"
                min={100}
                max={10000}
                value={Number.isFinite(p.backoffMs) ? p.backoffMs : ""}
                onChange={(e) =>
                  edit({ backoffMs: e.currentTarget.valueAsNumber })
                }
              />
              <span>ms</span>
            </div>
          </Row>
        </>
      );
    case "fallback":
      return (
        <>
          <p className="pref-footnote">
            留空表示不降级。启用后，失败的任务可能把上下文发送给备用供应商并产生费用。
          </p>
          <RouteRow
            field="fallback"
            value={p.fallback}
            providers={providers}
            onChange={(fallback) => edit({ fallback })}
          />
        </>
      );
    case "pairing":
      return (
        <>
          <p className="pref-footnote">
            此页直接控制电脑上的网关，不需要点击保存设置。
          </p>
          <RemoteAccessPanel />
        </>
      );
    case "runtime":
      return (
        <>
          <Row title="终端 Shell" note="新终端默认使用；已有的终端不会被重启。">
            <Choice
              label="终端 Shell"
              value={p.terminalShell}
              onChange={(terminalShell) => edit({ terminalShell })}
            >
              <option value="powershell">PowerShell</option>
              <option value="cmd">CMD</option>
              <option value="wsl">WSL（若已安装）</option>
            </Choice>
          </Row>
          <Row
            title="请求 User-Agent"
            note="留空使用内置标识；供应商的单独配置优先。"
          >
            <input
              aria-label="请求 User-Agent"
              className="input mono"
              placeholder="User-Agent"
              value={p.userAgent}
              onChange={(e) => edit({ userAgent: e.target.value })}
            />
          </Row>
        </>
      );
    case "storage":
      return (
        <>
          <Row title="数据目录" note={dataDir}>
            <Button size="sm" disabled={!dataDir} onClick={openData}>
              <FolderOpen size={13} /> 数据目录
            </Button>
          </Row>
          <Row
            title="API Key 存储"
            note="API Key 存在电脑的 Windows 凭据管理器，不写入设置文件。"
          >
            <code>Windows Credential Manager</code>
          </Row>
          <Row title="项目边界" note="Agent 的文件操作限制在授权的项目目录内。">
            <ShieldCheck size={17} />
          </Row>
          <Row title="应用版本">
            <code>{version || "—"}</code>
          </Row>
        </>
      );
    case "shortcuts":
      return (
        <div className="pref-keys">
          {keys.map(([k, label]) => (
            <div key={label}>
              <span>{label}</span>
              <kbd>{k}</kbd>
            </div>
          ))}
        </div>
      );
  }
}
