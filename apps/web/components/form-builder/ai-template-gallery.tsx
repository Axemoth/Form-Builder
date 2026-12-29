"use client";

import { BookmarkPlus, Check, LayoutTemplate } from "lucide-react";
import {
  DEFAULT_DESIGN,
  DESIGN_TEMPLATES,
  designFromTemplate,
  type FormDesign,
} from "@repo/trpc/shared/design";

type Props = {
  selected: string;
  savedDesigns: { id: string; name: string; config: FormDesign }[];
  onSelect: (id: string, design: FormDesign) => void;
  currentDesign: FormDesign;
  onSaveDesign: (event: React.MouseEvent<HTMLButtonElement>) => void;
  savingDisabled: boolean;
};

function DesignCard({
  name,
  description,
  config,
  selected,
  onClick,
}: {
  name: string;
  description: string;
  config: FormDesign;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ai-template-card"
      aria-label={`Use ${name} design`}
      aria-pressed={selected}
      onClick={onClick}
    >
      <span
        className={`ai-template-mini ai-template-mini-${config.layout.mode}`}
        style={{ background: config.colors.page, color: config.colors.text }}
        aria-hidden="true"
      >
        <span className="ai-template-mini-intro">
          <i style={{ background: config.colors.primary }} />
          <b
            style={{
              fontFamily: config.typography.font === "serif" ? "Georgia, serif" : "inherit",
            }}
          >
            Your next
            <br />
            conversation.
          </b>
        </span>
        <span
          className="ai-template-mini-form"
          style={{
            background: config.colors.card,
            borderColor: config.colors.border,
            borderRadius: Math.min(config.layout.radius, 12),
          }}
        >
          {[0, 1].map((i) => (
            <span key={i}>
              <i style={{ background: config.colors.label }} />
              <em
                style={{
                  background: config.colors.input,
                  borderColor: config.colors.border,
                  borderRadius: Math.min(config.fields.radius, 5),
                }}
              />
            </span>
          ))}
          <strong
            style={{
              background: config.colors.primary,
              borderRadius: Math.min(config.buttons.radius, 8),
            }}
          />
        </span>
        {selected && (
          <span className="ai-template-selected">
            <Check size={12} />
          </span>
        )}
      </span>
      <span className="ai-template-card-copy">
        <strong>{name}</strong>
        <small>{description}</small>
      </span>
    </button>
  );
}

export function AiTemplateGallery({
  selected,
  savedDesigns,
  onSelect,
  currentDesign,
  onSaveDesign,
  savingDisabled,
}: Props) {
  return (
    <div className="ai-panel-content ai-template-gallery">
      <div>
        <h4>
          <LayoutTemplate size={16} /> Choose your starting look
        </h4>
        <p className="studio-section-note">
          Apply a design here, then edit it or ask AI to adapt it. Your questions stay in place.
          Undo is available.
        </p>
      </div>
      <div className="ai-template-utilities">
        <button type="button" onClick={onSaveDesign} disabled={savingDisabled}>
          <BookmarkPlus size={12} /> Save current design
        </button>
        <button type="button" onClick={() => onSelect("current", currentDesign)}>
          Use Studio snapshot
        </button>
        <button type="button" onClick={() => onSelect("blank", DEFAULT_DESIGN)}>
          Start from blank
        </button>
      </div>
      <h5>Studio templates</h5>
      <div className="ai-template-grid">
        {DESIGN_TEMPLATES.map((template) => (
          <DesignCard
            key={template.id}
            name={template.name}
            description={template.description}
            config={designFromTemplate(template.id)}
            selected={selected === template.id}
            onClick={() => onSelect(template.id, designFromTemplate(template.id))}
          />
        ))}
      </div>
      <h5>My designs</h5>
      {savedDesigns.length ? (
        <div className="ai-template-grid">
          {savedDesigns.map((item) => (
            <DesignCard
              key={item.id}
              name={item.name}
              description="Your saved company design"
              config={item.config}
              selected={selected === `saved:${item.id}`}
              onClick={() => onSelect(`saved:${item.id}`, item.config)}
            />
          ))}
        </div>
      ) : (
        <p className="studio-section-note">
          Designs saved under My designs in Custom Studio appear here too.
        </p>
      )}
    </div>
  );
}
