"use client";

import Link from "next/link";
import { ArrowLeft, Layers2 } from "lucide-react";
import { designFromTemplate } from "@repo/trpc/shared/design";
import { ProfessionalFormFrame } from "~/components/form-renderer/professional-theme";
import { FormRenderer } from "~/components/form-renderer/form-renderer";

const design = designFromTemplate("midnight-lime");
design.brand.name = "Northstar Studio";
design.states.successHeading = "You’re on the list.";
design.states.successMessage =
  "Thanks for trying the example. Your answers stayed in this preview.";
const form = {
  id: "example-workshop",
  title: "Design Workshop",
  description: "Reserve a seat for our hands-on printmaking session.",
  submitButtonText: null,
  successMessage: null,
  redirectUrl: null,
  themeName: "custom",
  themeConfig: design,
  requireEmail: false,
  isMultiPage: true,
  fields: [
    {
      id: "name",
      type: "short_text",
      label: "Full name",
      placeholder: "Your name",
      required: true,
      order: 0,
    },
    {
      id: "email",
      type: "email",
      label: "Email address",
      placeholder: "name@example.com",
      required: true,
      order: 1,
    },
    {
      id: "session",
      type: "single_select",
      label: "Preferred session",
      required: true,
      order: 2,
      options: [
        { label: "Saturday, 10:00 AM", value: "morning" },
        { label: "Saturday, 2:00 PM", value: "afternoon" },
      ],
    },
  ],
};

export default function DemoPage() {
  return (
    <div className="console-demo">
      <nav className="console-demo-nav" aria-label="Example form navigation">
        <Link href="/" className="console-brand">
          <span className="workspace-logo">
            <Layers2 size={19} aria-hidden="true" />
          </span>
          AxeForm
        </Link>
        <span>Example form</span>
        <Link href="/" className="console-button">
          <ArrowLeft size={15} /> Back to home
        </Link>
      </nav>
      <ProfessionalFormFrame
        title={form.title}
        description={form.description}
        themeName="custom"
        themeConfig={design}
      >
        <FormRenderer form={form} demo />
      </ProfessionalFormFrame>
    </div>
  );
}
