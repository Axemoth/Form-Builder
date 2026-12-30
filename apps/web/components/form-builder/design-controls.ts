export type DesignControl = {
  label: string;
  path: string;
  kind: "text" | "color" | "range" | "select" | "toggle" | "image";
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  options?: [string, string][];
};
const text = (label: string, path: string, max = 250): DesignControl => ({
  label,
  path,
  kind: "text",
  max,
});
const color = (label: string, path: string): DesignControl => ({ label, path, kind: "color" });
const range = (
  label: string,
  path: string,
  min: number,
  max: number,
  suffix = "px",
  step = 1,
): DesignControl => ({ label, path, kind: "range", min, max, suffix, step });
const select = (label: string, path: string, options: [string, string][]): DesignControl => ({
  label,
  path,
  kind: "select",
  options,
});
const toggle = (label: string, path: string): DesignControl => ({ label, path, kind: "toggle" });
const image = (label: string, path: string): DesignControl => ({ label, path, kind: "image" });
const alignment: [string, string][] = [
  ["left", "Left"],
  ["center", "Centre"],
  ["right", "Right"],
];
const fonts: [string, string][] = [
  ["inter", "Inter · modern"],
  ["serif", "Georgia · editorial"],
  ["mono", "Monospace · technical"],
  ["system", "System · native"],
];
export const DESIGN_CONTROLS = [
  {
    title: "Brand & imagery",
    controls: [
      text("Brand name", "brand.name", 80),
      text("Header caption", "brand.eyebrow", 100),
      image("Logo", "brand.logo"),
      range("Logo width", "brand.logoWidth", 40, 300),
      select("Logo alignment", "brand.align", alignment),
      image("Cover image", "brand.cover"),
      select("Title illustration", "brand.motif", [
        ["none", "None"],
        ["botanical", "Botanical sprig"],
        ["arch", "Sunlit arch"],
        ["orbit", "Orbital paths"],
        ["wave", "Contour waves"],
        ["grid", "Print geometry"],
      ]),
      text("Footer text", "brand.footer"),
      toggle("Show AxeForm credit", "brand.poweredBy"),
    ],
  },
  {
    title: "Colours",
    controls: Object.entries({
      page: "Page background",
      card: "Form card",
      primary: "Accent & buttons",
      buttonText: "Button text",
      text: "Headings",
      muted: "Descriptions",
      input: "Input background",
      inputText: "Input text",
      label: "Question labels",
      border: "Borders",
      selected: "Selected options",
      focus: "Focus ring",
      error: "Errors",
      success: "Success icon",
    }).map(([key, label]) => color(label, `colors.${key}`)),
  },
  {
    title: "Page background",
    controls: [
      select("Background style", "background.kind", [
        ["solid", "Solid colour"],
        ["gradient", "Gradient"],
        ["image", "Image"],
      ]),
      color("Second gradient colour", "background.gradientTo"),
      range("Gradient angle", "background.angle", 0, 360, "°"),
      image("Background image", "background.image"),
      color("Image overlay", "background.overlay"),
      range("Overlay opacity", "background.opacity", 0, 0.95, "", 0.05),
    ],
  },
  {
    title: "Typography",
    controls: [
      select("Font family", "typography.font", fonts),
      select("Heading font", "typography.headingFont", [["inherit", "Use form font"], ...fonts]),
      range("Heading size", "typography.headingSize", 24, 72),
      range("Body size", "typography.bodySize", 12, 22),
      range("Label size", "typography.labelSize", 11, 24),
      select("Font weight", "typography.weight", [
        ["400", "Regular"],
        ["500", "Medium"],
        ["600", "Semibold"],
        ["700", "Bold"],
      ]),
      select("Heading alignment", "typography.align", alignment),
    ],
  },
  {
    title: "Layout & card",
    controls: [
      select("Layout", "layout.mode", [
        ["split", "Split introduction & form"],
        ["centered", "Centred column"],
        ["wide", "Wide column"],
      ]),
      range("Form width", "layout.width", 520, 1400, "px", 20),
      range("Card padding", "layout.padding", 16, 80),
      range("Question spacing", "layout.gap", 12, 56),
      range("Card corners", "layout.radius", 0, 40),
      select("Card shadow", "layout.shadow", [
        ["none", "None"],
        ["soft", "Subtle"],
        ["lifted", "Elevated"],
      ]),
    ],
  },
  {
    title: "Inputs & options",
    controls: [
      select("Input style", "fields.style", [
        ["outline", "Outlined"],
        ["filled", "Filled"],
        ["underline", "Underlined"],
      ]),
      range("Input height", "fields.height", 36, 80),
      range("Input corners", "fields.radius", 0, 32),
      range("Border width", "fields.borderWidth", 0, 3),
      select("Text labels", "fields.labelPosition", [
        ["above", "Above input"],
        ["left", "Beside text inputs"],
      ]),
      select("Option columns", "fields.optionColumns", [
        ["1", "One column"],
        ["2", "Two columns"],
      ]),
      select("Rating appearance", "fields.rating", [
        ["stars", "Stars"],
        ["numbers", "Numbers"],
        ["hearts", "Hearts"],
      ]),
    ],
  },
  {
    title: "Buttons",
    controls: [
      range("Button corners", "buttons.radius", 0, 40),
      range("Button height", "buttons.height", 36, 72),
      range("Button text size", "buttons.fontSize", 12, 22),
      select("Button alignment", "buttons.align", [
        ["left", "Left"],
        ["right", "Right"],
        ["stretch", "Full width"],
      ]),
      color("Hover colour", "buttons.hover"),
    ],
  },
  {
    title: "Progress indicator",
    controls: [
      toggle("Show completion progress", "progress.show"),
      select("Position", "progress.position", [
        ["top", "Above questions"],
        ["bottom", "Before actions"],
      ]),
      select("Appearance", "progress.style", [
        ["bar", "Progress bar"],
        ["steps", "Segments"],
      ]),
    ],
  },
  {
    title: "Success, password & closed states",
    controls: [
      text("Success heading", "states.successHeading", 150),
      text("Success message override", "states.successMessage", 500),
      select("Success icon", "states.successIcon", [
        ["check", "Checkmark"],
        ["sparkles", "Sparkles"],
        ["heart", "Heart"],
      ]),
      text("Password heading", "states.passwordHeading", 150),
      text("Password description", "states.passwordMessage", 500),
      text("Closed heading", "states.closedHeading", 150),
      text("Closed description", "states.closedMessage", 500),
    ],
  },
  {
    title: "Respondent language",
    controls: Object.entries({
      submit: "Submit button",
      next: "Next button",
      back: "Back button",
      response: "Response heading",
      answerProgress: "Progress label",
      requiredHint: "Required label",
      previewHint: "Preview label",
      passwordLabel: "Password label",
      passwordPlaceholder: "Password placeholder",
      passwordSubmit: "Password button",
      passwordError: "Password error",
      closedCaption: "Closed caption",
      successAction: "Success action",
      respondentEmail: "Email label",
      emailPlaceholder: "Email placeholder",
      emailCopy: "Email copy label",
      submitError: "Submission error",
      invalidFields: "Invalid answers notice",
      invalidRequired: "Required error",
      invalidEmail: "Email error",
      invalidNumber: "Number error",
      introRequired: "Required fields note",
      protectedCaption: "Protected form caption",
      checking: "Checking password",
      ratingHint: "Rating prompt",
      ratingOutOf: "Rating accessibility label ({value}, {max})",
      confirm: "Confirmation label",
      yes: "Yes label",
      submitting: "Submitting label",
      responseReceived: "Response received label",
      reference: "Reference label",
      emptyForm: "Empty form message",
    }).map(([key, label]) => text(label, `copy.${key}`)),
  },
  {
    title: "Mobile layout",
    controls: [
      range("Mobile card padding", "mobile.padding", 12, 40),
      range("Mobile heading size", "mobile.headingSize", 22, 48),
      range("Mobile question spacing", "mobile.gap", 12, 40),
    ],
  },
];
export const QUESTION_DESIGN_CONTROLS = [
  color("Input background", "background"),
  color("Input text", "text"),
  color("Label colour", "label"),
  color("Border colour", "border"),
  range("Corners", "radius", 0, 32),
  range("Height", "height", 36, 80),
  range("Label size", "labelSize", 11, 24),
];
