import type { Label, Stance } from "../lib/types.ts";

type P = { size?: number };
const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: false,
});

export const IconCheck = ({ size = 24 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16 9.8" /></svg>
);
export const IconCross = ({ size = 24 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></svg>
);
export const IconPartial = ({ size = 24 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" /></svg>
);
export const IconQuestion = ({ size = 24 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8" /><path d="M12 16.8h.01" /></svg>
);
export const IconClock = ({ size = 24 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 7.5V12l3 2" /></svg>
);
export const IconInfo = ({ size = 20 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
);
export const IconAlert = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M12 4 3 20h18z" /><path d="M12 10v4.5M12 17.5h.01" /></svg>
);
export const IconClose = ({ size = 24 }: P) => (
  <svg {...base(size)}><path d="m6 6 12 12M18 6 6 18" /></svg>
);
export const IconExternal = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);
export const IconDot = ({ size = 20 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" /></svg>
);
export const IconRing = ({ size = 20 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="8" /></svg>
);

export function LabelGlyph({ label, size = 28 }: { label: Label; size?: number }) {
  switch (label) {
    case "supported":
      return <IconCheck size={size} />;
    case "contradicted":
      return <IconCross size={size} />;
    case "misleading":
      return <IconPartial size={size} />;
    case "review":
      return <IconClock size={size} />;
    default:
      return <IconQuestion size={size} />;
  }
}

export function StanceGlyph({ stance }: { stance: Stance }) {
  if (stance === "supports") return <IconCheck size={16} />;
  if (stance === "contradicts") return <IconCross size={16} />;
  return <IconInfo size={16} />;
}

export const IconShield = ({ size = 24 }: P) => (
  <svg {...base(size)}><path d="M12 3 5 6v5.5c0 4.2 2.8 7.6 7 9.5 4.2-1.9 7-5.3 7-9.5V6z" /><path d="m8.8 12 2.4 2.4 4-4.4" /></svg>
);