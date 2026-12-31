"use client";

import { useState } from "react";
import Link from "next/link";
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
  const [selection, select] = useState("");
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
  const busy = setAccess.isPending || remove.isPending || share.isPending;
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
  const { canGrant, canManage, people, available, shared, history } = details.data;
  const selected = available.find((f) => f.id === formId);
  const admin = canGrant && role === "admin";
  return (
    <div className={styles.columns}>
      <div className={styles.stack}>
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
                          "Revoke admin access for " + person.email + "? They will stay a member.",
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
        <section className={styles.panel}>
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
                Edit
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
  );
}
