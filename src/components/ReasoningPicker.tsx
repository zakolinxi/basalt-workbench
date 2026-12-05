import {
  Fragment,
  type CSSProperties,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Brain, Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import type { ReasoningEffort } from "../lib/types";
import { REASONING_OPTIONS } from "../lib/reasoning";

export function ReasoningPicker({
  value,
  model,
  open,
  onChoose,
  onClose,
  onToggle,
}: {
  value: ReasoningEffort;
  model: string;
  open: boolean;
  onChoose: (v: ReasoningEffort) => void;
  onClose: () => void;
  onToggle: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = Math.max(
    0,
    REASONING_OPTIONS.findIndex((o) => o.value === value),
  );
  const [cursor, setCursor] = useState(selected);
  const [pos, setPos] = useState<CSSProperties>({
    left: 0,
    top: 0,
    width: 292,
    maxHeight: 400,
  });
  useLayoutEffect(() => {
    if (!open) return;
    const arrange = () => {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const w = Math.min(304, window.innerWidth - 16);
      const above = box.top - 14,
        below = innerHeight - box.bottom - 14;
      const upwards = above >= below;
      const maxHeight = Math.max(1, Math.min(510, upwards ? above : below));
      setPos({
        width: w,
        left: Math.max(8, Math.min(box.left, innerWidth - w - 8)),
        ...(upwards ? {bottom:innerHeight-box.top+6} : {top:box.bottom+6}),
        maxHeight,
      });
    };
    arrange();
    const observer = new ResizeObserver(arrange);
    const bar = trigger.current?.closest(".composer");
    if (bar) observer.observe(bar);
    window.addEventListener("resize", arrange);
    window.addEventListener("scroll", arrange, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", arrange);
      window.removeEventListener("scroll", arrange, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open) {
      setCursor(selected);
      panel.current
        ?.querySelector<HTMLElement>("[role=listbox]")
        ?.focus({ preventScroll: true });
    }
  }, [open, selected]);
  useEffect(() => {
    if (!open) return;
    panel.current
      ?.querySelector(`[data-index="${cursor}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, cursor]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const n = e.target as Node;
      if (!panel.current?.contains(n) && !trigger.current?.contains(n))
        onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
    };
  }, [open, onClose]);
  const choose = (index: number) => {
    onChoose(REASONING_OPTIONS[index].value);
    trigger.current?.focus();
  };
  return (
    <div className="reasoning-picker">
      <button
        ref={trigger}
        className="effort-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            onToggle();
          }
        }}
        title="思考强度"
      >
        <Brain size={13} />
        <span>思考</span>
        <b>{REASONING_OPTIONS[selected].label}</b>
        <ChevronDown size={10} />
      </button>
      {open &&
        createPortal(
          <div ref={panel} className="effort-pop" style={pos}>
            <div className="effort-head">
              <SlidersHorizontal size={14} />
              <strong>思考强度</strong>
              <small data-i18n-skip="true">{model}</small>
            </div>
            <div
              id={id}
              className="effort-options"
              role="listbox"
              aria-label="思考强度"
              aria-activedescendant={`${id}-${cursor}`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Tab") {
                  onClose();
                  trigger.current?.focus();
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                  trigger.current?.focus();
                  return;
                }
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  choose(cursor);
                  return;
                }
                const last = REASONING_OPTIONS.length - 1;
                const next =
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? last
                      : e.key === "ArrowUp"
                        ? Math.max(0, cursor - 1)
                        : e.key === "ArrowDown"
                          ? Math.min(last, cursor + 1)
                          : null;
                if (next !== null) {
                  e.preventDefault();
                  setCursor(next);
                }
              }}
            >
              {REASONING_OPTIONS.map((o, i) => (
                <Fragment key={o.value}>
                  {(i === 0 || i === 2 || i === 6) && (
                    <div className="effort-section" aria-hidden="true">
                      {i === 0
                        ? "默认与关闭"
                        : i === 2
                          ? "常用强度"
                          : "扩展强度"}
                    </div>
                  )}
                  <div
                    role="option"
                    id={`${id}-${i}`}
                    aria-selected={i === selected}
                    aria-label={`${o.label} · ${o.description}`}
                    key={o.value}
                    data-index={i}
                    data-cursor={i === cursor}
                    className="effort-option"
                    onMouseEnter={() => setCursor(i)}
                    onClick={() => choose(i)}
                  >
                    <span className="effort-bars" aria-hidden="true">
                      {[1, 2, 3, 4].map((k) => (
                        <i
                          key={k}
                          style={{ height: 4 + k * 2 }}
                          data-lit={
                            i === 0
                              ? k === 2
                              : i > 1 && k <= Math.ceil((i - 1) / 2)
                          }
                        />
                      ))}
                    </span>
                    <strong>{o.label}</strong>
                    <code>{o.value}</code>
                    {i === selected && <Check size={13} />}
                  </div>
                </Fragment>
              ))}
            </div>
            <div className="effort-foot">
              <span>{REASONING_OPTIONS[cursor].description}</span>
              <small>仅此会话 · 实际强度由模型决定</small>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
