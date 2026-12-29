"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Layers2 } from "lucide-react";
import { DEFAULT_DESIGN, type FormDesign, type FieldDesign } from "@repo/trpc/shared/design";

const DesignContext = createContext<FormDesign | null>(null);
export const useFormDesign = () => useContext(DesignContext);
const fonts = {
  inter: "var(--font-inter), Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, Consolas, monospace",
  system: "system-ui, sans-serif",
};

export function fieldDesignStyle(style?: FieldDesign): CSSProperties | undefined {
  if (!style) return undefined;
  return Object.fromEntries(
    Object.entries(style).map(([key, value]) => [
      `--studio-${({ background: "input", text: "input-text", label: "label", border: "border", radius: "field-radius", height: "field-height", labelSize: "label-size" } as Record<string, string>)[key]}`,
      typeof value === "number" ? `${value}px` : value,
    ]),
  ) as CSSProperties;
}

export function CustomFormFrame({
  title,
  description,
  children,
  config = DEFAULT_DESIGN,
  preview = false,
}: {
  title: string;
  description?: string | null;
  children: ReactNode;
  config?: FormDesign;
  preview?: boolean;
}) {
  const d = config;
  const vars = {
    "--form-accent": d.colors.primary,
    "--form-soft": d.colors.selected,
    "--form-ink": d.colors.text,
    "--form-muted": d.colors.muted,
    "--studio-card": d.colors.card,
    "--studio-input": d.colors.input,
    "--studio-input-text": d.colors.inputText,
    "--studio-border": d.colors.border,
    "--studio-label": d.colors.label,
    "--studio-error": d.colors.error,
    "--studio-success": d.colors.success,
    "--studio-focus": d.colors.focus,
    "--studio-button-text": d.colors.buttonText,
    "--studio-button-hover": d.buttons.hover,
    "--studio-font": fonts[d.typography.font],
    "--studio-heading-font":
      fonts[
        d.typography.headingFont && d.typography.headingFont !== "inherit"
          ? d.typography.headingFont
          : d.typography.font
      ],
    "--studio-heading": `${d.typography.headingSize}px`,
    "--studio-body": `${d.typography.bodySize}px`,
    "--studio-label-size": `${d.typography.labelSize}px`,
    "--studio-weight": d.typography.weight,
    "--studio-width": `${d.layout.width}px`,
    "--studio-padding": `${d.layout.padding}px`,
    "--studio-gap": `${d.layout.gap}px`,
    "--studio-radius": `${d.layout.radius}px`,
    "--studio-shadow": {
      none: "none",
      soft: "0 6px 35px #17243b08",
      lifted: "0 18px 60px #17243b22",
    }[d.layout.shadow],
    "--studio-field-height": `${d.fields.height}px`,
    "--studio-field-radius": `${d.fields.radius}px`,
    "--studio-field-border": `${d.fields.borderWidth}px`,
    "--studio-options": d.fields.optionColumns,
    "--studio-button-radius": `${d.buttons.radius}px`,
    "--studio-button-height": `${d.buttons.height}px`,
    "--studio-button-size": `${d.buttons.fontSize}px`,
    "--studio-mobile-padding": `${d.mobile.padding}px`,
    "--studio-mobile-heading": `${d.mobile.headingSize}px`,
    "--studio-mobile-gap": `${d.mobile.gap}px`,
    backgroundColor: d.colors.page,
    backgroundImage:
      d.background.kind === "gradient"
        ? `linear-gradient(${d.background.angle}deg, ${d.colors.page}, ${d.background.gradientTo})`
        : d.background.kind === "image" && d.background.image
          ? `linear-gradient(${d.background.overlay}${Math.round(d.background.opacity * 255)
              .toString(16)
              .padStart(2, "0")},${d.background.overlay}${Math.round(d.background.opacity * 255)
              .toString(16)
              .padStart(2, "0")}), url(${JSON.stringify(d.background.image)})`
          : undefined,
  } as CSSProperties;
  return (
    <DesignContext.Provider value={d}>
      <div
        className={`professional-form custom-form ${preview ? "custom-form-preview" : ""} custom-layout-${d.layout.mode} custom-fields-${d.fields.style} custom-labels-${d.fields.labelPosition} custom-buttons-${d.buttons.align} custom-progress-${d.progress.position} custom-progress-${d.progress.style} ${d.progress.show ? "" : "custom-progress-hidden"}`}
        style={vars}
      >
        {(d.brand.name || d.brand.logo) && (
          <header
            className="custom-brand-header"
            style={{
              justifyContent:
                d.brand.align === "center"
                  ? "center"
                  : d.brand.align === "right"
                    ? "flex-end"
                    : "flex-start",
            }}
          >
            {d.brand.logo ? (
              <img
                src={d.brand.logo}
                alt={d.brand.name || "Form logo"}
                style={{ width: d.brand.logoWidth }}
              />
            ) : (
              <span>
                <Layers2 size={22} />
                {d.brand.name}
              </span>
            )}
          </header>
        )}
        {d.brand.cover && (
          <div className="custom-cover">
            <img src={d.brand.cover} alt="" />
          </div>
        )}
        <main className="custom-form-layout">
          <aside className="custom-form-intro" style={{ textAlign: d.typography.align }}>
            <span className="professional-eyebrow">{d.brand.eyebrow}</span>
            <h1>{title || "Your next great conversation."}</h1>
            {description && <p>{description}</p>}
            <div className="custom-intro-note">{d.copy.introRequired}</div>
          </aside>
          <section className="professional-form-card" aria-label={d.copy.response}>
            {children}
          </section>
        </main>
        {(d.brand.footer || d.brand.poweredBy) && (
          <footer className="professional-form-footer">
            <span>{d.brand.footer}</span>
            {d.brand.poweredBy && <Link href="/">Made with AxeForm ↗</Link>}
          </footer>
        )}
      </div>
    </DesignContext.Provider>
  );
}
