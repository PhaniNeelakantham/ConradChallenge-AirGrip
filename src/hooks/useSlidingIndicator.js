import { useEffect, useLayoutEffect, useRef } from "react";

// A highlight that slides to the active item (sidebar pill, tab underline),
// the way polished dashboards show where you are. Put data-active="true" on the
// active child of the container; the indicator element is positioned over it.
// It re-measures after every render (cheap), so it also finds its place when
// the container appears later or its items change. The first placement
// happens without a transition, so it doesn't fly in from the corner.
export function useSlidingIndicator() {
  const containerRef = useRef(null);
  const indicatorRef = useRef(null);
  const observed = useRef(null);
  const observer = useRef(null);

  const place = () => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;
    const el = container.querySelector('[data-active="true"]');
    if (!el) {
      indicator.style.opacity = "0";
      return;
    }
    indicator.style.opacity = "1";
    indicator.style.width = `${el.offsetWidth}px`;
    indicator.style.height = `${el.offsetHeight}px`;
    indicator.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop}px)`;
    if (!indicator.classList.contains("is-ready")) {
      requestAnimationFrame(() => indicator.classList.add("is-ready"));
    }
  };

  useLayoutEffect(() => {
    place();
    // Follow size changes (window resizes, fonts loading)
    const container = containerRef.current;
    if (container !== observed.current) {
      observer.current?.disconnect();
      observed.current = container;
      if (container) {
        observer.current = new ResizeObserver(() => place());
        observer.current.observe(container);
      }
    }
  });

  useEffect(() => () => observer.current?.disconnect(), []);

  return { containerRef, indicatorRef };
}
