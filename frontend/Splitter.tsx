import { useLayoutEffect, useRef } from "react";

const key = "ge.previewWidth";
const minimum = 320;
function maximum() {
  const w = document.documentElement.clientWidth;
  const filters = w > 1180 ? Math.min(292, Math.max(226, w * 0.17)) : 0;
  return Math.max(minimum, Math.floor(Math.min(w * 0.59, w - filters - 468)));
}

// Update only the CSS track while dragging. The game list observes its own width.
export function Splitter() {
  const handle = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; width: number } | null>(null);
  const frame = useRef(0);
  function apply(value: number | null) {
    const h = handle.current!;
    const layout = h.closest<HTMLElement>(".layout")!;
    const max = maximum();
    if (value === null) layout.style.removeProperty("--preview-width");
    else
      layout.style.setProperty(
        "--preview-width",
        Math.min(max, Math.max(minimum, Math.round(value))) + "px",
      );
    h.setAttribute("aria-valuemax", String(max));
    const width =
      value === null
        ? (layout.querySelector(".preview")?.getBoundingClientRect().width ??
          345)
        : Math.min(max, Math.max(minimum, value));
    h.setAttribute("aria-valuenow", String(Math.round(width)));
    h.setAttribute("aria-valuetext", Math.round(width) + " 像素");
  }
  function commit(value: number | null) {
    apply(value);
    if (value === null) localStorage.removeItem(key);
    else
      localStorage.setItem(key, handle.current!.getAttribute("aria-valuenow")!);
  }
  useLayoutEffect(() => {
    const restore = () => {
      const saved = Number(localStorage.getItem(key));
      if (!start.current) apply(saved > 0 ? saved : null);
    };
    restore();
    window.addEventListener("resize", restore);
    return () => {
      window.removeEventListener("resize", restore);
      cancelAnimationFrame(frame.current);
      document.body.classList.remove("resizing");
    };
  }, []);
  function finish(x?: number) {
    const drag = start.current;
    if (!drag) return;
    cancelAnimationFrame(frame.current);
    start.current = null;
    document.body.classList.remove("resizing");
    commit(x === undefined ? drag.width : drag.width + drag.x - x);
  }
  return (
    <div
      ref={handle}
      role="separator"
      aria-orientation="vertical"
      aria-label="調整預覽寬度"
      aria-valuemin={minimum}
      tabIndex={0}
      className="splitter"
      title="左右拖曳調整預覽寬度，連按兩下還原"
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = {
          x: e.clientX,
          width: e.currentTarget
            .closest(".layout")!
            .querySelector(".preview")!
            .getBoundingClientRect().width,
        };
        document.body.classList.add("resizing");
      }}
      onPointerMove={(e) => {
        const drag = start.current;
        if (!drag || !e.isPrimary) return;
        const width = drag.width + drag.x - e.clientX;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => apply(width));
      }}
      onPointerUp={(e) => {
        if (e.isPrimary) finish(e.clientX);
      }}
      onLostPointerCapture={() => finish()}
      onDoubleClick={() => commit(null)}
      onKeyDown={(e) => {
        const w = Number(e.currentTarget.getAttribute("aria-valuenow"));
        const step = e.shiftKey ? 64 : 16;
        const widths: Record<string, number | null> = {
          ArrowLeft: w + step,
          ArrowRight: w - step,
          Home: minimum,
          End: maximum(),
          Enter: null,
        };
        if (Object.hasOwn(widths, e.key)) {
          e.stopPropagation();
          e.preventDefault();
          commit(widths[e.key]);
        }
      }}
    />
  );
}
