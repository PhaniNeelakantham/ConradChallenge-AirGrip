import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Grid2x2, PanelsTopLeft } from "lucide-react";

const OPTIONS = [
  { id: "full", label: "Full", icon: PanelsTopLeft },
  { id: "simple", label: "Simple", icon: Grid2x2 },
];
const CLOSE_MS = 160; // matches .picker-list.is-closing

// Our own dropdown, so the list can animate open and shut (a native select's can't)
export default function LayoutPicker({ value, onChange, labelId }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [focus, setFocus] = useState(0);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const timer = useRef(null);
  const id = useId();
  const current = OPTIONS.find((o) => o.id === value) ?? OPTIONS[0];
  const CurrentIcon = current.icon;

  const close = (refocus = true) => {
    if (!open || closing) return;
    setClosing(true);
    timer.current = setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, CLOSE_MS);
    if (refocus) buttonRef.current?.focus();
  };
  const show = () => {
    clearTimeout(timer.current);
    setClosing(false);
    setFocus(OPTIONS.indexOf(current));
    setOpen(true);
  };
  const choose = (o) => {
    onChange(o.id);
    close();
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  // Opening moves focus into the list; a tap outside closes it
  useEffect(() => {
    if (!open || closing) return;
    listRef.current?.focus();
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  });

  const onButtonKey = (e) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      show();
    }
  };
  const onListKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault(); // tells the sheet not to close as well
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setFocus((f) => Math.max(0, Math.min(OPTIONS.length - 1, f + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(OPTIONS[focus]);
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  return (
    <div className={`picker${open && !closing ? " is-open" : ""}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        id={`${id}-button`}
        className="picker-btn"
        aria-haspopup="listbox"
        aria-expanded={open && !closing}
        aria-labelledby={`${labelId} ${id}-button`}
        onClick={() => (open ? close() : show())}
        onKeyDown={onButtonKey}
      >
        {/* keyed, so a new choice pops in */}
        <span key={current.id} className="picker-current">
          <span className="picker-icon" aria-hidden="true">
            <CurrentIcon size={22} />
          </span>
          {current.label}
        </span>
        <ChevronDown size={22} aria-hidden="true" className="picker-chevron" />
      </button>

      {open && (
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={labelId}
          aria-activedescendant={`${id}-${OPTIONS[focus].id}`}
          className={`picker-list${closing ? " is-closing" : ""}`}
          onKeyDown={onListKey}
        >
          {OPTIONS.map((o, i) => {
            const Icon = o.icon;
            const on = o.id === value;
            return (
              <li
                key={o.id}
                id={`${id}-${o.id}`}
                role="option"
                aria-selected={on}
                className={`picker-option${i === focus ? " is-focus" : ""}${on ? " is-on" : ""}`}
                style={{ "--i": i }}
                onClick={() => choose(o)}
                onPointerMove={() => setFocus(i)}
              >
                <span className="picker-icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                {o.label}
                {on && <Check size={20} strokeWidth={3} aria-hidden="true" className="picker-check" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
