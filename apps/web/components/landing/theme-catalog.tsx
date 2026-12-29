"use client";

import Link from "next/link";
import { ArrowRight, Check, Layers2, Anchor } from "lucide-react";

export const FORM_THEMES = [
  {
    id: "midnight-lime",
    name: "Midnight & Lime",
    category: "CUSTOM TEMPLATE",
    description:
      "A dark, high-contrast canvas with a lime accent and a spacious multi-step layout.",
    features: [
      "Charcoal and lime palette",
      "Step-by-step progress",
      "Editable branding and layout",
    ],
  },
  {
    id: "stark",
    name: "Executive",
    category: "FOR BUSINESS",
    description:
      "A considered, modern canvas for customer feedback, enquiries, and your next big idea.",
    features: ["Navy and white palette", "Clear, accessible fields", "Made for company workflows"],
  },
  {
    id: "batman",
    name: "Marwadi University",
    category: "FOR EDUCATION",
    description:
      "A distinctive academic identity for campus registrations, student feedback, and university events.",
    features: ["University branding", "Teal and warm gold accents", "Designed for campus life"],
  },
  {
    id: "wano",
    name: "One Piece",
    category: "FOR THE ADVENTUROUS",
    description:
      "Your original Grand Line experience, with Wano colours, cherry blossoms, and a little adventure.",
    features: ["Original Wano design", "Immersive animated details", "A personality of its own"],
  },
] as const;

export function ThemeCatalog() {
  return (
    <>
      <div className="theme-catalog">
        {FORM_THEMES.map((theme) => (
          <article
            key={theme.id}
            className={`theme-catalog-card theme-${theme.id}`}
            data-motion-reveal
          >
            <div className="theme-card-preview" aria-hidden="true">
              <div className="mini-form-brand">
                {theme.id === "batman" ? (
                  <img src="/brand/marwadi-university.svg" alt="" />
                ) : theme.id === "wano" ? (
                  <>
                    <Anchor size={18} />
                    <span>Grand Line</span>
                  </>
                ) : (
                  <>
                    <Layers2 size={18} />
                    <span>Acme & Co.</span>
                  </>
                )}
              </div>
              <div className="mini-form-title">
                {theme.id === "batman"
                  ? "Campus. Community. You."
                  : theme.id === "wano"
                    ? "Your next adventure"
                    : "Let’s make great things."}
              </div>
              <span className="mini-label">Your name</span>
              <div className="mini-input" />
              <span className="mini-label">How can we help?</span>
              <div className="mini-input mini-textarea" />
              <div className="mini-button">
                Submit response <ArrowRight size={12} />
              </div>
            </div>
            <div className="theme-card-body">
              <span className="professional-eyebrow">{theme.category}</span>
              <h3>{theme.name}</h3>
              <p>{theme.description}</p>
              <ul>
                {theme.features.map((feature) => (
                  <li key={feature}>
                    <Check size={14} />
                    {feature}
                  </li>
                ))}
              </ul>
              <Link
                href={
                  theme.id === "midnight-lime"
                    ? "/dashboard?create=true&theme=custom&design=midnight-lime"
                    : `/dashboard?create=true&theme=${theme.id}`
                }
                className="theme-use-link"
              >
                Use this theme <ArrowRight size={16} />
              </Link>
            </div>
          </article>
        ))}
      </div>
      <div className="studio-entry-card" data-motion-reveal>
        <div>
          <h3>Custom Studio</h3>
          <p>
            Start with a design template, build from a blank canvas, or reuse your own saved
            designs. Customize colours, typography, branding, and every question.
          </p>
        </div>
        <Link href="/dashboard?create=true&theme=custom">
          Open Custom Studio <ArrowRight size={15} />
        </Link>
      </div>
    </>
  );
}
