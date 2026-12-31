"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { Building2, Clock3, Files, Plus, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "~/trpc/client";
import { LoadingState } from "~/components/layout/loading-state";
import styles from "./organizations.module.css";

const refresh = { retry: false, staleTime: 0, refetchOnWindowFocus: true, refetchInterval: 30_000 };
const dateLabel = (date: string | Date) =>
  new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const onError = (error: { message: string }) => {
  toast.error(error.message);
};
const primary = "console-button console-primary";

export default function OrganizationsPage() {
  const utils = trpc.useUtils();
  const list = trpc.organization.list.useQuery(undefined, refresh);
  const params = useSearchParams();
  const [selection, select] = useState(params.get("org") ?? "");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const create = trpc.organization.create.useMutation({
    onError,
    onSuccess: async ({ id }) => {
      await utils.organization.list.invalidate();
      select(id);
      setName("");
      setCreating(false);
      toast.success("Organization created");
    },
  });
  if (list.isError)
    return (
      <p role="alert">
        Couldn’t load organizations.{" "}
        <button className="underline" onClick={() => void list.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!list.data) return <LoadingState label="Loading organizations…" />;
  const { site, organizations } = list.data;
  const current = organizations.find((o) => o.id === selection) ?? organizations[0];
  return (
    <div className={styles.page}>
      <header className={styles.row}>
        <div>
          <h1>Organizations</h1>
          <p>Manage access to shared forms and their responses.</p>
        </div>
        {site && current && !creating && (
          <Button type="button" className="console-button" onClick={() => setCreating(true)}>
            <Plus />
            New organization
          </Button>
        )}
      </header>
      {site && (creating || !current) && (
        <section className={styles.panel}>
          <h2>
            <Building2 /> {current ? "New organization" : "Create your first organization"}
          </h2>
          <p>
            Start with a team or department. You can then add people and share individual forms.
          </p>
          <form
            className={styles.controls}
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate({ name });
            }}
          >
            <label className={styles.grow}>
              Organization name
              <Input
                autoFocus={creating}
                value={name}
                onValueChange={setName}
                required
                minLength={2}
                maxLength={100}
                placeholder="e.g. Research team"
              />
            </label>
            <Button
              className={primary}
              type="submit"
              disabled={create.isPending || name.trim().length < 2}
            >
              Create organization
            </Button>
            {current && (
              <Button className="console-button" type="button" onClick={() => setCreating(false)}>
                Cancel
              </Button>
            )}
          </form>
        </section>
      )}
      {current ? (
        <>
          <div className={styles.switcher}>
            <Building2 aria-hidden />
            <select
              aria-label="Current organization"
              value={current.id}
              onChange={(event) => select(event.target.value)}
            >
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <span className={styles.badge}>{current.role}</span>
            {current.until && <small>Admin until {dateLabel(current.until)}</small>}
          </div>
          <Organization key={current.id} organizationId={current.id} name={current.name} />
        </>
      ) : (
        !site && (
          <section className={styles.panel}>
            <h2>
              <Building2 />
              No organizations yet
            </h2>
            <p>
              Ask an administrator to add your verified AxeForm email. Your existing forms will stay
              private until you share them.
            </p>
          </section>
        )
      )}
    </div>
  );
}

type Duration = "hour" | "day" | "permanent";
function Organization({ organizationId, name }: { organizationId: string; name: string }) {
  const utils = trpc.useUtils();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [duration, setDuration] = useState<Duration>("hour");
  const [formId, setFormId] = useState("");
  const details = trpc.organization.details.useQuery({ organizationId }, refresh);
  const reload = async () => {
    await utils.organization.invalidate();
  };
  const setAccess = trpc.organization.setAccess.useMutation({
    onError,
    onSuccess: async () => {
      setEmail("");
      setRole("member");
      setDuration("hour");
      await reload();
      toast.success("Access updated");
    },
  });
  const remove = trpc.organization.remove.useMutation({
    onError,
    onSuccess: async () => {
      await reload();
      toast.success("Member removed");
    },
  });
  const share = trpc.organization.share.useMutation({
    onError,
    onSuccess: async (_, input) => {
      setFormId("");
      await reload();
      toast.success(input.shared ? "Form shared" : "Form unlinked");
    },
  });
  const [preview, setPreview] = useState<"member" | "admin" | "">("");
  const [asPerson, setAsPerson] = useState("");
  const policy = trpc.organization.policy.useMutation({
    onError,
    onSuccess: async (_, input) => {
      await reload();
      toast.success(
        input.required
          ? "Approval required for member publishing"
          : "Approval turned off. Drafts remain unpublished.",
      );
    },
  });
  const review = trpc.organization.review.useMutation({
    onError,
    onSuccess: async (_, input) => {
      await Promise.all([
        reload(),
        utils.form.getFormById.invalidate({ id: input.formId }),
        utils.form.getUserForms.invalidate(),
        utils.form.getWorkspaceOverview.invalidate(),
      ]);
      toast.success(
        {
          approve: "Approved and published",
          request: "Sent for approval",
          withdraw: "Request withdrawn",
          return: "Feedback sent",
        }[input.action],
      );
    },
  });
  const busy = review.isPending || setAccess.isPending || remove.isPending || share.isPending;
  if (details.isError)
    return (
      <p role="alert">
        Couldn’t open this organization.{" "}
        <button className="underline" onClick={() => void reload()}>
          Refresh access
        </button>
      </p>
    );
  if (!details.data) return <LoadingState label="Checking access…" />;
  const { people, history, approvalRequired, branding } = details.data;
  const viewing = details.data.canManage ? preview : "";
  const canGrant = details.data.canGrant && !viewing;
  const canManage = details.data.canManage && viewing !== "member";
  const viewerId =
    viewing === "member" && people.some((p) => p.id === asPerson)
      ? asPerson
      : details.data.viewerId;
  const available = viewerId === details.data.viewerId ? details.data.available : [];
  const shared = details.data.shared
    .filter((f) => canManage || f.ownerId === viewerId)
    .sort((a, b) => Number(!!b.reviewId) - Number(!!a.reviewId));
  const pending = shared.filter((f) => f.reviewId);
  const selected = available.find((f) => f.id === formId);
  const admin = canGrant && role === "admin";
  return (
    <>
      {details.data.canManage && (
        <div className={styles.preview}>
          <label>
            Preview as
            <select
              value={viewing}
              onChange={(e) => {
                setPreview(e.target.value as typeof preview);
                setAsPerson("");
              }}
            >
              <option value="">My access</option>
              <option value="member">Member</option>
              <option value="admin">Organization admin</option>
            </select>
          </label>
          {viewing === "member" && people.length > 0 && (
            <label>
              Show shared forms for
              <select value={viewerId} onChange={(e) => setAsPerson(e.target.value)}>
                <option value={details.data.viewerId}>Me</option>
                {people
                  .filter((p) => p.id !== details.data.viewerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {viewing ? (
            <>
              <span role="status">Read-only preview · Private forms stay hidden.</span>
              <Button
                type="button"
                className="console-button"
                onClick={() => {
                  setPreview("");
                  setAsPerson("");
                }}
              >
                Exit preview
              </Button>
            </>
          ) : (
            <small>See how organization permissions change the page.</small>
          )}
        </div>
      )}
      <div className={styles.columns} inert={!!viewing} key={viewing}>
        <div className={styles.stack}>
          {canManage ? (
            <section className={styles.panel}>
              <div className={styles.row}>
                <h2>
                  <ShieldCheck />
                  Publishing
                </h2>
                <label className={styles.toggle}>
                  Require approval
                  <Switch
                    checked={!!approvalRequired}
                    disabled={policy.isPending}
                    onCheckedChange={(required) => {
                      if (
                        !required &&
                        pending.length &&
                        !window.confirm("Clear pending requests? Drafts will stay unpublished.")
                      )
                        return;
                      policy.mutate({ organizationId, required });
                    }}
                  >
                    <SwitchThumb />
                  </Switch>
                </label>
              </div>
              <p>
                {approvalRequired
                  ? "Members need approval before publishing. Live forms stay online. Members must unpublish before making changes."
                  : "Members can publish their shared forms directly. Turn this on to review drafts before they go live."}
              </p>
              {approvalRequired && (
                <a className={styles.action} href="#shared-forms">
                  {pending.length ? pending.length + " awaiting review ↓" : "No requests waiting"}
                </a>
              )}
              <Branding
                key={organizationId + String(!!branding)}
                name={name}
                organizationId={organizationId}
                initial={branding}
                reload={reload}
              />
            </section>
          ) : (
            <div className={styles.note}>
              <ShieldCheck size={18} />
              {approvalRequired
                ? "Save your draft, then request approval below. A reviewer will publish it or send feedback."
                : "You can publish your shared forms directly."}
              {branding ? " Organization branding is active." : ""}
            </div>
          )}
          {canManage && (
            <section className={styles.panel}>
              <h2>
                <Users />
                People <span>{people.length}</span>
              </h2>
              <p>
                {canGrant
                  ? "Use an existing account’s verified email to add a person or update their access."
                  : "You can add or remove members. Only the site admin can change roles."}
              </p>
              <form
                className={styles.controls}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (
                    admin &&
                    !window.confirm(
                      "Give " +
                        email +
                        " admin access to " +
                        name +
                        " " +
                        (duration === "permanent"
                          ? "until revoked"
                          : duration === "hour"
                            ? "for 1 hour"
                            : "for 24 hours") +
                        "? They can manage members, edit shared forms and read responses.",
                    )
                  )
                    return;
                  setAccess.mutate({
                    organizationId,
                    email,
                    role: admin ? "admin" : "member",
                    duration: admin ? duration : "permanent",
                  });
                }}
              >
                <label className={styles.grow}>
                  Account email
                  <Input
                    autoComplete="off"
                    type="email"
                    required
                    value={email}
                    onValueChange={setEmail}
                    placeholder="person@example.com"
                  />
                </label>
                {canGrant && (
                  <label>
                    Role
                    <select
                      value={role}
                      onChange={(event) =>
                        setRole(event.target.value === "admin" ? "admin" : "member")
                      }
                    >
                      <option value="member">Member</option>
                      <option value="admin">Organization admin</option>
                    </select>
                  </label>
                )}
                {admin && (
                  <label>
                    Duration
                    <select
                      value={duration}
                      onChange={(event) => setDuration(event.target.value as Duration)}
                    >
                      <option value="hour">1 hour</option>
                      <option value="day">24 hours</option>
                      <option value="permanent">Until revoked</option>
                    </select>
                  </label>
                )}
                <Button type="submit" disabled={busy} className={primary}>
                  {admin ? "Grant admin access" : canGrant ? "Save access" : "Add member"}
                </Button>
              </form>
              <div className={styles.note}>
                <ShieldCheck size={17} />
                {admin
                  ? "Admins manage members, edit shared forms and see responses. Temporary admins become members when their access expires."
                  : "Members choose which of their own forms to share. Only admins can see other people’s shared forms."}
              </div>
              {people.map((person) => (
                <div className={styles.item} key={person.id}>
                  <div className={styles.identity}>
                    <strong>{person.name}</strong>
                    <small>{person.email}</small>
                  </div>
                  <div>
                    <span className={styles.badge}>
                      {person.admin ? "Organization admin" : "Member"}
                    </span>
                    {person.admin && person.until && <small>Until {dateLabel(person.until)}</small>}
                  </div>
                  {canGrant && person.admin && (
                    <Button
                      type="button"
                      className={styles.action}
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Revoke admin access for " +
                              person.email +
                              "? They will stay a member.",
                          )
                        )
                          setAccess.mutate({ organizationId, email: person.email, role: "member" });
                      }}
                    >
                      Revoke admin
                    </Button>
                  )}
                  {(canGrant || !person.admin) && (
                    <Button
                      type="button"
                      className={styles.danger}
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Remove " +
                              person.email +
                              " from " +
                              name +
                              "? Their forms will be unlinked and remain theirs.",
                          )
                        )
                          remove.mutate({ organizationId, userId: person.id });
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              ))}
            </section>
          )}
          <section id="shared-forms" className={styles.panel}>
            <h2>
              <Files />
              {canManage ? "Shared forms" : "Forms you share"} <span>{shared.length}</span>
            </h2>
            <p>
              Sharing lets admins of {name} edit, publish and archive the form, and view or export
              responses. You keep ownership.
            </p>
            {available.length ? (
              <form
                className={styles.controls}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (selected) share.mutate({ organizationId, formId: selected.id, shared: true });
                }}
              >
                <label className={styles.grow}>
                  Your forms
                  <select
                    required
                    value={selected?.id ?? ""}
                    onChange={(event) => setFormId(event.target.value)}
                  >
                    <option value="">Choose a form</option>
                    {available.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.title}
                      </option>
                    ))}
                  </select>
                </label>
                <Button type="submit" disabled={!selected || busy} className={primary}>
                  Share form
                </Button>
              </form>
            ) : (
              <p>
                No other forms available.{" "}
                <Link className={styles.action} href="/dashboard">
                  View your dashboard
                </Link>
              </p>
            )}
            {shared.map((form) => (
              <div key={form.id} className={styles.item}>
                <div className={styles.identity}>
                  <strong>{form.title}</strong>
                  <small>
                    {form.owner} · {form.archived ? "Archived" : form.status}
                  </small>
                </div>
                <Link className={styles.action} href={"/dashboard/forms/" + form.id + "/edit"}>
                  {form.reviewId ? "Review draft" : "Edit"}
                </Link>
                <Link className={styles.action} href={"/dashboard/forms/" + form.id + "/responses"}>
                  Responses
                </Link>
                <Button
                  type="button"
                  className={styles.danger}
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Stop sharing “" +
                          form.title +
                          "” with " +
                          name +
                          "? Separate collaborator access will stay in place.",
                      )
                    )
                      share.mutate({ organizationId, formId: form.id, shared: false });
                  }}
                >
                  Stop sharing
                </Button>
                {approvalRequired && !form.archived && form.status !== "published" && (
                  <div className={styles.review}>
                    {form.reviewId ? (
                      <>
                        <span className={styles.badge}>Awaiting approval</span>
                        {form.requestedAt && <small>Requested {dateLabel(form.requestedAt)}</small>}
                        {form.ownerId === viewerId ? (
                          <Button
                            type="button"
                            disabled={busy}
                            className="console-button"
                            onClick={() =>
                              review.mutate({
                                organizationId,
                                formId: form.id,
                                action: "withdraw",
                                reviewId: form.reviewId!,
                              })
                            }
                          >
                            Withdraw request
                          </Button>
                        ) : (
                          canManage && (
                            <>
                              <Button
                                type="button"
                                className={primary}
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    window.confirm("Approve and publish “" + form.title + "” now?")
                                  )
                                    review.mutate({
                                      organizationId,
                                      formId: form.id,
                                      action: "approve",
                                      reviewId: form.reviewId!,
                                    });
                                }}
                              >
                                Approve and publish
                              </Button>
                              <Button
                                type="button"
                                className="console-button"
                                disabled={busy}
                                onClick={() => {
                                  const feedback = window
                                    .prompt("What should the owner change? (up to 500 characters)")
                                    ?.trim();
                                  if (feedback)
                                    review.mutate({
                                      organizationId,
                                      formId: form.id,
                                      action: "return",
                                      reviewId: form.reviewId!,
                                      feedback,
                                    });
                                }}
                              >
                                Request changes
                              </Button>
                            </>
                          )
                        )}
                      </>
                    ) : (
                      <>
                        {form.feedback && <p>Changes requested · {form.feedback}</p>}
                        {form.ownerId === viewerId && !canManage && (
                          <Button
                            type="button"
                            className={primary}
                            disabled={busy}
                            onClick={() =>
                              review.mutate({ organizationId, formId: form.id, action: "request" })
                            }
                          >
                            {form.feedback ? "Resubmit for approval" : "Request approval"}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        </div>
        {canManage && (
          <aside className={styles.panel}>
            <h2>
              <Clock3 />
              Access history
            </h2>
            <ol className={styles.history}>
              {history.map((event) => (
                <li key={event.id}>
                  <strong>{event.description}</strong>
                  <small>
                    {event.actor ?? "Former user"} · {dateLabel(event.createdAt)}
                  </small>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </>
  );
}

type Brand = { logo: string; primary: string; page: string };
function Branding({
  organizationId,
  name,
  initial,
  reload,
}: {
  organizationId: string;
  name: string;
  initial: Brand | null;
  reload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Brand>(
    initial ?? { logo: "", primary: "#36591e", page: "#f3f6f0" },
  );
  const [reading, setReading] = useState(false);
  const save = trpc.organization.branding.useMutation({
    onError,
    onSuccess: async (_, input) => {
      await reload();
      toast.success(
        input.branding ? "Branding applied to shared forms" : "Original designs restored",
      );
    },
  });
  const upload = (file?: File) => {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) ||
      file.size > 320 * 1024
    ) {
      toast.error("Choose a PNG, JPEG, WebP or GIF up to 320 KB.");
      return;
    }
    const reader = new FileReader();
    setReading(true);
    reader.onerror = () => toast.error("Couldn’t open that image.");
    reader.onloadend = () => setReading(false);
    reader.onload = () => setDraft((d) => ({ ...d, logo: String(reader.result) }));
    reader.readAsDataURL(file);
  };
  return (
    <details className={styles.brand}>
      <summary>
        Organization branding <span className={styles.badge}>{initial ? "Active" : "Off"}</span>
      </summary>
      <p>
        Apply your logo and colors to all shared forms, including live ones. Turning branding off
        restores their individual designs.
      </p>
      <div className={styles.controls}>
        <label className={styles.grow}>
          Logo · up to 320 KB
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <label>
          Button color
          <input
            type="color"
            value={draft.primary}
            onChange={(e) => setDraft({ ...draft, primary: e.target.value })}
          />
        </label>
        <label>
          Page color
          <input
            type="color"
            value={draft.page}
            onChange={(e) => setDraft({ ...draft, page: e.target.value })}
          />
        </label>
      </div>
      <div className={styles.sample} style={{ background: draft.page }}>
        <div>
          {draft.logo && <img src={draft.logo} alt="Organization logo" />}
          <strong>{name}</strong>
          <span style={{ background: draft.primary }} />
        </div>
      </div>
      <div className={styles.controls}>
        <Button
          type="button"
          className={primary}
          disabled={reading || save.isPending}
          onClick={() => save.mutate({ organizationId, branding: draft })}
        >
          Apply branding
        </Button>
        {draft.logo && (
          <Button
            type="button"
            className={styles.action}
            onClick={() => setDraft({ ...draft, logo: "" })}
          >
            Remove logo
          </Button>
        )}
        {initial && (
          <Button
            type="button"
            disabled={save.isPending}
            className={styles.danger}
            onClick={() => save.mutate({ organizationId, branding: null })}
          >
            Turn off branding
          </Button>
        )}
      </div>
    </details>
  );
}
