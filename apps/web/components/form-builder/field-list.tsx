"use client";

import { useState } from "react";
import { ChevronUp, ChevronDown, Plus, Compass, ChevronRight, HelpCircle, Eye } from "lucide-react";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { FieldTypeIcon } from "~/components/form-builder/field-type-icon";
import { FieldEditor } from "~/components/form-builder/field-editor";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

interface FieldOption {
  label: string;
  value: string;
  order: number;
}

interface FieldValidations {
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: string;
  logic?: {
    fieldId: string;
    value: string | number | boolean;
  };
}

interface FormField {
  id?: string;
  clientId?: string;
  type: string;
  label: string;
  placeholder?: string;
  required: boolean;
  order: number;
  options?: FieldOption[];
  validations?: FieldValidations;
}

interface FieldListProps {
  fields: FormField[];
  onFieldsChange: (updatedFields: FormField[]) => void;
}

const FIELD_TYPES = [
  {
    type: "short_text",
    name: "Short Text",
    secondary: "Single Line",
    desc: "Single-line short text input",
  },
  {
    type: "long_text",
    name: "Long Text",
    secondary: "Multi Line",
    desc: "Detailed multi-line text area",
  },
  {
    type: "email",
    name: "Email Address",
    secondary: "Email Input",
    desc: "Valid email address capture",
  },
  {
    type: "number",
    name: "Number",
    secondary: "Numeric Input",
    desc: "Quantities, counts, or values",
  },
  {
    type: "single_select",
    name: "Single Select",
    secondary: "Dropdown",
    desc: "Choose one from a list",
  },
  {
    type: "multi_select",
    name: "Multi Select",
    secondary: "Checkboxes",
    desc: "Choose multiple from options",
  },
  {
    type: "checkbox",
    name: "Toggle",
    secondary: "Yes / No",
    desc: "Simple binary yes/no toggle",
  },
  {
    type: "rating",
    name: "Rating",
    secondary: "Star Scale",
    desc: "Visual star rating scale",
  },
  {
    type: "date",
    name: "Date Picker",
    secondary: "Calendar",
    desc: "Calendar date input select",
  },
];

export function FieldList({ fields, onFieldsChange }: FieldListProps) {
  const [expandedFieldKey, setExpandedFieldKey] = useState<string | null>(null);

  const createClientId = () => {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
    return `field-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  const getFieldKey = (field: FormField, index: number) =>
    field.id || field.clientId || `field-${index}`;

  const handleAddField = (type: string) => {
    const nextOrder = fields.length;
    const fieldTypeMeta = FIELD_TYPES.find((f) => f.type === type);
    const fieldName = fieldTypeMeta?.name || "Question";
    const clientId = createClientId();

    const newField: FormField = {
      clientId,
      type,
      label: `Untitled ${fieldName} Field`,
      placeholder: "",
      required: false,
      order: nextOrder,
      options:
        type === "single_select" || type === "multi_select"
          ? [
              { label: "Option 1", value: "option-1", order: 0 },
              { label: "Option 2", value: "option-2", order: 1 },
            ]
          : undefined,
    };

    const updated = [...fields, newField];
    onFieldsChange(updated);
    // Auto expand newly added field
    setExpandedFieldKey(clientId);
  };

  const handleFieldChange = (index: number, updatedField: FormField) => {
    const updated = fields.map((f, i) => (i === index ? updatedField : f));
    onFieldsChange(updated);
  };

  const handleDeleteField = (index: number) => {
    const deletedFieldKey = fields[index] ? getFieldKey(fields[index], index) : null;
    const updated = fields.filter((_, i) => i !== index).map((f, i) => ({ ...f, order: i })); // Reset order index sequential
    onFieldsChange(updated);
    if (expandedFieldKey === deletedFieldKey) {
      setExpandedFieldKey(null);
    }
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    if (direction === "up" && index === 0) return;
    if (direction === "down" && index === fields.length - 1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const updated = [...fields];

    const fieldA = updated[index];
    const fieldB = updated[targetIndex];
    if (!fieldA || !fieldB) return;

    // Swap orders
    const tempOrder = fieldA.order;
    fieldA.order = fieldB.order;
    fieldB.order = tempOrder;

    // Swap index position
    updated[index] = fieldB;
    updated[targetIndex] = fieldA;

    onFieldsChange(updated);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4 border-b border-slate-200/30 pb-3">
        <h3 className="font-sans text-sm uppercase tracking-wider text-blue-600 font-bold flex items-center gap-1.5">
          <Compass className="w-4 h-4" />
          Form Fields ({fields.length})
        </h3>
        <span className="text-[10px] text-slate-800/40 font-mono">Use arrows to reorder</span>
      </div>

      {/* Field Cards render loops */}
      <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1 axe-scrollbar">
        {fields.map((field, idx) => {
          const fieldKey = getFieldKey(field, idx);
          const isExpanded = expandedFieldKey === fieldKey;
          const fieldTypeMeta = FIELD_TYPES.find((f) => f.type === field.type);

          return (
            <div
              key={fieldKey}
              className={cn(
                "rounded-xl border transition-all duration-300 p-3 bg-white/60 border-slate-200/60 shadow-md",
                isExpanded && "border-blue-600/30 bg-white/90",
              )}
            >
              {/* Row Header */}
              <div className="flex items-center justify-between gap-3">
                {/* Left: Icon & Label */}
                <div
                  className="flex-1 flex items-center gap-3 cursor-pointer select-none"
                  onClick={() => setExpandedFieldKey(isExpanded ? null : fieldKey)}
                >
                  <FieldTypeIcon type={field.type} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-800 leading-tight truncate">
                      {field.label || "Configure query label..."}
                    </div>
                    <div className="text-[9px] text-slate-800/40 font-mono mt-0.5 uppercase tracking-wide flex items-center gap-1.5">
                      <span>{field.type.replace("_", " ")}</span>
                      {fieldTypeMeta && (
                        <>
                          <span>•</span>
                          <span className="text-blue-600/80">{fieldTypeMeta.secondary}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: sorting up / down buttons & expand indicators */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, "up")}
                    className="w-7 h-7 rounded-lg text-slate-800/40 hover:text-blue-600 hover:bg-slate-200 disabled:opacity-20"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={idx === fields.length - 1}
                    onClick={() => handleMove(idx, "down")}
                    className="w-7 h-7 rounded-lg text-slate-800/40 hover:text-blue-600 hover:bg-slate-200 disabled:opacity-20"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </Button>
                  <div className="h-4 w-[1px] bg-slate-200/60 mx-1" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setExpandedFieldKey(isExpanded ? null : fieldKey)}
                    className="w-7 h-7 rounded-lg text-slate-800/40 hover:text-slate-800 hover:bg-slate-200"
                  >
                    <ChevronRight
                      className={cn(
                        "w-4 h-4 transition-transform duration-300",
                        isExpanded && "rotate-90 text-blue-600",
                      )}
                    />
                  </Button>
                </div>
              </div>

              {/* Expansions form editor */}
              {isExpanded && (
                <FieldEditor
                  field={field}
                  onChange={(updated) => handleFieldChange(idx, updated)}
                  onDelete={() => handleDeleteField(idx)}
                />
              )}
            </div>
          );
        })}

        {fields.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 bg-white/10 rounded-xl border border-dashed border-slate-200/50 p-6 text-center">
            <HelpCircle className="w-8 h-8 text-slate-800/30 mb-3" />
            <p className="text-xs text-slate-800/50 leading-relaxed max-w-[240px]">
              No fields added yet. Add your first question field using the button below.
            </p>
          </div>
        )}
      </div>

      {/* Add Field Button */}
      <div className="pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="w-full workspace-primary rounded-xl py-6 font-semibold flex items-center justify-center gap-2 text-xs shadow-md">
              <Plus className="w-4 h-4" />
              Add a New Field
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="center"
            className="professional-ui w-[280px] max-h-[350px] overflow-y-auto workspace-panel border-slate-200 text-slate-800 p-1.5 space-y-0.5 axe-scrollbar z-50"
          >
            {FIELD_TYPES.map((type) => (
              <DropdownMenuItem
                key={type.type}
                onClick={() => handleAddField(type.type)}
                className="flex items-center gap-3 p-2 rounded-lg cursor-pointer hover:bg-slate-200/60"
              >
                <FieldTypeIcon type={type.type} className="w-7 h-7" />
                <div className="text-left min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800 truncate">
                      {type.name}
                    </span>
                    <span className="text-[8px] font-mono text-blue-600/80 px-1 py-0.5 bg-blue-600/10 border border-blue-600/20 rounded shrink-0">
                      {type.secondary}
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-800/40 truncate leading-none mt-1">
                    {type.desc}
                  </div>
                </div>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
