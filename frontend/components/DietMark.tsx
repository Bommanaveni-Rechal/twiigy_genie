import { vegLabel } from "@/lib/commerce";

function dietKind(vegType: string): "veg" | "egg" | "nonveg" {
  if (vegType === "veg") return "veg";
  if (vegType === "egg") return "egg";
  return "nonveg";
}

const COLORS = {
  veg: "#23845B",
  egg: "#C9892A",
  nonveg: "#C94A43",
} as const;

export function DietMark({
  vegType, className = "h-4 w-4", invert = false,
}: { vegType: string; className?: string; invert?: boolean }) {
  const kind = dietKind(vegType);
  const label = vegLabel(vegType);
  const color = invert ? "#FFFFFF" : COLORS[kind];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] border ${className}`}
      style={{ borderColor: color }}
      title={label}
      aria-label={label}
      role="img"
    >
      {kind === "nonveg" ? (
        <svg viewBox="0 0 12 12" className="h-[62%] w-[62%]" aria-hidden="true">
          <path d="M6 2.1 10.3 9.5H1.7Z" fill={color} />
        </svg>
      ) : (
        <span className="h-[46%] w-[46%] rounded-full" style={{ background: color }} />
      )}
    </span>
  );
}
