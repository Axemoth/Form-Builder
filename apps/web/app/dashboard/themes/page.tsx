"use client";
import { PageHeader } from "~/components/layout/page-header";
import { ThemeCatalog } from "~/components/landing/theme-catalog";
export default function ThemeGalleryPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Theme gallery"
        description="Choose a starting design for your next form."
      />
      <ThemeCatalog />
      <div className="theme-gallery-note">
        <span>Made to work everywhere.</span> Every theme supports all nine field types, conditional
        questions, and multi-page forms.
      </div>
    </div>
  );
}
