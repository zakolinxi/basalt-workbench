import { ShieldCheck } from "lucide-react";
import { ExtensionDialog } from "./Dialog";
import { Button } from "../../components/ui";
import type { ExtensionPreview } from "../../lib/types";
export type Review = { data: ExtensionPreview; path?: string };
export function PackageReview({
  review,
  busy,
  error,
  onClose,
  onInstall,
}: {
  review: Review;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onInstall: () => void;
}) {
  const p = review.data;
  return (
    <ExtensionDialog
      open
      title={<span data-i18n-skip="true">{p.name}</span>}
      kicker={review.path ? "安装预览" : "已安装的说明"}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {review.path ? "取消" : "关闭"}
          </Button>
          {review.path && (
            <Button
              variant="primary"
              onClick={onInstall}
              disabled={!!error}
              loading={busy}
            >
              安装为停用
            </Button>
          )}
        </>
      }
    >
      <p data-i18n-skip="true">{p.description}</p>
      {p.version && <code>v{p.version}</code>}
      {p.kind === "skill" ? (
        <>
          <h3>工作流说明</h3>
          <pre data-i18n-skip="true">{p.instructions || "—"}</pre>
          {p.truncated && (
            <small>仅显示前 32000 个字符；完整内容保存在文件中。</small>
          )}
        </>
      ) : (
        <>
          <h3>包含的组件</h3>
          <ul>
            {p.skills.map((name, i) => (
              <li key={"s" + i}>
                <span>Skill</span>
                <strong data-i18n-skip="true">{name}</strong>
              </li>
            ))}
            {p.servers.map((s) => (
              <li key={"m" + s.name}>
                <span>MCP · {s.transport}</span>
                <strong data-i18n-skip="true">{s.name}</strong>
                {s.target && <code data-i18n-skip="true">{s.target}</code>}
                {s.requestedAutoApprove && (
                  <small>清单请求自动授权；不会应用</small>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {review.path && (
        <p className="xh-note">
          <ShieldCheck size={15} />
          仅复制到本机。新组件默认停用，不启动服务或授予权限。
        </p>
      )}
      {error && (
        <p className="xh-error" role="alert">
          {error}
        </p>
      )}
    </ExtensionDialog>
  );
}
