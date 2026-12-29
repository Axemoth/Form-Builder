import * as z from "zod";

export interface FormField {
  id: string;
  type: string;
  required: boolean;
  validations?: any;
}

interface VisibilityField {
  id: string;
  validations?: unknown;
}

export function getVisibleFields<T extends VisibilityField>(
  fields: T[],
  values: Record<string, unknown>,
): T[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const memo = new Map<string, boolean>();
  const visible = (field: T, visiting: Set<string>): boolean => {
    const known = memo.get(field.id);
    if (known !== undefined) return known;
    if (visiting.has(field.id)) return false;
    const logic = (field.validations as { logic?: { fieldId: string; value: unknown } } | null)
      ?.logic;
    if (!logic || typeof logic !== "object") return true;
    const parent = byId.get(logic.fieldId);
    const next = new Set(visiting).add(field.id);
    const actual = values[logic.fieldId];
    const result =
      !!parent &&
      visible(parent, next) &&
      actual !== undefined &&
      (Array.isArray(actual)
        ? actual.includes(logic.value)
        : String(actual) === String(logic.value));
    memo.set(field.id, result);
    return result;
  };
  return fields.filter((field) => visible(field, new Set()));
}

/** Keep the active question selected when earlier conditional questions appear or disappear. */
export function resolveVisibleStep(
  previous: string[],
  current: string[],
  previousStep: number,
): number {
  const active = previous[previousStep];
  const nextIndex = active === undefined ? -1 : current.indexOf(active);
  return nextIndex >= 0 ? nextIndex : Math.min(previousStep, Math.max(0, current.length - 1));
}

/** Return the first visible invalid question, or the email step when it is required. */
export function getFirstInvalidStep(
  fieldIds: string[],
  errors: Record<string, unknown>,
  requireEmail: boolean,
): number | undefined {
  if (requireEmail && errors.respondentEmail) return 0;
  const index = fieldIds.findIndex((id) => !!errors[id]);
  return index < 0 ? undefined : index + (requireEmail ? 1 : 0);
}

export function buildFormSchema(
  form: { requireEmail: boolean; fields: FormField[] },
  values: Record<string, unknown>,
  copy?: {
    invalidRequired?: string;
    invalidEmail?: string;
    invalidNumber?: string;
    invalidFields?: string;
  },
) {
  // Compile validators for the fields visible for these answers.
  const visibleIds = new Set(getVisibleFields(form.fields, values).map((field) => field.id));
  // We formulate a dynamic Zod validator for our form answers
  const formSchemaShape: Record<string, z.ZodTypeAny> = {};

  // Email collector field (if required by Captain's ship log)
  if (form.requireEmail) {
    formSchemaShape["respondentEmail"] = z
      .string()
      .email(copy?.invalidEmail || "Please declare a valid email address.");
  } else {
    formSchemaShape["respondentEmail"] = z
      .string()
      .email(copy?.invalidEmail || "Invalid email address.")
      .optional()
      .or(z.literal(""));
  }

  // Register email copy checkbox choice
  formSchemaShape["emailMeCopy"] = z.boolean().default(false);

  // Map each individual question field
  form.fields.forEach((field) => {
    let schema: z.ZodTypeAny = z.any();

    switch (field.type) {
      case "short_text":
      case "long_text": {
        let txtSchema: z.ZodTypeAny = z.string();

        // Add dynamic bounds constraints
        const bounds = field.validations;
        if (bounds) {
          if (typeof bounds.minLength === "number") {
            txtSchema = (txtSchema as z.ZodString).min(
              bounds.minLength,
              copy?.invalidFields || `Answer must be at least ${bounds.minLength} characters.`,
            );
          }
          if (typeof bounds.maxLength === "number") {
            txtSchema = (txtSchema as z.ZodString).max(
              bounds.maxLength,
              copy?.invalidFields || `Answer cannot exceed ${bounds.maxLength} characters.`,
            );
          }
          if (typeof bounds.pattern === "string" && bounds.pattern.trim() !== "") {
            try {
              const regex = new RegExp(bounds.pattern);
              txtSchema = (txtSchema as z.ZodString).regex(
                regex,
                copy?.invalidFields || "Input does not match expected format pattern.",
              );
            } catch (e) {
              console.warn("Invalid regex pattern in validations: ", bounds.pattern);
            }
          }
        }

        if (field.required) {
          txtSchema = (txtSchema as z.ZodString).min(
            1,
            copy?.invalidRequired || "This question requires an answer.",
          );
        } else {
          txtSchema = txtSchema.optional().or(z.literal(""));
        }
        schema = txtSchema;
        break;
      }

      case "email": {
        const bounds = field.validations;
        let emailSchema = z
          .string()
          .trim()
          .toLowerCase()
          .email(copy?.invalidEmail || "Please enter a valid email address.");
        if (typeof bounds?.minLength === "number")
          emailSchema = emailSchema.min(
            bounds.minLength,
            copy?.invalidFields || `Answer must be at least ${bounds.minLength} characters.`,
          );
        if (typeof bounds?.maxLength === "number")
          emailSchema = emailSchema.max(
            bounds.maxLength,
            copy?.invalidFields || `Answer cannot exceed ${bounds.maxLength} characters.`,
          );
        schema = field.required ? emailSchema : emailSchema.optional().or(z.literal(""));
        break;
      }

      case "number": {
        const bounds = field.validations;

        const numSchema = z
          .number(copy?.invalidNumber ? { error: copy.invalidNumber } : undefined)
          .refine((val) => !isNaN(val), { message: copy?.invalidNumber || "Must be a number." })
          .refine(
            (val) => {
              if (bounds && typeof bounds.min === "number") {
                return val >= bounds.min;
              }
              return true;
            },
            { message: copy?.invalidNumber || `Value must be at least ${bounds?.min}.` },
          )
          .refine(
            (val) => {
              if (bounds && typeof bounds.max === "number") {
                return val <= bounds.max;
              }
              return true;
            },
            { message: copy?.invalidNumber || `Value cannot exceed ${bounds?.max}.` },
          );

        schema = z.preprocess(
          (val) => {
            if (val === "" || val === undefined || val === null) {
              return undefined;
            }
            return Number(val);
          },
          field.required ? numSchema : numSchema.optional().nullable(),
        );
        break;
      }

      case "single_select": {
        let selSchema: z.ZodTypeAny = z.string();
        if (field.required) {
          selSchema = (selSchema as z.ZodString).min(
            1,
            copy?.invalidRequired || "Please select one choice.",
          );
        } else {
          selSchema = selSchema.optional().or(z.literal(""));
        }
        schema = selSchema;
        break;
      }

      case "multi_select": {
        let multiSchema: z.ZodTypeAny = z.array(z.string());
        if (field.required) {
          multiSchema = (multiSchema as z.ZodArray<z.ZodString>).min(
            1,
            copy?.invalidRequired || "Please pick at least one option.",
          );
        } else {
          multiSchema = multiSchema.optional();
        }
        schema = multiSchema;
        break;
      }

      case "checkbox": {
        let chkSchema: z.ZodTypeAny = z.boolean();
        if (field.required) {
          chkSchema = chkSchema.refine(
            (val) => val === true,
            copy?.invalidRequired || "You must check this box to proceed.",
          );
        } else {
          chkSchema = chkSchema.optional();
        }
        schema = chkSchema;
        break;
      }

      case "rating": {
        const min = Math.max(1, field.validations?.min ?? 1);
        const max = Math.min(5, field.validations?.max ?? 5);
        const ratingSchema = z
          .number()
          .int()
          .min(min, copy?.invalidRequired || `Please specify a rating between ${min} and ${max}.`)
          .max(max, copy?.invalidFields || `Please specify a rating between ${min} and ${max}.`);
        schema = z.preprocess(
          (val) =>
            val === "" || val === undefined || val === null || (!field.required && val === 0)
              ? undefined
              : Number(val),
          field.required ? ratingSchema : ratingSchema.optional(),
        );
        break;
      }

      case "date": {
        const dateSchema = z.iso.date(copy?.invalidFields || "Please enter a valid date.");
        schema = field.required ? dateSchema : dateSchema.optional().or(z.literal(""));
        break;
      }

      default:
        schema = z.any();
    }

    formSchemaShape[field.id] = visibleIds.has(field.id) ? schema : z.any().optional();
  });

  let mainSchema = z.object(formSchemaShape);

  // If email is not mandatory, validate that it is entered if user opts in for copy
  if (!form.requireEmail) {
    mainSchema = mainSchema.refine(
      (data: any) => {
        if (data.emailMeCopy && !data.respondentEmail) {
          return false;
        }
        return true;
      },
      {
        message:
          copy?.invalidRequired || "Please enter your email to receive a copy of your responses.",
        path: ["respondentEmail"],
      },
    ) as any;
  }

  return mainSchema;
}
