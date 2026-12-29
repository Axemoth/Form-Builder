"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, FileText, Layers2, Search } from "lucide-react";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@ui-sdk/react/button";
import { LoadingState } from "~/components/layout/loading-state";
import { ThemeSwitcher } from "~/components/layout/theme-switcher";
import { trpc } from "~/trpc/client";

const pageSize = 12;

export default function ExplorePage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useDeferredValue(search.trim());
  const { data, isPending, isError, refetch } = trpc.form.getPublicExploreForms.useQuery({
    search: query || undefined,
    page,
    limit: pageSize,
  });
  const forms = data?.forms ?? [];
  const total = data?.total ?? 0;
  const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

  return (
    <div className="marketing-site professional-ui midnight-home console-directory">
      <header className="console-marketing-header">
        <div className="console-marketing-width">
          <Link href="/" className="console-brand" aria-label="AxeForm homepage">
            <span className="workspace-logo">
              <Layers2 size={20} aria-hidden="true" />
            </span>
            AxeForm
          </Link>
          <div className="console-marketing-actions">
            <ThemeSwitcher />
            <Link href="/dashboard" className="console-button console-primary">
              Open workspace <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      </header>
      <main className="console-marketing-width console-directory-main">
        <div className="console-directory-heading">
          <div>
            <h1>Explore public forms</h1>
            <p>Find surveys, event registrations, and more shared by AxeForm creators.</p>
          </div>
          <div className="console-search">
            <Search size={17} aria-hidden="true" />
            <Input
              name="public-form-search"
              type="search"
              aria-label="Search public forms"
              placeholder="Search public forms…"
              value={search}
              onValueChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
            />
          </div>
        </div>
        {isPending ? (
          <LoadingState label="Loading public forms…" />
        ) : isError ? (
          <div className="console-empty" role="alert">
            <h2>Couldn’t load public forms</h2>
            <Button className="console-button" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : forms.length === 0 ? (
          <div className="console-empty">
            <FileText size={25} aria-hidden="true" />
            <h2>{query ? "No matching forms" : "No public forms yet"}</h2>
            {query && (
              <Button
                className="console-button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
              >
                Clear search
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="console-directory-grid">
              {forms.map((form) => (
                <article className="console-panel console-directory-card" key={form.id}>
                  <header>
                    <span className="console-icon">
                      <FileText size={17} aria-hidden="true" />
                    </span>
                    <time dateTime={new Date(form.createdAt).toISOString()}>
                      {dateFormat.format(new Date(form.createdAt))}
                    </time>
                  </header>
                  <h2>
                    <Link href={"/f/" + form.slug}>{form.title}</Link>
                  </h2>
                  {form.description && <p className="line-clamp-3">{form.description}</p>}
                  <Link
                    href={"/f/" + form.slug}
                    aria-label={"Open " + form.title}
                    className="console-button"
                  >
                    Open form <ArrowUpRight size={14} />
                  </Link>
                </article>
              ))}
            </div>
            {total > pageSize && (
              <nav className="console-directory-pagination" aria-label="Public forms pages">
                <Button
                  className="console-button"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  <ArrowLeft size={14} /> Previous
                </Button>
                <span aria-live="polite">
                  Page {page} of {Math.ceil(total / pageSize)}
                </span>
                <Button
                  className="console-button"
                  disabled={page * pageSize >= total}
                  onClick={() => setPage(page + 1)}
                >
                  Next <ArrowRight size={14} />
                </Button>
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
