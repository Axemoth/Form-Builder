import { z } from "zod";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour");
export const DEFAULT_FORM_COPY = {
  submit: "Submit response",
  next: "Next",
  back: "Back",
  response: "Your response",
  answerProgress: "Progress",
  requiredHint: "Required",
  previewHint: "Preview only",
  passwordLabel: "Password",
  passwordPlaceholder: "Enter password",
  passwordSubmit: "Open form",
  passwordError: "Incorrect password. Please try again.",
  closedCaption: "Form closed",
  successAction: "Continue",
  respondentEmail: "Email address",
  emailPlaceholder: "you@example.com",
  emailCopy: "Email me a copy of my response",
  submitError: "Unable to submit your response.",
  invalidFields: "Please check your answers.",
  invalidRequired: "This field is required.",
  invalidEmail: "Enter a valid email address.",
  invalidNumber: "Enter a valid number.",
  introRequired: "Fields marked * are required.",
  protectedCaption: "Protected form",
  checking: "Checking…",
  ratingHint: "Select a rating",
  ratingOutOf: "{value} out of {max}",
  confirm: "I confirm",
  yes: "Yes",
  submitting: "Submitting…",
  responseReceived: "Response received",
  reference: "Reference",
  emptyForm: "This form has no questions yet.",
} as const;
const copyField = (value: string) => z.string().min(1).max(250).default(value);
const copySchema = z
  .object({
    submit: copyField(DEFAULT_FORM_COPY.submit),
    next: copyField(DEFAULT_FORM_COPY.next),
    back: copyField(DEFAULT_FORM_COPY.back),
    response: copyField(DEFAULT_FORM_COPY.response),
    answerProgress: copyField(DEFAULT_FORM_COPY.answerProgress),
    requiredHint: copyField(DEFAULT_FORM_COPY.requiredHint),
    previewHint: copyField(DEFAULT_FORM_COPY.previewHint),
    passwordLabel: copyField(DEFAULT_FORM_COPY.passwordLabel),
    passwordPlaceholder: copyField(DEFAULT_FORM_COPY.passwordPlaceholder),
    passwordSubmit: copyField(DEFAULT_FORM_COPY.passwordSubmit),
    passwordError: copyField(DEFAULT_FORM_COPY.passwordError),
    closedCaption: copyField(DEFAULT_FORM_COPY.closedCaption),
    successAction: copyField(DEFAULT_FORM_COPY.successAction),
    respondentEmail: copyField(DEFAULT_FORM_COPY.respondentEmail),
    emailPlaceholder: copyField(DEFAULT_FORM_COPY.emailPlaceholder),
    emailCopy: copyField(DEFAULT_FORM_COPY.emailCopy),
    submitError: copyField(DEFAULT_FORM_COPY.submitError),
    invalidFields: copyField(DEFAULT_FORM_COPY.invalidFields),
    invalidRequired: copyField(DEFAULT_FORM_COPY.invalidRequired),
    invalidEmail: copyField(DEFAULT_FORM_COPY.invalidEmail),
    invalidNumber: copyField(DEFAULT_FORM_COPY.invalidNumber),
    introRequired: copyField(DEFAULT_FORM_COPY.introRequired),
    protectedCaption: copyField(DEFAULT_FORM_COPY.protectedCaption),
    checking: copyField(DEFAULT_FORM_COPY.checking),
    ratingHint: copyField(DEFAULT_FORM_COPY.ratingHint),
    ratingOutOf: copyField(DEFAULT_FORM_COPY.ratingOutOf).refine(
      (value) => value.includes("{value}") && value.includes("{max}"),
      "Include {value} and {max}",
    ),
    confirm: copyField(DEFAULT_FORM_COPY.confirm),
    yes: copyField(DEFAULT_FORM_COPY.yes),
    submitting: copyField(DEFAULT_FORM_COPY.submitting),
    responseReceived: copyField(DEFAULT_FORM_COPY.responseReceived),
    reference: copyField(DEFAULT_FORM_COPY.reference),
    emptyForm: copyField(DEFAULT_FORM_COPY.emptyForm),
  })
  .strict()
  .default(DEFAULT_FORM_COPY);
export const designAsset = z
  .string()
  .max(450_000)
  .refine((value) => {
    if (!value) return true;
    if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
    if (/^\/brand\/[a-zA-Z0-9._/-]+$/.test(value) && !value.includes("..")) return true;
    try {
      const url = new URL(value);
      return value.length <= 2048 && url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Use an HTTPS image URL or upload a PNG, JPEG, WebP, or GIF");

export const fieldDesignSchema = z
  .object({
    background: color.optional(),
    text: color.optional(),
    label: color.optional(),
    border: color.optional(),
    radius: z.number().int().min(0).max(32).optional(),
    height: z.number().int().min(36).max(80).optional(),
    labelSize: z.number().int().min(11).max(24).optional(),
  })
  .strict();

export const designSchema = z
  .object({
    version: z.literal(1),
    copy: copySchema,
    brand: z
      .object({
        name: z.string().max(80),
        eyebrow: z.string().max(100),
        logo: designAsset,
        cover: designAsset,
        motif: z.enum(["none", "orbit", "botanical", "wave", "grid", "arch"]).optional(),
        logoWidth: z.number().int().min(40).max(300),
        align: z.enum(["left", "center", "right"]),
        footer: z.string().max(250),
        poweredBy: z.boolean(),
      })
      .strict(),
    colors: z
      .object({
        page: color,
        card: color,
        text: color,
        muted: color,
        primary: color,
        buttonText: color,
        input: color,
        inputText: color,
        border: color,
        label: color,
        error: color,
        success: color,
        focus: color,
        selected: color,
      })
      .strict(),
    background: z
      .object({
        kind: z.enum(["solid", "gradient", "image"]),
        gradientTo: color,
        angle: z.number().int().min(0).max(360),
        image: designAsset,
        overlay: color,
        opacity: z.number().min(0).max(0.95),
      })
      .strict(),
    typography: z
      .object({
        font: z.enum(["inter", "serif", "mono", "system"]),
        headingFont: z.enum(["inherit", "inter", "serif", "mono", "system"]).optional(),
        headingSize: z.number().int().min(24).max(72),
        bodySize: z.number().int().min(12).max(22),
        labelSize: z.number().int().min(11).max(24),
        weight: z.enum(["400", "500", "600", "700"]),
        align: z.enum(["left", "center", "right"]),
      })
      .strict(),
    layout: z
      .object({
        mode: z.enum(["split", "centered", "wide"]),
        width: z.number().int().min(520).max(1400),
        padding: z.number().int().min(16).max(80),
        gap: z.number().int().min(12).max(56),
        radius: z.number().int().min(0).max(40),
        shadow: z.enum(["none", "soft", "lifted"]),
      })
      .strict(),
    fields: z
      .object({
        style: z.enum(["outline", "filled", "underline"]),
        height: z.number().int().min(36).max(80),
        radius: z.number().int().min(0).max(32),
        borderWidth: z.number().int().min(0).max(3),
        labelPosition: z.enum(["above", "left"]),
        optionColumns: z.enum(["1", "2"]),
        rating: z.enum(["stars", "numbers", "hearts"]),
      })
      .strict(),
    buttons: z
      .object({
        radius: z.number().int().min(0).max(40),
        height: z.number().int().min(36).max(72),
        fontSize: z.number().int().min(12).max(22),
        align: z.enum(["left", "right", "stretch"]),
        hover: color,
      })
      .strict(),
    progress: z
      .object({
        show: z.boolean(),
        position: z.enum(["top", "bottom"]),
        style: z.enum(["bar", "steps"]),
      })
      .strict(),
    states: z
      .object({
        successHeading: z.string().min(1).max(150),
        successMessage: z.string().max(500),
        passwordHeading: z.string().min(1).max(150),
        passwordMessage: z.string().max(500),
        closedHeading: z.string().min(1).max(150),
        closedMessage: z.string().max(500),
        successIcon: z.enum(["check", "sparkles", "heart"]),
      })
      .strict(),
    mobile: z
      .object({
        padding: z.number().int().min(12).max(40),
        headingSize: z.number().int().min(22).max(48),
        gap: z.number().int().min(12).max(40),
      })
      .strict(),
    fieldOverrides: z
      .record(z.string().uuid(), fieldDesignSchema)
      .refine(
        (value) => Object.keys(value).length <= 100,
        "A design supports up to 100 field overrides",
      ),
  })
  .strict();

export type FormDesign = z.infer<typeof designSchema>;
export type FieldDesign = z.infer<typeof fieldDesignSchema>;
export const DEFAULT_DESIGN: FormDesign = {
  version: 1,
  copy: { ...DEFAULT_FORM_COPY },
  brand: {
    name: "Your brand",
    eyebrow: "LET’S CONNECT",
    logo: "",
    cover: "",
    logoWidth: 170,
    align: "left",
    footer: "Thank you for taking the time to connect.",
    poweredBy: true,
  },
  colors: {
    page: "#f3f5f8",
    card: "#ffffff",
    text: "#17243b",
    muted: "#68788c",
    primary: "#264a7c",
    buttonText: "#ffffff",
    input: "#ffffff",
    inputText: "#17243b",
    border: "#dce2ea",
    label: "#283b54",
    error: "#b63b4b",
    success: "#28734c",
    focus: "#2859df",
    selected: "#edf2f8",
  },
  background: {
    kind: "solid",
    gradientTo: "#dfe9f7",
    angle: 135,
    image: "",
    overlay: "#17243b",
    opacity: 0.25,
  },
  typography: {
    font: "inter",
    headingSize: 44,
    bodySize: 14,
    labelSize: 13,
    weight: "500",
    align: "left",
  },
  layout: { mode: "split", width: 1100, padding: 36, gap: 28, radius: 14, shadow: "soft" },
  fields: {
    style: "outline",
    height: 46,
    radius: 7,
    borderWidth: 1,
    labelPosition: "above",
    optionColumns: "2",
    rating: "stars",
  },
  buttons: { radius: 7, height: 46, fontSize: 13, align: "right", hover: "#1a355e" },
  progress: { show: true, position: "top", style: "bar" },
  states: {
    successHeading: "Thank you for sharing.",
    successMessage: "",
    passwordHeading: "A little privacy.",
    passwordMessage: "Enter the password shared with you to open this form.",
    closedHeading: "This form has closed.",
    closedMessage:
      "This form is no longer accepting responses. Please contact the form owner if you need help.",
    successIcon: "check",
  },
  mobile: { padding: 22, headingSize: 32, gap: 22 },
  fieldOverrides: {},
};

export function parseDesign(value: unknown): FormDesign {
  const result = designSchema.safeParse(value);
  if (result.success) return result.data;
  const design = structuredClone(DEFAULT_DESIGN);
  if (!value || typeof value !== "object" || Array.isArray(value)) return design;
  const saved = value as Record<string, unknown>;
  if (saved.version !== undefined && saved.version !== design.version) return design;

  for (const section of Object.keys(designSchema.shape) as (keyof FormDesign)[]) {
    const schema = designSchema.shape[section];
    const values = saved[section];
    if (
      !(schema instanceof z.ZodObject) ||
      !values ||
      typeof values !== "object" ||
      Array.isArray(values)
    )
      continue;
    const target = design[section] as Record<string, unknown>;
    for (const [property, validator] of Object.entries(schema.shape)) {
      if (!Object.hasOwn(values, property)) continue;
      const parsed = (validator as z.ZodType).safeParse(
        (values as Record<string, unknown>)[property],
      );
      if (parsed.success) target[property] = parsed.data;
    }
  }
  if (saved.fieldOverrides && typeof saved.fieldOverrides === "object") {
    for (const [id, value] of Object.entries(saved.fieldOverrides)) {
      const parsed = fieldDesignSchema.safeParse(value);
      if (z.uuid().safeParse(id).success && parsed.success) design.fieldOverrides[id] = parsed.data;
      if (Object.keys(design.fieldOverrides).length === 100) break;
    }
  }
  return design;
}
export const DESIGN_TEMPLATES = [
  {
    id: "midnight-lime",
    name: "Midnight & Lime",
    category: "Dark & focused",
    description: "A split layout with a charcoal canvas, crisp controls, and lime highlights.",
    config: {
      ...DEFAULT_DESIGN,
      brand: { ...DEFAULT_DESIGN.brand, name: "", eyebrow: "", footer: "" },
      colors: {
        page: "#111513",
        card: "#171d19",
        text: "#f1f5eb",
        muted: "#a8b5a7",
        primary: "#cefa76",
        buttonText: "#202a14",
        input: "#1e2520",
        inputText: "#f1f5eb",
        border: "#526154",
        label: "#e0e9db",
        error: "#ffb5b6",
        success: "#c1efb4",
        focus: "#cefa76",
        selected: "#283624",
      },
      background: { ...DEFAULT_DESIGN.background, kind: "gradient", gradientTo: "#202d21" },
      typography: { ...DEFAULT_DESIGN.typography, headingSize: 58, weight: "700", bodySize: 15 },
      layout: { ...DEFAULT_DESIGN.layout, width: 1060, radius: 5, padding: 30, shadow: "none" },
      fields: { ...DEFAULT_DESIGN.fields, height: 46, radius: 3 },
      buttons: { ...DEFAULT_DESIGN.buttons, radius: 3, hover: "#ddff9c" },
      mobile: { ...DEFAULT_DESIGN.mobile, padding: 17, headingSize: 38 },
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    category: "Clean & simple",
    description: "An airy, distraction-free starting point.",
    config: {
      ...DEFAULT_DESIGN,
      brand: { ...DEFAULT_DESIGN.brand, name: "Simply", eyebrow: "A MOMENT FOR YOUR THOUGHTS" },
      layout: { ...DEFAULT_DESIGN.layout, mode: "centered", width: 760, radius: 8 },
      colors: { ...DEFAULT_DESIGN.colors, page: "#fafaf9", primary: "#292c31" },
    },
  },
  {
    id: "corporate",
    name: "Corporate",
    category: "Business",
    description: "A confident canvas for your company.",
    config: {
      ...DEFAULT_DESIGN,
      brand: {
        ...DEFAULT_DESIGN.brand,
        name: "Company & Co.",
        eyebrow: "GOOD BUSINESS STARTS WITH A CONVERSATION",
      },
    },
  },
  {
    id: "academic",
    name: "Academic",
    category: "Education",
    description: "Warm paper, scholarly type, and a considered finish.",
    config: {
      ...DEFAULT_DESIGN,
      brand: {
        ...DEFAULT_DESIGN.brand,
        name: "Campus collective",
        eyebrow: "LEARN. CONNECT. GROW.",
      },
      typography: { ...DEFAULT_DESIGN.typography, font: "serif" },
      colors: {
        ...DEFAULT_DESIGN.colors,
        page: "#f5f1e9",
        primary: "#315d52",
        selected: "#edf3ee",
      },
      layout: { ...DEFAULT_DESIGN.layout, radius: 4 },
    },
  },
  {
    id: "event",
    name: "Event",
    category: "Registrations",
    description: "A vibrant first impression for your next gathering.",
    config: {
      ...DEFAULT_DESIGN,
      brand: { ...DEFAULT_DESIGN.brand, name: "Gather", eyebrow: "SOMETHING GOOD IS COMING" },
      colors: {
        ...DEFAULT_DESIGN.colors,
        page: "#f5efff",
        primary: "#6d3cc4",
        selected: "#f3ecff",
      },
      background: { ...DEFAULT_DESIGN.background, kind: "gradient", gradientTo: "#fce8dc" },
      buttons: { ...DEFAULT_DESIGN.buttons, radius: 24, hover: "#542a9f" },
    },
  },
  {
    id: "creative",
    name: "Creative",
    category: "Expressive",
    description: "Bold personality, soft corners, and room for ideas.",
    config: {
      ...DEFAULT_DESIGN,
      brand: {
        ...DEFAULT_DESIGN.brand,
        name: "Hello, studio.",
        eyebrow: "LET’S MAKE SOMETHING DIFFERENT",
      },
      colors: {
        ...DEFAULT_DESIGN.colors,
        page: "#f7ede5",
        primary: "#a13d2b",
        selected: "#fff0e6",
      },
      typography: { ...DEFAULT_DESIGN.typography, headingSize: 56, font: "serif" },
      layout: { ...DEFAULT_DESIGN.layout, radius: 28 },
      fields: { ...DEFAULT_DESIGN.fields, style: "filled", radius: 13 },
      buttons: { ...DEFAULT_DESIGN.buttons, radius: 24, hover: "#7d2a1c" },
    },
  },
  {
    id: "feedback",
    name: "Feedback",
    category: "Listen & learn",
    description: "Friendly details that make it easy to share.",
    config: {
      ...DEFAULT_DESIGN,
      brand: { ...DEFAULT_DESIGN.brand, name: "Listening room", eyebrow: "WE’RE ALL EARS" },
      colors: {
        ...DEFAULT_DESIGN.colors,
        page: "#edf5ef",
        primary: "#347358",
        selected: "#eff8f0",
      },
      layout: { ...DEFAULT_DESIGN.layout, mode: "centered", width: 780, radius: 20 },
      fields: { ...DEFAULT_DESIGN.fields, rating: "hearts" },
      buttons: { ...DEFAULT_DESIGN.buttons, hover: "#23513d", align: "stretch" },
    },
  },
] as const;
export function designFromTemplate(id: string): FormDesign {
  return parseDesign(
    DESIGN_TEMPLATES.find((template) => template.id === id)?.config ?? DEFAULT_DESIGN,
  );
}

type StarterField = {
  type: "short_text" | "long_text" | "email" | "single_select" | "rating" | "date";
  label: string;
  required?: boolean;
  choices?: string[];
};
export const STARTER_FORMS: {
  id: string;
  name: string;
  description: string;
  fields: StarterField[];
}[] = [
  { id: "blank", name: "Blank form", description: "Your questions, from scratch", fields: [] },
  {
    id: "contact",
    name: "Contact & enquiry",
    description: "Start a conversation",
    fields: [
      { type: "short_text", label: "Your name", required: true },
      { type: "email", label: "Email address", required: true },
      { type: "long_text", label: "How can we help?", required: true },
    ],
  },
  {
    id: "event",
    name: "Event registration",
    description: "Bring people together",
    fields: [
      { type: "short_text", label: "Full name", required: true },
      { type: "email", label: "Email address", required: true },
      {
        type: "single_select",
        label: "Attendance",
        required: true,
        choices: ["In person", "Online"],
      },
      { type: "long_text", label: "Anything we should know?" },
    ],
  },
  {
    id: "feedback",
    name: "Customer feedback",
    description: "Learn what matters",
    fields: [
      { type: "rating", label: "How was your experience?", required: true },
      { type: "long_text", label: "What worked well?" },
      { type: "long_text", label: "What could we improve?", required: true },
    ],
  },
  {
    id: "survey",
    name: "Team survey",
    description: "Listen to your team",
    fields: [
      { type: "short_text", label: "Team or department" },
      { type: "rating", label: "How supported do you feel?", required: true },
      { type: "long_text", label: "What would make your work better?", required: true },
    ],
  },
  {
    id: "application",
    name: "Application",
    description: "Meet your next great teammate",
    fields: [
      { type: "short_text", label: "Full name", required: true },
      { type: "email", label: "Email address", required: true },
      { type: "short_text", label: "Position of interest", required: true },
      { type: "long_text", label: "Tell us about yourself", required: true },
    ],
  },
];
