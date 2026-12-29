"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { Input as SdkInput } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  ArrowDownLeft,
  ArrowUp,
  ChartNoAxesColumnIncreasing,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Files,
  FileUp,
  FolderOpen,
  Radio,
  Search,
  Sparkles,
  Workflow,
} from "lucide-react";
import { AI_PROMPT_LIMIT } from "@repo/trpc/shared/ai";
import { trpc } from "~/trpc/client";
import { FormCard } from "~/components/dashboard/form-card";
import { CreateFormDialog } from "~/components/dashboard/create-form-dialog";
import { SourceCompilerDialog } from "~/components/form-builder/source-compiler-dialog";
import { VerificationBanner } from "~/components/dashboard/verification-banner";
import { LoadingState } from "~/components/layout/loading-state";

const filters = [
  { id: "all", label: "All forms" },
  { id: "published", label: "Published" },
  { id: "draft", label: "Draft" },
  { id: "unpublished", label: "Closed" },
  { id: "archived", label: "Archived" },
] as const;
type Filter = (typeof filters)[number]["id"];
const pageSize = 12;

export default function DashboardPage() {
  const searchParams = useSearchParams();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSourceOpen, setIsSourceOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [prompt, setPrompt] = useState("");
  const [creationPrompt, setCreationPrompt] = useState<string>();
  const [startInAiStudio, setStartInAiStudio] = useState(false);
  const [theme, setTheme] = useState<string>();
  const [design, setDesign] = useState<string>();

  useEffect(() => {
    if (searchParams.get("create") !== "true") return;
    setTheme(searchParams.get("theme") || undefined);
    setDesign(searchParams.get("design") || undefined);
    setStartInAiStudio(searchParams.get("ai") === "true");
    setIsCreateOpen(true);
  }, [searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 240);
    return () => window.clearTimeout(timer);
  }, [search]);

  const library = trpc.form.getUserForms.useQuery(
    {
      search: query || undefined,
      filter: filter === "archived" ? "archived" : "active",
      status: filter === "archived" || filter === "all" ? undefined : filter,
      page,
      limit: pageSize,
    },
    { staleTime: 0 },
  );
  const overview = trpc.form.getWorkspaceOverview.useQuery(undefined, { staleTime: 0 });
  const activity = trpc.form.getRecentNotifications.useQuery(undefined, {
    refetchOnMount: "always",
  });
  const forms = library.data?.forms ?? [];
  const pages = Math.max(1, Math.ceil((library.data?.total ?? 0) / pageSize));
  useEffect(() => {
    if (library.data && page > pages) setPage(pages);
  }, [library.data, page, pages]);
  const metrics = [
    {
      title: "Forms",
      icon: Files,
      value: overview.data?.forms,
      description: "Active in your workspace",
    },
    {
      title: "Responses",
      icon: ChartNoAxesColumnIncreasing,
      value: overview.data?.responses,
      description: "Across active forms",
    },
    { title: "Published", icon: Radio, value: overview.data?.published, description: "Live forms" },
  ];

  function openCreate(brief?: string) {
    setCreationPrompt(brief);
    setStartInAiStudio(Boolean(brief));
    setTheme(undefined);
    setDesign(undefined);
    setIsCreateOpen(true);
  }

  return (
    <div className="workspace-dashboard">
      <header className="console-heading">
        <div>
          <h1>Form workspace</h1>
          <p>Monitor published forms and pick up where you left off.</p>
        </div>
        <Link className="console-button" href="/demo">
          <ExternalLink size={15} /> View example form
        </Link>
      </header>

      <VerificationBanner />

      <section
        className="console-metrics"
        aria-label="Workspace overview"
        aria-busy={overview.isLoading}
      >
        {metrics.map(({ icon: Icon, title, value, description }) => (
          <article key={title} className="console-metric">
            <span>
              <Icon size={15} aria-hidden="true" />
              {title}
            </span>
            {overview.isLoading ? (
              <span
                className="console-skeleton console-metric-skeleton"
                aria-label={`Loading ${title.toLowerCase()}`}
              />
            ) : (
              <strong>{typeof value === "number" ? value.toLocaleString() : "—"}</strong>
            )}
            <p>{description}</p>
          </article>
        ))}
      </section>
      {overview.isError && (
        <p className="console-inline-error" role="alert">
          Workspace totals couldn’t load.{" "}
          <button type="button" onClick={() => void overview.refetch()}>
            Try again
          </button>
        </p>
      )}

      <div className="console-dashboard-grid">
        <section className="console-panel console-library" aria-labelledby="library-title">
          <div className="console-panel-heading">
            <h2 id="library-title">Form library</h2>
            <label className="console-search">
              <Search size={16} aria-hidden="true" />
              <SdkInput
                type="search"
                aria-label="Search forms"
                placeholder="Search forms"
                value={search}
                onValueChange={setSearch}
              />
            </label>
          </div>
          <SegmentedControl
            className="console-filters"
            aria-label="Filter forms"
            value={filter}
            onValueChange={(next) => {
              if (next === null) return;
              setFilter(next as Filter);
              setPage(1);
            }}
          >
            <SegmentedControlIndicator className="console-filter-indicator" />
            {filters.map(({ id, label }) => (
              <SegmentedControlItem key={id} value={id}>
                {label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
          <div className="console-table-wrap" aria-busy={library.isLoading}>
            <table className="console-form-table">
              <thead>
                <tr>
                  <th scope="col">Form name</th>
                  <th scope="col">Status</th>
                  <th scope="col">Responses</th>
                  <th scope="col" className="console-date-column">
                    Created
                  </th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {library.isLoading
                  ? Array.from({ length: 4 }, (_, index) => (
                      <tr key={index} aria-hidden="true">
                        <td>
                          <span className="console-skeleton console-row-skeleton" />
                        </td>
                        <td>
                          <span className="console-skeleton" />
                        </td>
                        <td>
                          <span className="console-skeleton" />
                        </td>
                        <td className="console-date-column">
                          <span className="console-skeleton" />
                        </td>
                        <td />
                      </tr>
                    ))
                  : forms.map((form) => (
                      <FormCard key={form.id} form={form} responseCount={form.responseCount} />
                    ))}
              </tbody>
            </table>
            {library.isLoading && (
              <span className="sr-only" role="status">
                Loading forms…
              </span>
            )}
            {library.isError && (
              <div className="console-empty" role="alert">
                <h3>Couldn’t load forms</h3>
                <p>Try again to refresh your form library.</p>
                <button
                  type="button"
                  className="console-button"
                  onClick={() => void library.refetch()}
                >
                  Try again
                </button>
              </div>
            )}
            {!library.isLoading && !library.isError && forms.length === 0 && (
              <div className="console-empty">
                <FolderOpen size={26} aria-hidden="true" />
                <h3>
                  {query
                    ? "No matching forms"
                    : filter === "archived"
                      ? "No archived forms"
                      : filter !== "all"
                        ? "No forms with this status"
                        : "Create your first form"}
                </h3>
                <p>
                  {query
                    ? "Try a different search."
                    : filter === "archived"
                      ? "Forms you archive will appear here."
                      : filter === "all"
                        ? "Start with your own questions or describe your form to AI."
                        : "Choose another filter to see more forms."}
                </p>
                {!query && filter === "all" && (
                  <button
                    type="button"
                    className="console-button console-primary"
                    onClick={() => openCreate()}
                  >
                    Create form
                  </button>
                )}
              </div>
            )}
          </div>
          {pages > 1 && !library.isLoading && !library.isError && (
            <div className="console-pagination" aria-label="Form library pagination">
              <span>
                Page {page} of {pages}
              </span>
              <button
                type="button"
                className="console-button"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="console-button"
                aria-label="Next page"
                disabled={page >= pages}
                onClick={() => setPage((current) => current + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </section>

        <aside className="console-dashboard-aside">
          <section className="console-panel console-create" aria-labelledby="dashboard-ai-title">
            <span className="console-icon">
              <Sparkles size={17} aria-hidden="true" />
            </span>
            <h2 id="dashboard-ai-title">Create a form with AI</h2>
            <p>Describe the questions, audience, and look you want.</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (prompt.trim()) openCreate(prompt.trim());
              }}
            >
              <SdkInput
                aria-label="Describe your form"
                placeholder="A signup form for our next workshop…"
                value={prompt}
                maxLength={AI_PROMPT_LIMIT}
                onValueChange={setPrompt}
                required
              />
              <SdkButton
                className="console-button console-primary"
                type="submit"
                aria-label="Draft form"
                title="Draft form"
                disabled={!prompt.trim()}
              >
                <ArrowUp size={18} />
              </SdkButton>
            </form>
            <div className="r2-dashboard-quicklinks">
              <Link href="/dashboard/suites" className="r2-quicklink-btn">
                <Workflow size={14} aria-hidden="true" />
                Create linked forms
              </Link>
              <button
                type="button"
                className="r2-quicklink-btn"
                onClick={() => setIsSourceOpen(true)}
              >
                <FileUp size={14} aria-hidden="true" />
                Import questions
              </button>
            </div>
          </section>

          <section
            className="console-panel console-activity"
            aria-labelledby="dashboard-activity-title"
          >
            <h2 id="dashboard-activity-title">Recent activity</h2>
            {activity.isLoading ? (
              <LoadingState label="Loading activity…" compact />
            ) : activity.isError ? (
              <p className="console-inline-error" role="alert">
                Activity couldn’t load.{" "}
                <button type="button" onClick={() => void activity.refetch()}>
                  Try again
                </button>
              </p>
            ) : activity.data?.length ? (
              <ul>
                {activity.data.slice(0, 5).map((item) => (
                  <li key={item.responseId}>
                    <Link href={`/dashboard/forms/${item.formId}/responses`}>
                      <span className="console-icon">
                        <ArrowDownLeft size={15} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>New response</strong>
                        <small>{item.formTitle}</small>
                      </span>
                      <time dateTime={new Date(item.submittedAt).toISOString()}>
                        {new Date(item.submittedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>New responses will appear here.</p>
            )}
          </section>
        </aside>
      </div>

      <CreateFormDialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open);
          if (!open) {
            setCreationPrompt(undefined);
            setStartInAiStudio(false);
          }
        }}
        defaultThemeName={theme}
        defaultDesignTemplate={design}
        aiPrompt={creationPrompt}
        openInAiStudio={startInAiStudio}
      />
      <SourceCompilerDialog open={isSourceOpen} onOpenChange={setIsSourceOpen} />
    </div>
  );
}
