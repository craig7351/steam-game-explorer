import {
  useLayoutEffect,
  useRef,
  useMemo,
  type ReactNode,
  type RefObject,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

type Props = {
  count: number;
  cols: number;
  height: number;
  scroll: RefObject<HTMLDivElement | null>;
  jump: RefObject<(index: number) => void>;
  children: ReactNode;
  leave: () => void;
  renderRow: (row: { index: number; key: number; start: number }) => ReactNode;
};

// Keep virtual scroll notifications out of the sidebar, player and filter state.
export function VirtualShelf({
  count,
  cols,
  height,
  scroll,
  jump,
  children,
  leave,
  renderRow,
}: Props) {
  const previous = useRef({ cols, height });
  const rows = Math.ceil(count / cols);
  const virtual = useVirtualizer({
    count: rows,
    getScrollElement: () => scroll.current,
    estimateSize: () => height,
    overscan: 2,
  });
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { height, cols };
    const el = scroll.current!;
    const offset = el.scrollTop / last.height;
    const first = Math.floor(offset) * last.cols;
    const fraction = offset - Math.floor(offset);
    virtual.measure();
    if (el.scrollTop > 0 && (height !== last.height || cols !== last.cols)) {
      virtual.scrollToOffset((Math.floor(first / cols) + fraction) * height);
    }
  }, [height, cols, virtual, scroll]);
  useLayoutEffect(() => {
    jump.current = (index) =>
      virtual.scrollToIndex(Math.floor(index / cols), { align: "auto" });
  }, [cols, jump, virtual]);
  const items = virtual.getVirtualItems();
  const start = items[0]?.index ?? 0;
  const end = items.at(-1)?.index ?? -1;
  const rendered = useMemo(() => {
    const children = [];
    for (let i = start; i <= end; i++)
      children.push(renderRow({ key: i, index: i, start: i * height }));
    return children;
  }, [start, end, height, renderRow]);
  return (
    <div className="scroll" ref={scroll} onScroll={leave}>
      {children}
      <div style={{ height: rows * height, position: "relative" }}>
        {rendered}
      </div>
    </div>
  );
}
