"use client";

export type PreviewZoomMode = "readable" | "fit" | "actual";

export function previewSizing(
  device: "desktop" | "mobile",
  availableWidth: number,
  mode: PreviewZoomMode,
) {
  if (device === "mobile")
    return { width: 390, scale: availableWidth ? Math.min(1, availableWidth / 390) : 1 };
  if (mode === "readable")
    return { width: Math.max(700, Math.min(1100, availableWidth || 700)), scale: 1 };
  return {
    width: 1000,
    scale: mode === "fit" && availableWidth ? Math.min(1, availableWidth / 1000) : 1,
  };
}

export function PreviewZoom({
  value,
  onChange,
  label,
}: {
  value: PreviewZoomMode;
  onChange: (value: PreviewZoomMode) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as PreviewZoomMode)}
    >
      <option value="readable">Readable · 100%</option>
      <option value="fit">Fit to panel</option>
      <option value="actual">Full desktop · 100%</option>
    </select>
  );
}
