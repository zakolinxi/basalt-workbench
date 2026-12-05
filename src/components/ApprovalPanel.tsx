import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  Maximize2,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import type { ApprovalRequest, Task } from "../lib/types";
import { toolLabel } from "../lib/format";
import { useAppStore } from "../lib/store";
import "./agent-surfaces.css";

function detailsOf(a: ApprovalRequest) {
  const v = a.args;
  if (a.name === "write_file") return String(v.content ?? "");
  if (a.name === "apply_patch")
    return `− ${String(v.old_string ?? "")
      .split("\n")
      .join("\n− ")}\n+ ${String(v.new_string ?? "")
      .split("\n")
      .join("\n+ ")}`;
  if ((a.name === "run_command" || a.name === "run_tests") && v.command)
    return String(v.command);
  return JSON.stringify(v, null, 2);
}
function Details({ a, close }: { a: ApprovalRequest; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="ap-dialog"
      aria-labelledby="ap-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <ShieldCheck size={18} />
        <h2 id="ap-dialog-title">授权详情</h2>
        <button type="button" autoFocus aria-label="关闭" onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="ap-dialog-scroll">
        <strong>{toolLabel(a.name)}</strong>
        <p>{a.reason}</p>
        <code data-i18n-skip="true">
          {String(a.args.path ?? a.args.cwd ?? "")}
        </code>
        <pre data-i18n-skip="true">{detailsOf(a)}</pre>
        <details>
          <summary>完整工具参数</summary>
          <pre data-i18n-skip="true">{JSON.stringify(a.args, null, 2)}</pre>
        </details>
      </div>
    </dialog>
  );
}
export function ApprovalPanel({
  requests,
  tasks,
}: {
  requests: ApprovalRequest[];
  tasks: Task[];
}) {
  const decide = useAppStore((s) => s.resolveApproval);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<
    "allowed" | "denied" | "expired" | null
  >(null);
  const [submitting, setSubmitting] = useState<ApprovalRequest | null>(null);
  const busy = !!submitting;
  const [error, setError] = useState(false);
  const lock = useRef(false);
  const i = Math.max(
      0,
      requests.findIndex((r) => r.callId === selected),
    ),
    a = submitting ?? requests[i];
  const raw = useMemo(() => (a ? detailsOf(a) : ""), [a]);
  if (!a) return null;
  const task = tasks.find((t) => t.id === a.taskId);
  const isFile = a.name === "write_file" || a.name === "apply_patch";
  const isShell = a.name === "run_command" || a.name === "run_tests";
  const Icon = isFile ? FileCode2 : isShell ? Terminal : ShieldCheck;
  const label = toolLabel(a.name);
  const target = String(
    isFile ? (a.args.path ?? "") : isShell ? (a.args.cwd ?? ".") : a.name,
  );
  const preview = raw.slice(0, 650);
  const resolve = async (approved: boolean) => {
    if (lock.current) return;
    lock.current = true;
    setSubmitting(a);
    setError(false);
    try {
      const result = await decide(a.callId, approved);
      if (result === "error") {
        setError(true);
        return;
      }
      setReceipt(
        result === "expired" ? "expired" : approved ? "allowed" : "denied",
      );
    } finally {
      lock.current = false;
      setSubmitting(null);
    }
  };
  if (receipt)
    return (
      <section className="ap-receipt">
        <span role="status">
          {receipt === "expired"
            ? "请求已失效"
            : receipt === "allowed"
              ? "已批准本次操作"
              : "已拒绝本次操作"}
        </span>
        <button
          type="button"
          onClick={() => {
            setSelected(requests[0].callId);
            setReceipt(null);
          }}
        >
          查看下一项 <ArrowRight size={14} />
        </button>
      </section>
    );
  return (
    <section
      className="approval-bar ap-card"
      aria-label="待授权操作"
      aria-busy={busy}
    >
      <div className="ap-head">
        <span className="ap-symbol">
          <ShieldCheck size={17} />
        </span>
        <strong>需要你的授权</strong>
        {requests.length > 1 && (
          <div className="ap-pages">
            <button
              type="button"
              disabled={busy || i === 0}
              aria-label="上一项"
              onClick={() => {
                setSelected(requests[i - 1].callId);
                setError(false);
              }}
            >
              <ChevronLeft size={15} />
            </button>
            <small>
              {i + 1} / {requests.length}
            </small>
            <button
              type="button"
              disabled={busy || i === requests.length - 1}
              aria-label="下一项"
              onClick={() => {
                setSelected(requests[i + 1].callId);
                setError(false);
              }}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        )}
        <button
          type="button"
          className="ap-inspect"
          onClick={() => setDetail(a.callId)}
        >
          <Maximize2 size={13} />
          查看详情
        </button>
      </div>
      <div className="approval-item ap-body">
        <div className="ap-operation">
          <Icon size={15} />
          <b>{label}</b>
          <code dir="auto" data-i18n-skip="true" title={target}>
            {target}
          </code>
        </div>
        <p className="ap-reason">{a.reason}</p>
        <pre className="ap-preview" data-i18n-skip="true">
          {preview}
          {preview.length < raw.length ? "…" : ""}
        </pre>
      </div>
      <footer className="ap-actions">
        <span className="ap-scope" title={task?.title}>
          <span>仅对此次操作生效</span>
          {task && <small data-i18n-skip="true">{task.title}</small>}
        </span>
        <div key={a.callId} className="ap-buttons">
          <button
            type="button"
            className="ap-deny"
            disabled={busy}
            onClick={() => void resolve(false)}
          >
            <X size={16} />
            拒绝
          </button>
          <button
            type="button"
            className="ap-allow"
            disabled={busy}
            onClick={() => void resolve(true)}
          >
            <Check size={17} />
            {isFile
              ? "允许本次修改"
              : isShell
                ? "允许本次执行"
                : "允许本次操作"}
          </button>
        </div>
      </footer>
      {error && (
        <span role="alert" className="ap-error">
          未能提交决定，请重试。
        </span>
      )}
      {detail === a.callId && (
        <Details key={a.callId} a={a} close={() => setDetail(null)} />
      )}
    </section>
  );
}
