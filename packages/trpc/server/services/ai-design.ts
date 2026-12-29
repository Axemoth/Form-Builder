import { DESIGN_TEMPLATES, designFromTemplate, type FormDesign } from "../../shared/design";
import type { AiBrandLocks } from "../../shared/ai";

export const AI_DESIGN_RECIPES = [
  "minimal",
  "corporate",
  "academic",
  "event",
  "creative",
  "feedback",
  "midnight-lime",
  "editorial",
  "technical",
  "celebration",
] as const;
export type AiDesignRecipe = (typeof AI_DESIGN_RECIPES)[number];
export type DesignChange = { path: string; value: string | number | boolean };
export const AI_DESIGN_PALETTES = [
  "navy-teal",
  "violet",
  "forest",
  "sand",
  "midnight",
  "rose",
  "cobalt",
  "charcoal",
] as const;
type Palette = (typeof AI_DESIGN_PALETTES)[number];
const styledRecipes = {
  editorial: {
    template: "minimal",
    palette: "sand",
    category: "Editorial",
    description:
      "Warm magazine-style applications and invitations. Centered column, serif display title, understated inputs and generous margins.",
    changes: {
      "typography.font": "inter",
      "typography.headingFont": "serif",
      "typography.headingSize": 58,
      "typography.bodySize": 16,
      "typography.weight": "500",
      "layout.width": 820,
      "layout.padding": 48,
      "layout.gap": 27,
      "layout.radius": 6,
      "layout.shadow": "none",
      "fields.style": "underline",
      "fields.radius": 0,
      "fields.height": 48,
      "buttons.align": "left",
      "buttons.radius": 4,
      "progress.style": "steps",
      "mobile.headingSize": 37,
      "mobile.padding": 24,
    },
  },
  technical: {
    template: "corporate",
    palette: "midnight",
    category: "Technical",
    description:
      "Developer intake and product research. Dark split layout, monospaced title, compact outlined controls and clear progress.",
    changes: {
      "typography.headingFont": "mono",
      "typography.headingSize": 46,
      "typography.bodySize": 15,
      "layout.mode": "split",
      "layout.width": 1100,
      "layout.padding": 32,
      "layout.gap": 21,
      "layout.radius": 12,
      "fields.radius": 8,
      "fields.height": 46,
      "fields.optionColumns": "2",
      "buttons.radius": 8,
      "background.kind": "gradient",
      "background.angle": 155,
      "progress.style": "steps",
      "mobile.headingSize": 31,
    },
  },
  celebration: {
    template: "event",
    palette: "rose",
    category: "Celebration",
    description:
      "Invitations, workshops and launches. Playful gradient, strong centered display, rounded filled controls and a full-width action.",
    changes: {
      "layout.mode": "centered",
      "layout.width": 800,
      "layout.radius": 28,
      "layout.shadow": "lifted",
      "layout.padding": 40,
      "typography.align": "center",
      "typography.headingSize": 62,
      "typography.weight": "700",
      "fields.style": "filled",
      "fields.radius": 16,
      "fields.height": 52,
      "buttons.align": "stretch",
      "buttons.radius": 28,
      "buttons.height": 52,
      "background.kind": "gradient",
      "background.angle": 135,
      "progress.position": "bottom",
      "mobile.headingSize": 38,
      "mobile.gap": 21,
    },
  },
} satisfies Record<
  string,
  {
    template: string;
    palette: Palette;
    category: string;
    description: string;
    changes: Record<string, DesignChange["value"]>;
  }
>;
const palettes: Record<
  Palette,
  { page: string; primary: string; selected: string; hover: string }
> = {
  "navy-teal": { page: "#eef4f6", primary: "#116b72", selected: "#e2f1f0", hover: "#0c5056" },
  violet: { page: "#f4f1fb", primary: "#693bb5", selected: "#efe7fb", hover: "#50288f" },
  forest: { page: "#eef5ef", primary: "#286448", selected: "#e1efe6", hover: "#1d4c35" },
  sand: { page: "#f5f0e8", primary: "#8b462f", selected: "#f7e8df", hover: "#6b3221" },
  midnight: { page: "#0c1626", primary: "#82cfc5", selected: "#203c48", hover: "#a3e0d8" },
  rose: { page: "#fff2f4", primary: "#9e3458", selected: "#fae2e9", hover: "#782440" },
  cobalt: { page: "#edf3ff", primary: "#244ac1", selected: "#e0e9ff", hover: "#193899" },
  charcoal: { page: "#181819", primary: "#f2be70", selected: "#4a3a2d", hover: "#ffcd84" },
};

export function paletteChanges(id: Palette): DesignChange[] {
  const palette = palettes[id];
  const dark = id === "midnight" || id === "charcoal";
  const warm = id === "charcoal";
  const colors = {
    page: palette.page,
    card: warm ? "#262322" : dark ? "#15243a" : "#ffffff",
    text: dark ? "#edf3fc" : "#17243b",
    muted: dark ? "#a9bbd1" : "#53657a",
    primary: palette.primary,
    buttonText: dark ? "#102c32" : "#ffffff",
    input: warm ? "#201d1c" : dark ? "#102036" : "#ffffff",
    inputText: dark ? "#edf3fc" : "#17243b",
    border: warm ? "#726255" : dark ? "#405570" : "#cdd7e2",
    label: dark ? "#d4e0ef" : "#283b54",
    error: dark ? "#ffb4bd" : "#b3293e",
    success: dark ? "#92d9b1" : "#246443",
    focus: palette.primary,
    selected: palette.selected,
  };
  return [
    ...Object.entries(colors).map(([key, value]) => ({ path: `colors.${key}`, value })),
    { path: "buttons.hover", value: palette.hover },
    {
      path: "background.gradientTo",
      value: blend(palette.page, palette.primary, dark ? 0.13 : 0.11),
    },
  ];
}

// The model chooses a coherent starting system instead of inventing every token.
export const AI_DESIGN_GUIDE = {
  recipes: [
    ...DESIGN_TEMPLATES.map(({ id, description, category }) => ({ id, description, category })),
    ...Object.entries(styledRecipes).map(([id, { description, category }]) => ({
      id,
      description,
      category,
    })),
  ],
  palettes: AI_DESIGN_PALETTES.map((id) => ({
    id,
    mood:
      id === "midnight"
        ? "Dark navy surfaces, light text and a teal accent"
        : id === "charcoal"
          ? "Warm charcoal surfaces, light text and an amber accent"
          : `${id} accent with coordinated light surfaces and readable text`,
  })),
  instructions: [
    "Choose designRecipe only for a new visual direction; use null to preserve a chosen template or refine the current design.",
    "The server applies the recipe's layout, spacing, typography and colours first. Supply only intentional designChanges on top.",
    "Choose designPalette for a coordinated colour system, especially midnight for dark forms or navy-teal for technology companies. Use null to keep the chosen template's palette. Palettes apply after recipes, before designChanges. For exact requested colours override the corresponding tokens afterwards.",
    "Tie the visual direction to the brief. For a redesign, make purposeful choices across layout, heading typography, spacing, and field or button treatment. A new accent alone is only appropriate when the user requests a color change.",
    "Use one primary accent, readable text, a quiet page, a distinct card and coordinated corners. Choose centered for a short focused form, split for a meaningful introduction, and wide for long prompts or broad content. Keep the mobile heading legible and controls easy to tap.",
    "When changing primary colour also consider buttonText, buttons.hover, focus and selected. Dark designs need light text and labels, dark inputs and a visible border.",
    "Keep existing branding locks and image assets. A recipe never replaces the company name, respondent-facing copy or uploaded images.",
  ],
};

export function recipeChanges(id: AiDesignRecipe): DesignChange[] {
  const style = Object.hasOwn(styledRecipes, id)
    ? styledRecipes[id as keyof typeof styledRecipes]
    : undefined;
  const design = designFromTemplate(style?.template ?? id);
  const defaults = (
    [
      "colors",
      "background",
      "typography",
      "layout",
      "fields",
      "buttons",
      "progress",
      "mobile",
    ] as const
  ).flatMap((section) =>
    Object.entries(design[section])
      .filter(([key]) => !["image", "overlay", "opacity"].includes(key))
      .map(([key, value]) => ({ path: `${section}.${key}`, value })),
  );
  defaults.push({
    path: "typography.headingFont",
    value: design.typography.headingFont ?? "inherit",
  });
  return style
    ? [
        ...defaults,
        ...paletteChanges(style.palette),
        ...Object.entries(style.changes).map(([path, value]) => ({ path, value })),
      ]
    : defaults;
}

export function colorContrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const rgb = [1, 3, 5].map((offset) => {
      const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
  };
  const l1 = luminance(a),
    l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function readableTextColor(color: string, surface: string) {
  return [color, "#17243b", "#f8fafc", "#000000", "#ffffff"].find(
    (candidate) => colorContrast(candidate, surface) >= 4.5,
  )!;
}

function blend(from: string, to: string, amount: number) {
  return `#${[1, 3, 5]
    .map((offset) => {
      const channel = (color: string) => Number.parseInt(color.slice(offset, offset + 2), 16);
      return Math.round(channel(from) * (1 - amount) + channel(to) * amount)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;
}

export function accentChanges(accent: string, design: FormDesign): DesignChange[] {
  const darkAccent = colorContrast("#ffffff", accent) >= 4.5;
  return [
    { path: "colors.primary", value: accent },
    { path: "colors.focus", value: accent },
    { path: "colors.selected", value: blend(design.colors.input, accent, 0.18) },
    { path: "colors.buttonText", value: darkAccent ? "#ffffff" : "#000000" },
    { path: "buttons.hover", value: blend(accent, darkAccent ? "#000000" : "#ffffff", 0.14) },
  ];
}

// Only correct pairs changed by AI. Manual designs and locked colours stay intact.
export function ensureReadableAiColors(
  design: FormDesign,
  changes: DesignChange[],
  locks: AiBrandLocks,
) {
  if (locks.colors) return design;
  const next = structuredClone(design);
  const paths = new Set(changes.map(({ path }) => path));
  const pairs = [
    ["text", "page"],
    ["muted", "page"],
    ["label", "card"],
    ["error", "card"],
    ["success", "card"],
    ["inputText", "input"],
    ["buttonText", "primary"],
  ] as const;
  for (const [foreground, background] of pairs) {
    if (!paths.has(`colors.${foreground}`) && !paths.has(`colors.${background}`)) continue;
    next.colors[foreground] = readableTextColor(next.colors[foreground], next.colors[background]);
  }
  if (["colors.inputText", "colors.input", "colors.selected"].some((path) => paths.has(path))) {
    for (let i = 0; i < 5 && colorContrast(next.colors.inputText, next.colors.selected) < 4.5; i++)
      next.colors.selected = blend(next.colors.selected, next.colors.input, 0.5);
    if (colorContrast(next.colors.inputText, next.colors.selected) < 4.5)
      next.colors.selected = next.colors.input;
  }
  if (
    ["colors.primary", "colors.buttonText", "buttons.hover"].some((path) => paths.has(path)) &&
    colorContrast(next.colors.buttonText, next.buttons.hover) < 4.5
  ) {
    // Match the normal button when the requested hover would hide its label.
    next.buttons.hover = next.colors.primary;
  }
  return next;
}
