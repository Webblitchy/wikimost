import { useRef, useState, type CSSProperties, type ReactNode } from "react";

export type Dir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const EDGE = 8;
const CORNER = 16;

const ZONES: Record<Dir, { cursor: string; style: CSSProperties }> = {
  n:  { cursor: "ns-resize",   style: { top: 0, left: CORNER, right: CORNER, height: EDGE } },
  s:  { cursor: "ns-resize",   style: { bottom: 0, left: CORNER, right: CORNER, height: EDGE } },
  w:  { cursor: "ew-resize",   style: { left: 0, top: CORNER, bottom: CORNER, width: EDGE } },
  e:  { cursor: "ew-resize",   style: { right: 0, top: CORNER, bottom: CORNER, width: EDGE } },
  nw: { cursor: "nwse-resize", style: { top: 0, left: 0, width: CORNER, height: CORNER } },
  ne: { cursor: "nesw-resize", style: { top: 0, right: 0, width: CORNER, height: CORNER } },
  sw: { cursor: "nesw-resize", style: { bottom: 0, left: 0, width: CORNER, height: CORNER } },
  se: { cursor: "nwse-resize", style: { bottom: 0, right: 0, width: CORNER, height: CORNER } },
};

type Props = {
  width?: number | string | null;
  editable: boolean;
  onCommit: (width: number) => void;
  /** Called during draging with the current width, at the end: with null */
  onLiveWidthChange?: (width: number | null) => void;
  directions?: Dir[];
  minWidth?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

export function ResizableMedia({
  width,
  editable,
  onCommit,
  onLiveWidthChange,
  directions = ["n", "s", "e", "w", "ne", "nw", "se", "sw"],
  minWidth = 50,
  className,
  style,
  children,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);

  const startResize = (e: React.PointerEvent, dir: Dir) => {
    e.preventDefault();
    e.stopPropagation();

    const box = ref.current;
    if (!box) return;

    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = box.offsetWidth;
    const ratio = startWidth / (box.offsetHeight || 1);
    const maxWidth =
      box.closest(".ProseMirror")?.clientWidth ?? Number.POSITIVE_INFINITY;

    let last = startWidth;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      let delta = 0;
      if (dir.includes("e")) delta = dx;
      else if (dir.includes("w")) delta = -dx;
      else if (dir === "s") delta = dy * ratio;
      else if (dir === "n") delta = -dy * ratio;

      last = Math.round(Math.min(maxWidth, Math.max(minWidth, startWidth + delta)));
      setLiveWidth(last);
      onLiveWidthChange?.(last);
    };

    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
      // Commit first, then remove the live width : to avoid a flash of the previous size
      onCommit(last);
      setLiveWidth(null);
      onLiveWidthChange?.(null);
    };

    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  };

  return (
    <div
      ref={ref}
      className={className}
      contentEditable={false}
      style={{
        position: "relative",
        maxWidth: "100%",
        ...style,
        width: liveWidth ?? width ?? undefined,
      }}
    >
      {children}

      {editable &&
        directions.map((dir) => (
          <div
            key={dir}
            onPointerDown={(e) => startResize(e, dir)}
            onMouseDown={(e) => e.preventDefault()}
            style={{
              position: "absolute",
              touchAction: "none",
              cursor: ZONES[dir].cursor,
              ...ZONES[dir].style,
            }}
          />
        ))}
    </div>
  );
}
