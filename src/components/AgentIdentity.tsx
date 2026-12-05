import "./agent-surfaces.css";

/** One basalt-column mark for completed messages and live output. The adjacent
 * text supplies the accessible name; the avatar never repeats it to a reader. */
export function AgentIdentity({ model }: { model?: string | null }) {
  return (
    <span className="agent-id">
      <span className="agent-avatar" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
          <path d="m3 5 5-2v16l-5 2z" />
          <path d="m10 10 4-1.6v10l-4 1.6z" opacity=".73" />
          <path d="m16 6.5 5-2v13l-5 2z" opacity=".92" />
        </svg>
      </span>
      <strong>Basalt</strong>
      {model && (
        <>
          <span className="agent-id-rule" aria-hidden="true" />
          <code className="agent-model" title={model} data-i18n-skip="true">
            {model}
          </code>
        </>
      )}
    </span>
  );
}
