"use client";

import {
  useId,
  type ReactNode,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { CustomFormFrame, useFormDesign } from "./custom-form-frame";
import { type FormDesign } from "@repo/trpc/shared/design";
import { Heart } from "lucide-react";
import { ArrowUpRight, Check, Layers2, Star } from "lucide-react";
import Link from "next/link";

export function ProfessionalBrand({ university = false }: { university?: boolean }) {
  return university ? (
    // The original university artwork is kept locally so forms do not depend on a remote asset.
    <img src="/brand/marwadi-university.svg" alt="Marwadi University" className="mu-logo" />
  ) : (
    <span className="professional-brand">
      <span className="professional-brand-mark">
        <Layers2 size={20} />
      </span>
      AxeForm<span className="professional-brand-edition">Business</span>
    </span>
  );
}

export function ProfessionalFormFrame({
  themeName,
  title,
  description,
  children,
  preview = false,
  themeConfig,
  hasRequired = false,
}: {
  themeName: string;
  title: string;
  description?: string | null;
  children: ReactNode;
  preview?: boolean;
  hasRequired?: boolean;
  themeConfig?: FormDesign | null;
}) {
  if (themeName === "custom")
    return (
      <CustomFormFrame
        title={title}
        description={description}
        config={themeConfig || undefined}
        hasRequired={hasRequired}
        preview={preview}
      >
        {children}
      </CustomFormFrame>
    );
  const university = themeName === "batman";
  return (
    <div
      className={`professional-form ${university ? "university-form" : "business-form"} ${preview ? "form-preview-frame" : ""}`}
    >
      <div className="professional-form-topbar">
        <ProfessionalBrand university={university} />
        <span className="form-topbar-caption">
          {preview ? "Live preview" : university ? "University forms" : "A better way to connect"}
        </span>
      </div>
      <main className="professional-form-layout">
        <aside className="professional-form-intro">
          <span className="professional-eyebrow">
            {university ? "MARWADI UNIVERSITY" : "YOUR VOICE MATTERS"}
          </span>
          <h1>{title || "Your form, beautifully simple."}</h1>
          <p>
            {description ||
              "Please take a moment to share your details. We look forward to hearing from you."}
          </p>
          <div className="form-intro-rule" />
          <p className="form-intro-note">
            Fields marked with <span>*</span> are required.
          </p>
          <div className="form-intro-art" aria-hidden="true">
            <span />
            <span />
            <span />
            <ArrowUpRight size={34} />
          </div>
          {university && <span className="university-location">Rajkot, Gujarat · India</span>}
        </aside>
        <section className="professional-form-card" aria-label="Form questions">
          {children}
        </section>
      </main>
      <footer className="professional-form-footer">
        <span>
          {university ? "Marwadi University theme" : "Thoughtfully designed. Simply connected."}
        </span>
        <Link href="/">
          Made with AxeForm <ArrowUpRight size={12} />
        </Link>
      </footer>
    </div>
  );
}

function FieldLabel({ label, required, id }: { label: string; required?: boolean; id?: string }) {
  const design = useFormDesign();
  return (
    <label className="professional-field-label" htmlFor={id}>
      {label}
      {required && <span aria-label={design?.copy.requiredHint || "required"}> *</span>}
    </label>
  );
}

export function ProfessionalInput({
  label,
  error,
  required,
  multiline = false,
  ...props
}: {
  label: string;
  error?: string;
  required?: boolean;
  multiline?: boolean;
} & (InputHTMLAttributes<HTMLInputElement> | TextareaHTMLAttributes<HTMLTextAreaElement>)) {
  const generatedId = useId();
  const id = props.id || generatedId;
  const errorId = `${id}-error`;
  const shared = {
    ...props,
    id,
    required,
    "aria-invalid": !!error,
    "aria-describedby": error ? errorId : undefined,
    className: `professional-input ${props.className || ""}`,
  };
  return (
    <div className="professional-field">
      <FieldLabel label={label} required={required} id={id} />
      {multiline ? (
        <textarea {...(shared as TextareaHTMLAttributes<HTMLTextAreaElement>)} rows={4} />
      ) : (
        <input {...(shared as InputHTMLAttributes<HTMLInputElement>)} />
      )}
      {error && (
        <p id={errorId} role="alert" className="professional-field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProfessionalChoice({
  type,
  label,
  required,
  error,
  options = [],
  value,
  onChange,
}: {
  type: "single_select" | "multi_select" | "checkbox" | "rating";
  label: string;
  required?: boolean;
  error?: string;
  options?: { label: string; value: string }[];
  value: string | string[] | boolean | number;
  onChange: (value: any) => void;
}) {
  const id = useId();
  const design = useFormDesign();
  return (
    <fieldset
      className="professional-field"
      aria-describedby={error ? `${id}-error` : undefined}
      aria-invalid={!!error}
    >
      <legend className="professional-field-label">
        {label}
        {required && <span> *</span>}
      </legend>
      {type === "rating" ? (
        <div className="professional-rating" role="group" aria-label={label}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={
                design
                  ? design.copy.ratingOutOf.replace("{value}", String(n)).replace("{max}", "5")
                  : `${n} out of 5`
              }
              aria-pressed={Number(value) === n}
              data-selected={Number(value) >= n}
              onClick={() => onChange(n)}
            >
              {design?.fields.rating === "numbers" ? (
                <span className="custom-rating-number">{n}</span>
              ) : design?.fields.rating === "hearts" ? (
                <Heart size={23} fill={Number(value) >= n ? "currentColor" : "none"} />
              ) : (
                <Star size={23} fill={Number(value) >= n ? "currentColor" : "none"} />
              )}
            </button>
          ))}
          <span>
            {Number(value) > 0 ? `${value} / 5` : design?.copy.ratingHint || "Select a rating"}
          </span>
        </div>
      ) : type === "checkbox" ? (
        <label className="professional-checkbox">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
          <span>{required ? design?.copy.confirm || "I confirm" : design?.copy.yes || "Yes"}</span>
        </label>
      ) : (
        <div className="professional-choices">
          {options.map((option) => {
            const selected =
              type === "multi_select"
                ? Array.isArray(value) && value.includes(option.value)
                : value === option.value;
            return (
              <label key={option.value} className="professional-choice" data-selected={selected}>
                <input
                  type={type === "multi_select" ? "checkbox" : "radio"}
                  name={id}
                  checked={selected}
                  onChange={() =>
                    onChange(
                      type === "multi_select"
                        ? selected
                          ? (value as string[]).filter((v) => v !== option.value)
                          : [...(Array.isArray(value) ? value : []), option.value]
                        : option.value,
                    )
                  }
                />
                <span>{option.label}</span>
                {selected && <Check size={15} />}
              </label>
            );
          })}
        </div>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="professional-field-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
