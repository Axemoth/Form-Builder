"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Layers2 } from "lucide-react";
import { DEFAULT_DESIGN, type FormDesign, type FieldDesign } from "@repo/trpc/shared/design";
import { contrastRatio } from "@repo/trpc/shared/form-quality";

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

// Local vector artwork scales with the intro and follows the form palette.
// Model output selects an enum only. No generated markup or remote assets.
function TitleIllustration({ motif }: { motif: FormDesign["brand"]["motif"] }) {
  if (!motif || motif === "none") return null;
  return (
    <svg aria-hidden="true" focusable="false" className="custom-title-art" data-art={motif}
      viewBox="0 0 180 88" fill="none" stroke="currentColor" strokeWidth="1.4">
      {motif === "botanical" && (
        <g strokeLinecap="round">
          <circle cx="96" cy="43" r="39" fill="currentColor" opacity=".09" stroke="none" />
          <path d="M19 76Q51 51 91 48T163 12M58 55Q72 40 75 19M98 47Q120 52 143 67M46 60Q36 53 28 35"/>
          <g fill="currentColor" stroke="none">
            <path d="M39 53Q15 51 13 26Q33 27 39 53M50 59Q27 57 10 70Q35 72 50 59"/>
            <path d="M66 44Q41 34 47 12Q67 23 66 44M71 34Q70 11 90 5Q86 26 71 34M72 39Q89 20 103 28Q91 42 72 39"/>
            <path d="M86 49Q74 73 47 75Q58 52 86 49M107 45Q101 20 121 10Q125 30 107 45M128 38Q142 16 169 11Q159 31 128 38"/>
            <path d="M126 58Q145 45 167 60Q147 70 126 58M111 50Q107 74 133 80Q133 62 111 50" opacity=".72"/>
            <circle cx="152" cy="42" r="3.5"/><circle cx="163" cy="36" r="2.5"/>
          </g>
        </g>
      )}
      {motif === "arch" && (
        <>
          {Array.from({length: 6}, (_,i) => (
            <path key={i} d={`M${32+i*6} 80V64a${58-i*6} ${58-i*6} 0 0 1 ${116-i*12} 0v16`}/>
          ))}
          <path d="M14 80H166M66 70h48M72 75h36"/>
          <path d="M72 65a18 18 0 0 1 36 0ZM146 6l3 10 10 3-10 3-3 10-3-10-10-3 10-3Z" fill="currentColor"/>
        </>
      )}
      {motif === "orbit" && (
        <g transform="translate(90 44)">
          <circle r="22" fill="currentColor" opacity=".14"/>
          {[0, 25, -25].map(angle => <ellipse key={angle} rx="80" ry="23" transform={`rotate(${angle})`}/>)}
          <circle r="11" fill="currentColor"/><circle cx="80" r="4" fill="currentColor"/>
          <circle cx="-43" cy="-38.4" r="3" fill="currentColor"/>
        </g>
      )}
      {motif === "wave" && (
        <>
          <circle cx="123" cy="32" r="28" fill="currentColor" opacity=".15" stroke="none"/>
          {Array.from({length: 12}, (_,i) => <path key={i} d={`M4 ${30+i*4} Q42 ${-19+i*5} 87 ${31+i*3} T176 ${20+i*4}`}/>)}
        </>
      )}
      {motif === "grid" && (
        <g transform="translate(10 4)" fill="currentColor" stroke="none">
          <path d="M0 0H40A40 40 0 0 1 0 40ZM0 40H40A40 40 0 0 1 0 80ZM40 40V0H80ZM40 80V40H80Z"/>
          <circle cx="120" cy="40" r="40" opacity=".17"/>
          <path d="M80 40A40 40 0 0 1 120 0V40H160A40 40 0 0 1 120 80V40Z"/>
        </g>
      )}
    </svg>
  );
}

export function CustomFormFrame({
  title,
  description,
  children,
  config = DEFAULT_DESIGN,
  preview = false,
  hasRequired = false,
}: {
  title: string;
  description?: string | null;
  children: ReactNode;
  config?: FormDesign;
  preview?: boolean;
  hasRequired?: boolean;
}) {
  const d = config;
  const surfaces = d.background.kind === "gradient"
    ? [d.colors.page, d.background.gradientTo] : [d.colors.page];
  const titleAccent = surfaces.every(surface => (contrastRatio(d.colors.primary, surface) ?? 0) >= 4.5)
    ? d.colors.primary : d.colors.text;
  const vars = {
    "--studio-title-accent": titleAccent,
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
            <TitleIllustration motif={d.brand.motif} />
            {d.brand.eyebrow && <span className="professional-eyebrow">{d.brand.eyebrow}</span>}
            <h1>{title || "Your next great conversation."}</h1>
            {description && <p>{description}</p>}
            {hasRequired && <div className="custom-intro-note">{d.copy.introRequired}</div>}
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
