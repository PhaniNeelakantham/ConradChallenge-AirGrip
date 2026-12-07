import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUp, LoaderCircle } from "lucide-react";

// Chat in the style people already know from their phones: blue bubbles on
// the right for you, grey on the left for them, grouped into runs with a tail
// on the last bubble, a divider for each day, a small time over each run, and
// "Read" under your latest message. Used by both the resident and the therapist.

const GROUP_GAP_MS = 5 * 60 * 1000; // a new run after 5 quiet minutes

// "Today", "Yesterday", "Monday", "Mon, Dec 1"
function dayLabel(ms) {
  const d = new Date(ms);
  if (d.toDateString() === new Date().toDateString()) return "Today";
  if (d.toDateString() === new Date(Date.now() - 24 * 3600 * 1000).toDateString()) return "Yesterday";
  if (Date.now() - ms < 6 * 24 * 3600 * 1000) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// messages: [{ id, body, at, readAt }]
// isMine(m): on the right, in blue
// nameOf(m): shown above a run of their messages (optional)
export function ImThread({ messages, isMine, nameOf, empty, large = false }) {
  const endRef = useRef(null);
  // Messages from after the thread opened rise in; the history doesn't
  const [openedAt] = useState(() => Date.now() - 3000);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const lastMine = messages ? [...messages].reverse().find(isMine) : null;

  return (
    <div className={`im-scroll${large ? " im--large" : ""}`} aria-live="polite">
      {messages === null && <LoaderCircle size={24} className="spin im-loading" aria-label="Loading" />}
      {messages?.length === 0 && <p className="im-empty">{empty}</p>}
      {messages?.map((m, i) => {
        const prev = messages[i - 1];
        const next = messages[i + 1];
        const mine = isMine(m);
        const newDay = !prev || dayLabel(prev.at) !== dayLabel(m.at);
        const sameRun = (a, b) =>
          a && b && isMine(a) === isMine(b) && (nameOf?.(a) ?? "") === (nameOf?.(b) ?? "") && b.at - a.at < GROUP_GAP_MS;
        const startsRun = newDay || !sameRun(prev, m);
        const endsRun = !next || dayLabel(next.at) !== dayLabel(m.at) || !sameRun(m, next);
        const name = !mine ? nameOf?.(m) : null;
        return (
          <Fragment key={m.id}>
            {newDay && (
              <div className="im-day" role="separator">
                <span>{dayLabel(m.at)}</span>
              </div>
            )}
            {startsRun && (
              <div className={`im-meta ${mine ? "im-meta--me" : ""}`}>
                {name ? `${name} · ` : ""}
                {clock(m.at)}
              </div>
            )}
            <div
              className={`im-row ${mine ? "im-row--me" : "im-row--them"}${endsRun ? " is-last" : ""}${startsRun ? " is-first" : ""}${m.at > openedAt ? " is-new" : ""}`}
              title={clock(m.at)}
            >
              <p className={`im-bubble${endsRun ? " has-tail" : ""}`}>{m.body}</p>
            </div>
            {m === lastMine && (
              <div className="im-receipt">{m.readAt ? `Read ${clock(m.readAt)}` : "Delivered"}</div>
            )}
          </Fragment>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}

// A rounded text box with the send arrow inside it
export function ImComposer({ id, value, onChange, onSend, placeholder, sending, label, large = false, card = false }) {
  const ref = useRef(null);
  // Grow with the text, up to a few lines
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const submit = (e) => {
    e.preventDefault();
    if (value.trim() && !sending) onSend();
  };

  return (
    <form className={`im-compose${large ? " im--large" : ""}${card ? " im-compose--card" : ""}`} onSubmit={submit}>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <textarea
        ref={ref}
        id={id}
        rows={card ? 2 : 1}
        maxLength={1000}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) submit(e);
        }}
      />
      <button className="im-send" disabled={sending || !value.trim()} aria-label="Send">
        {sending ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : <ArrowUp size={20} strokeWidth={2.75} aria-hidden="true" />}
      </button>
    </form>
  );
}
