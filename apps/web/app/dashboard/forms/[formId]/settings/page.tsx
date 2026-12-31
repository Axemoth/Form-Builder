"use client";

import { LoadingState } from "~/components/layout/loading-state";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { trpc } from "~/trpc/client";
import { FormWorkspaceHeader } from "~/components/layout/form-workspace-header";
import {
  Compass,
  ExternalLink,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Shield,
  Clock,
  QrCode,
  Save,
  Globe,
  Settings2,
  Bell,
  Eye,
  CheckCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Switch } from "~/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import Image from "next/image";
import { cn } from "~/lib/utils";

export default function FormSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const formId = params.formId as string;

  // States for general settings
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [status, setStatus] = useState("draft");
  const [visibility, setVisibility] = useState("public");
  const [submitButtonText, setSubmitButtonText] = useState("Submit");
  const [successMessage, setSuccessMessage] = useState("");
  const [redirectUrl, setRedirectUrl] = useState("");
  const [themeName, setThemeName] = useState("wano");
  const [isMultiPage, setIsMultiPage] = useState(false);
  const [interviewEnabled, setInterviewEnabled] = useState(false);

  // States for Access controls (Haki security)
  const [requireEmail, setRequireEmail] = useState(false);
  const [allowMultiple, setAllowMultiple] = useState(true);
  const [password, setPassword] = useState("");
  const [isPasswordEnabled, setIsPasswordEnabled] = useState(false);

  // States for Expiry/Limits
  const [responseLimit, setResponseLimit] = useState<number | "">("");
  const [isResponseLimitEnabled, setIsResponseLimitEnabled] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [isExpiryEnabled, setIsExpiryEnabled] = useState(false);

  // States for Notifications (Email Notifications)
  const [notifyCreator, setNotifyCreator] = useState(false);
  const [notifyRespondent, setNotifyRespondent] = useState(false);

  // Load form details via tRPC
  const {
    data: form,
    isLoading,
    error,
    refetch,
  } = trpc.form.getFormById.useQuery({ id: formId }, { refetchOnWindowFocus: false });

  // Load QR code details
  const { data: qrCode } = trpc.form.getFormQrCode.useQuery(
    { slug: form?.slug || "" },
    { enabled: !!form?.slug },
  );

  // Load Notification Settings
  const { data: notificationSettings, refetch: refetchNotifs } =
    trpc.form.getEmailNotificationSettings.useQuery({ formId }, { refetchOnWindowFocus: false });

  // Initialize states
  useEffect(() => {
    if (form) {
      setTitle(form.title);
      setDescription(form.description || "");
      setSlug(form.slug);
      setStatus(form.status);
      setVisibility(form.visibility);
      setSubmitButtonText(form.submitButtonText || "Submit");
      setSuccessMessage(form.successMessage || "");
      setRedirectUrl(form.redirectUrl || "");
      setThemeName(form.themeName || "wano");
      setIsMultiPage(form.isMultiPage);
      setInterviewEnabled(Boolean(form.interviewEnabled));

      setRequireEmail(form.requireEmail);
      setAllowMultiple(form.allowMultipleResponses);
      setIsPasswordEnabled(form.hasPassword);
      setPassword("");

      // Expiry fields
      if (form.expiresAt) {
        setExpiresAt(new Date(form.expiresAt).toISOString().split("T")[0]!);
        setIsExpiryEnabled(true);
      } else {
        setExpiresAt("");
        setIsExpiryEnabled(false);
      }

      // Response Limits
      if (form.responseLimit) {
        setResponseLimit(form.responseLimit);
        setIsResponseLimitEnabled(true);
      } else {
        setResponseLimit("");
        setIsResponseLimitEnabled(false);
      }
    }
  }, [form]);

  // Sync notification settings
  useEffect(() => {
    if (notificationSettings) {
      setNotifyCreator(notificationSettings.notifyCreator);
      setNotifyRespondent(notificationSettings.notifyRespondent);
    }
  }, [notificationSettings]);

  // Mutations
  const updateFormMutation = trpc.form.updateForm.useMutation();
  const saveNotifSettingsMutation = trpc.form.saveEmailNotificationSettings.useMutation();
  const updateInterviewModeMutation = trpc.ai.updateInterviewMode.useMutation();

  const handleToggleInterviewMode = async (enabled: boolean) => {
    setInterviewEnabled(enabled);
    try {
      const updated = await updateInterviewModeMutation.mutateAsync({ formId, enabled });
      setInterviewEnabled(updated.interviewEnabled);
      toast.success(
        updated.interviewEnabled
          ? "AI interview enabled."
          : "AI interview turned off.",
      );
      refetch();
    } catch (err: any) {
      setInterviewEnabled(!enabled);
      toast.error(err.message || "Unable to update AI interview.");
    }
  };

  const handleSaveSettings = async () => {
    if (!title.trim()) {
      toast.error("Enter a form title.");
      return;
    }
    if (isPasswordEnabled && !form?.hasPassword && !password) {
      toast.error("Enter a password to enable form protection.");
      return;
    }
    if (
      isResponseLimitEnabled &&
      (!responseLimit || responseLimit < 1 || !Number.isInteger(Number(responseLimit)))
    ) {
      toast.error("Enter a whole response limit greater than zero.");
      return;
    }
    if (isExpiryEnabled && !expiresAt) {
      toast.error("Choose an expiry date.");
      return;
    }
    try {
      // 1. Save general and access settings
      await updateFormMutation.mutateAsync({
        id: formId,
        title,
        description,
        slug,
        status: status as any,
        visibility: visibility as any,
        submitButtonText,
        successMessage,
        redirectUrl,
        requireEmail,
        themeName,
        allowMultipleResponses: allowMultiple,
        isMultiPage,
        password: isPasswordEnabled && password ? password : isPasswordEnabled ? undefined : "", // clear password if disabled
        responseLimit:
          isResponseLimitEnabled && responseLimit ? Number(responseLimit) : (null as any),
        expiresAt: isExpiryEnabled && expiresAt ? new Date(expiresAt).toISOString() : (null as any),
      });

      // 2. Save notification settings
      await saveNotifSettingsMutation.mutateAsync({
        formId,
        notifyCreator,
        notifyRespondent,
      });

      toast.success("Your settings have been saved.");
      refetch();
      refetchNotifs();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Unable to save settings.");
    }
  };

  const handleCopyLink = () => {
    const publicUrl = `${window.location.origin}/f/${slug}`;
    navigator.clipboard.writeText(publicUrl);
    toast.success("Form link copied to clipboard.");
  };

  if (isLoading) {
    return <LoadingState label="Loading settings…" />;
  }

  if (error || !form) {
    return (
      <div className="flex flex-col items-center justify-center py-32 bg-white/20 rounded-2xl border-2 border-dashed border-blue-600/30 max-w-xl mx-auto p-8 text-center">
        <div className="w-16 h-16 rounded-full bg-blue-600/10 border border-blue-600/30 flex items-center justify-center text-blue-600 mb-6">
          <Compass className="w-7 h-7" />
        </div>
        <h3 className="font-sans text-lg font-bold text-slate-800 mb-2">Form unavailable</h3>
        <p className="text-xs text-slate-800/50 mb-6">
          {error?.message || "We could not load the settings for this form."}
        </p>
        <Button onClick={() => router.push("/dashboard")} className="workspace-primary">
          Back to forms
        </Button>
      </div>
    );
  }

  const isSaving = updateFormMutation.isPending || saveNotifSettingsMutation.isPending;

  return (
    <div className="space-y-6">
      {/* Shared Header Navigation */}
      <FormWorkspaceHeader
        formId={formId}
        title={title}
        status={status}
        slug={slug}
        activeTab="settings"
      />

      <div className="max-w-4xl mx-auto">
        <Tabs defaultValue="general" className="w-full flex flex-col md:flex-row gap-8">
          {/* Side Tabs List */}
          <TabsList className="flex flex-row md:flex-col bg-white/40 border border-slate-200/30 p-1.5 rounded-2xl md:w-64 shrink-0 justify-start overflow-x-auto md:overflow-x-visible h-auto space-x-1 md:space-x-0 md:space-y-1 axe-scrollbar">
            <TabsTrigger
              value="general"
              className="flex items-center gap-2.5 px-4 py-3 justify-start rounded-xl text-xs font-semibold font-sans text-slate-800/60 hover:text-slate-800 hover:bg-slate-200/30 data-[state=active]:bg-blue-600/15 data-[state=active]:text-blue-600 dark:text-slate-800/60 dark:hover:text-slate-800 dark:data-[state=active]:text-blue-600 w-full text-left transition-all duration-200"
            >
              <Settings2 className="w-4 h-4 shrink-0" />
              General Settings
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="flex items-center gap-2.5 px-4 py-3 justify-start rounded-xl text-xs font-semibold font-sans text-slate-800/60 hover:text-slate-800 hover:bg-slate-200/30 data-[state=active]:bg-blue-600/15 data-[state=active]:text-blue-600 dark:text-slate-800/60 dark:hover:text-slate-800 dark:data-[state=active]:text-blue-600 w-full text-left transition-all duration-200"
            >
              <Shield className="w-4 h-4 shrink-0" />
              Security & Access
            </TabsTrigger>
            <TabsTrigger
              value="limits"
              className="flex items-center gap-2.5 px-4 py-3 justify-start rounded-xl text-xs font-semibold font-sans text-slate-800/60 hover:text-slate-800 hover:bg-slate-200/30 data-[state=active]:bg-blue-600/15 data-[state=active]:text-blue-600 dark:text-slate-800/60 dark:hover:text-slate-800 dark:data-[state=active]:text-blue-600 w-full text-left transition-all duration-200"
            >
              <Clock className="w-4 h-4 shrink-0" />
              Limits & Expiry
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="flex items-center gap-2.5 px-4 py-3 justify-start rounded-xl text-xs font-semibold font-sans text-slate-800/60 hover:text-slate-800 hover:bg-slate-200/30 data-[state=active]:bg-blue-600/15 data-[state=active]:text-blue-600 dark:text-slate-800/60 dark:hover:text-slate-800 dark:data-[state=active]:text-blue-600 w-full text-left transition-all duration-200"
            >
              <Bell className="w-4 h-4 shrink-0" />
              Notifications
            </TabsTrigger>
            <TabsTrigger
              value="sharing"
              className="flex items-center gap-2.5 px-4 py-3 justify-start rounded-xl text-xs font-semibold font-sans text-slate-800/60 hover:text-slate-800 hover:bg-slate-200/30 data-[state=active]:bg-blue-600/15 data-[state=active]:text-blue-600 dark:text-slate-800/60 dark:hover:text-slate-800 dark:data-[state=active]:text-blue-600 w-full text-left transition-all duration-200"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              Share & Embed
            </TabsTrigger>
          </TabsList>

          {/* TAB PANELS CONTENT */}
          <div className="flex-1 bg-white/20 border border-slate-200/20 p-6 md:p-8 rounded-2xl shadow-md min-h-[400px] relative overflow-hidden">
            {/* Swirl pulse backdrop detail */}
            <div className="absolute -bottom-16 -right-16 w-48 h-48 fruit-swirl-subtle rounded-full opacity-5 blur-2xl pointer-events-none" />

            {/* 1. GENERAL TAB */}
            <TabsContent value="general" className="space-y-5 mt-0 outline-none">
              <div className="border-b border-slate-200/20 pb-3 mb-2">
                <h3 className="font-sans text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-blue-600" />
                  General Settings
                </h3>
                <p className="text-[11px] text-slate-800/45">
                  Manage form details, appearance, and submission settings.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5 col-span-2">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Title <span className="text-blue-600">*</span>
                  </Label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="bg-slate-50/60 border-slate-200 focus:border-blue-600/40 focus:ring-0 rounded-xl text-xs"
                  />
                </div>

                <div className="space-y-1.5 col-span-2">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Description
                  </Label>
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="bg-slate-50/60 border-slate-200 focus:border-blue-600/40 focus:ring-0 rounded-xl resize-none text-xs h-20"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Form link ending <span className="text-blue-600">*</span>
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-800/30 font-mono">
                      /f/
                    </span>
                    <Input
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="bg-slate-50/60 border-slate-200 focus:border-blue-600/40 focus:ring-0 rounded-xl text-xs pl-8 text-blue-600 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Form Status
                  </Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="bg-slate-50/60 border-slate-200 text-slate-800 rounded-xl text-xs focus:ring-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="professional-ui workspace-panel border-slate-200 text-slate-800">
                      <SelectItem value="draft" className="text-xs hover:bg-slate-200/60">
                        Draft
                      </SelectItem>
                      <SelectItem value="published" disabled={!!form.publication&&!form.publication.manager} className="text-xs hover:bg-slate-200/60">
                        Published
                      </SelectItem>
                      <SelectItem value="unpublished" className="text-xs hover:bg-slate-200/60">
                        Unpublished
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Submit Button Text
                  </Label>
                  <Input
                    value={submitButtonText}
                    onChange={(e) => setSubmitButtonText(e.target.value)}
                    className="bg-slate-50/60 border-slate-200 focus:border-blue-600/40 focus:ring-0 rounded-xl text-xs"
                  />
                </div>

                <div className="space-y-1.5 col-span-2">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Success Message
                  </Label>
                  <Textarea
                    value={successMessage}
                    onChange={(e) => setSuccessMessage(e.target.value)}
                    placeholder="e.g. Thank you! Your response has been received."
                    className="bg-slate-50/60 border-slate-200 focus:border-blue-600/40 focus:ring-0 rounded-xl resize-none text-xs h-20"
                  />
                </div>

                <div className="space-y-1.5 col-span-2">
                  <Label className="text-[10px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                    Redirect URL
                  </Label>
                  <Input
                    value={redirectUrl}
                    onChange={(e) => setRedirectUrl(e.target.value)}
                    placeholder="https://example.com/thank-you"
                    className="bg-slate-50/60 border-slate-200 focus:border-blue-600/40 focus:ring-0 rounded-xl text-xs font-mono"
                  />
                </div>

                <div className="flex items-center justify-between p-4 bg-slate-50/40 rounded-xl border border-slate-200/20 col-span-2 mt-2">
                  <div className="space-y-1 pr-4 text-left">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                      <Compass className="w-3.5 h-3.5 text-blue-600" />
                      One question per page
                    </div>
                    <div className="text-[10px] text-slate-800/40 leading-relaxed">
                      Let people move through the form one question at a time.
                    </div>
                  </div>
                  <Switch checked={isMultiPage} onCheckedChange={setIsMultiPage} />
                </div>

                <div className="r2-interview-card col-span-2">
                  <div className="r2-interview-top">
                    <div className="space-y-1 pr-4 text-left">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold flex items-center gap-1.5 font-sans" style={{ color: "var(--r2-ink)" }}>
                          <MessageSquare className="w-3.5 h-3.5" style={{ color: "var(--r2-accent)" }} />
                          AI interview
                        </span>
                        <span className={`r2-chip ${interviewEnabled ? "r2-chip-ok" : "r2-chip-muted"}`}>
                          {interviewEnabled ? "Active" : "Off"}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed" style={{ color: "var(--r2-muted)" }}>
                        People can answer in a chat or use the regular form. Both options save answers in Responses.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {updateInterviewModeMutation.isPending && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: "var(--r2-muted)" }} />
                      )}
                      <Switch
                        checked={interviewEnabled}
                        disabled={updateInterviewModeMutation.isPending}
                        onCheckedChange={handleToggleInterviewMode}
                        aria-label="Offer an AI interview"
                      />
                    </div>
                  </div>
                  {interviewEnabled && (
                    <div className="r2-interview-footer">
                      {form.status === "published" ? (
                        <Link
                          href={`/f/${form.slug}?mode=interview`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="r2-btn r2-btn-sm"
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                          Open AI interview
                        </Link>
                      ) : (
                        <span className="text-xs">Publish the form to open the interview link.</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Dynamic Theme & Aesthetic Selection */}
                <div className="space-y-3 col-span-2 mt-4 pt-4 border-t border-slate-200/20">
                  <Label className="text-[10px] uppercase tracking-wider text-blue-600 font-bold font-sans flex items-center gap-1.5">
                    Form appearance
                  </Label>
                  <div className="settings-theme-options">
                    {[
                      {
                        id: "wano",
                        name: "One Piece",
                        detail:
                          "The original Wano experience, with cherry blossoms and gold accents.",
                      },
                      {
                        id: "stark",
                        name: "Executive",
                        detail: "A clean navy and white canvas for company forms and feedback.",
                      },
                      {
                        id: "batman",
                        name: "Marwadi University",
                        detail:
                          "University branding, warm neutrals, and a classic academic layout.",
                      },
                      {
                        id: "custom",
                        name: "Custom Studio",
                        detail: "Your saved design. Open Design Studio to customize every detail.",
                      },
                    ].map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={themeName === theme.id}
                        onClick={() => setThemeName(theme.id)}
                        className={`settings-theme-option ${themeName === theme.id ? "selected" : ""}`}
                      >
                        <span className={`settings-theme-swatch swatch-${theme.id}`} />
                        <strong>{theme.name}</strong>
                        <span>{theme.detail}</span>
                        <small>{themeName === theme.id ? "Selected" : "Select theme"}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* 2. SECURITY TAB */}
            <TabsContent value="security" className="space-y-5 mt-0 outline-none">
              <div className="border-b border-slate-200/20 pb-3 mb-2">
                <h3 className="font-sans text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-blue-600" />
                  Security & Access
                </h3>
                <p className="text-[11px] text-slate-800/45">
                  Manage who can access this form and how they can respond.
                </p>
              </div>

              <div className="space-y-5">
                {/* Visibility option */}
                <div className="flex items-center justify-between p-4 bg-slate-50/40 rounded-xl border border-slate-200/20">
                  <div className="space-y-1 min-w-0 pr-4">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                      <Globe className="w-3.5 h-3.5 text-blue-600" />
                      Visibility Setting
                    </div>
                    <div className="text-[10px] text-slate-800/40 leading-relaxed">
                      Public forms appear in Explore. Unlisted forms are available by link.
                    </div>
                  </div>
                  <Select value={visibility} onValueChange={setVisibility}>
                    <SelectTrigger className="bg-slate-50/60 border-slate-200 text-slate-800 rounded-xl text-xs w-32 focus:ring-0 shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="professional-ui workspace-panel border-slate-200 text-slate-800">
                      <SelectItem value="public" className="text-xs">
                        Public
                      </SelectItem>
                      <SelectItem value="unlisted" className="text-xs">
                        Unlisted
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Require Email */}
                <div className="flex items-center justify-between p-4 bg-slate-50/40 rounded-xl border border-slate-200/20">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                      <Mail className="w-3.5 h-3.5 text-blue-600" />
                      Require Email
                    </div>
                    <div className="text-[10px] text-slate-800/40 leading-relaxed">
                      Ask people for an email address before they submit.
                    </div>
                  </div>
                  <Switch checked={requireEmail} onCheckedChange={setRequireEmail} />
                </div>

                {/* Allow Multiple */}
                <div className="flex items-center justify-between p-4 bg-slate-50/40 rounded-xl border border-slate-200/20">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                      <Compass className="w-3.5 h-3.5 text-blue-600" />
                      Allow Multiple Responses
                    </div>
                    <div className="text-[10px] text-slate-800/40 leading-relaxed">
                      Allow people to submit more than once. Turn off to restrict repeated
                      submissions.
                    </div>
                  </div>
                  <Switch checked={allowMultiple} onCheckedChange={setAllowMultiple} />
                </div>

                {/* Password Protection */}
                <div className="p-4 bg-slate-50/40 rounded-xl border border-slate-200/20 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                        <Lock className="w-3.5 h-3.5 text-blue-600" />
                        Password Protection
                      </div>
                      <div className="text-[10px] text-slate-800/40 leading-relaxed">
                        Respondents must enter a password before answering questions.
                      </div>
                    </div>
                    <Switch checked={isPasswordEnabled} onCheckedChange={setIsPasswordEnabled} />
                  </div>

                  {isPasswordEnabled && (
                    <div className="space-y-1.5 animate-fadeIn">
                      <Label className="text-[9px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                        Password
                      </Label>
                      <Input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter a password"
                        className="bg-slate-50/60 border-slate-200 text-slate-800 text-xs focus:border-blue-600/45 focus:ring-0 rounded-xl"
                      />
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* 3. LIMITS TAB */}
            <TabsContent value="limits" className="space-y-5 mt-0 outline-none">
              <div className="border-b border-slate-200/20 pb-3 mb-2">
                <h3 className="font-sans text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-blue-600" />
                  Limits & Expiry
                </h3>
                <p className="text-[11px] text-slate-800/45">
                  Choose when this form closes or set a maximum number of responses.
                </p>
              </div>

              <div className="space-y-5">
                {/* Expire settings */}
                <div className="p-4 bg-slate-50/40 rounded-xl border border-slate-200/20 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                        <Clock className="w-3.5 h-3.5 text-blue-600" />
                        Expiration Date
                      </div>
                      <div className="text-[10px] text-slate-800/40 leading-relaxed">
                        Stop accepting responses on the date you choose.
                      </div>
                    </div>
                    <Switch checked={isExpiryEnabled} onCheckedChange={setIsExpiryEnabled} />
                  </div>

                  {isExpiryEnabled && (
                    <div className="space-y-1.5 animate-fadeIn">
                      <Label className="text-[9px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                        Date
                      </Label>
                      <Input
                        type="date"
                        value={expiresAt}
                        onChange={(e) => setExpiresAt(e.target.value)}
                        className="bg-slate-50/60 border-slate-200 text-slate-800 text-xs focus:border-blue-600/45 focus:ring-0 rounded-xl w-full sm:w-48"
                      />
                    </div>
                  )}
                </div>

                {/* Response limit */}
                <div className="p-4 bg-slate-50/40 rounded-xl border border-slate-200/20 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                        <Compass className="w-3.5 h-3.5 text-blue-600" />
                        Response Count Limit
                      </div>
                      <div className="text-[10px] text-slate-800/40 leading-relaxed">
                        Close the form after it receives this many responses.
                      </div>
                    </div>
                    <Switch
                      checked={isResponseLimitEnabled}
                      onCheckedChange={setIsResponseLimitEnabled}
                    />
                  </div>

                  {isResponseLimitEnabled && (
                    <div className="space-y-1.5 animate-fadeIn">
                      <Label className="text-[9px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                        Response Cap
                      </Label>
                      <Input
                        type="number"
                        value={responseLimit}
                        onChange={(e) =>
                          setResponseLimit(e.target.value !== "" ? Number(e.target.value) : "")
                        }
                        placeholder="e.g. 100 responses limit"
                        className="bg-slate-50/60 border-slate-200 text-slate-800 text-xs focus:border-blue-600/45 focus:ring-0 rounded-xl w-full sm:w-48"
                      />
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* 4. NOTIFICATIONS TAB */}
            <TabsContent value="notifications" className="space-y-5 mt-0 outline-none">
              <div className="border-b border-slate-200/20 pb-3 mb-2">
                <h3 className="font-sans text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Bell className="w-5 h-5 text-blue-600" />
                  Notifications
                </h3>
                <p className="text-[11px] text-slate-800/45">
                  Choose who receives an email after each submission.
                </p>
              </div>

              <div className="space-y-5">
                {/* Notify Creator */}
                <div className="flex items-center justify-between p-4 bg-slate-50/40 rounded-xl border border-slate-200/20">
                  <div className="space-y-1 pr-4">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                      <Bell className="w-3.5 h-3.5 text-blue-600" />
                      Email me
                    </div>
                    <div className="text-[10px] text-slate-800/40 leading-relaxed">
                      Get an email each time someone submits this form.
                    </div>
                  </div>
                  <Switch checked={notifyCreator} onCheckedChange={setNotifyCreator} />
                </div>

                {/* Notify Respondent */}
                <div className="flex items-center justify-between p-4 bg-slate-50/40 rounded-xl border border-slate-200/20">
                  <div className="space-y-1 pr-4">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-sans">
                      <Mail className="w-3.5 h-3.5 text-blue-600" />
                      Email respondents
                    </div>
                    <div className="text-[10px] text-slate-800/40 leading-relaxed">
                      Send respondents a copy of their answers when they request one.
                    </div>
                  </div>
                  <Switch checked={notifyRespondent} onCheckedChange={setNotifyRespondent} />
                </div>
              </div>
            </TabsContent>

            {/* 5. SHARING TAB */}
            <TabsContent value="sharing" className="space-y-5 mt-0 outline-none">
              <div className="border-b border-slate-200/20 pb-3 mb-2">
                <h3 className="font-sans text-lg font-bold text-slate-800 flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-blue-600" />
                  Share & Embed
                </h3>
                <p className="text-[11px] text-slate-800/45">
                  Share your form with a direct link or a QR code.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                {/* Left: QR Display */}
                <div className="md:col-span-4 flex flex-col items-center justify-center bg-slate-50/40 p-4 rounded-2xl border border-slate-200/30">
                  {qrCode?.qrCodeUrl ? (
                    <div className="relative w-40 h-40 bg-[#FFFFFF] p-2 rounded-xl border-2 border-blue-600/30 flex items-center justify-center overflow-hidden">
                      <Image
                        src={qrCode.qrCodeUrl}
                        alt="Form QR Code"
                        width={150}
                        height={150}
                        unoptimized
                        className="rounded-lg"
                      />
                    </div>
                  ) : (
                    <div className="w-40 h-40 bg-slate-50 border border-dashed border-slate-200/60 rounded-xl flex items-center justify-center text-slate-800/20">
                      <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                    </div>
                  )}
                  <span className="text-[9px] text-slate-800/40 font-mono mt-3 uppercase tracking-wider">
                    Share with a QR code
                  </span>
                </div>

                {/* Right: Link & Embeds details */}
                <div className="md:col-span-8 space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-[9px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                      Survey URL
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        readOnly
                        value={`${window.location.origin}/f/${slug}`}
                        className="bg-slate-50/60 border-slate-200 text-blue-600 text-xs rounded-xl font-mono flex-1 select-all"
                      />
                      <Button
                        onClick={handleCopyLink}
                        className="workspace-primary text-xs rounded-xl px-4 font-bold shadow-md h-auto"
                      >
                        Copy
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[9px] uppercase tracking-wider text-slate-800/60 font-semibold font-sans">
                      iFrame Embed Code
                    </Label>
                    <Textarea
                      readOnly
                      value={`<iframe src="${window.location.origin}/f/${slug}" width="100%" height="700px" frameborder="0"></iframe>`}
                      className="bg-slate-50/60 border-slate-200 text-slate-800/70 text-[10px] rounded-xl font-mono resize-none h-16 select-all axe-scrollbar"
                    />
                    <span className="text-[9px] text-slate-800/30 block leading-tight">
                      Paste this HTML into your website to embed the form.
                    </span>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* Bottom Actions Row (For saving changed parameters) */}
            <div className="border-t border-slate-200/20 pt-6 mt-8 flex items-center justify-between">
              <span className="text-[10px] text-slate-800/30 font-mono leading-none">
                * Sync settings before exit
              </span>
              <Button
                onClick={handleSaveSettings}
                disabled={isSaving}
                className="workspace-primary hover:shadow-[0_0_15px_rgba(196,30,58,0.4)] text-slate-800 font-bold px-6 py-3 rounded-xl text-xs flex items-center gap-2"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Save settings
                  </>
                )}
              </Button>
            </div>
          </div>
        </Tabs>
      </div>
    </div>
  );
}
