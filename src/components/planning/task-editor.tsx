"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/use-hydrated";
import { localMinute, toInstant } from "@/modules/planning/events-schema";
import { taskStatuses, taskPriorities, type Task } from "@/modules/planning/tasks-schema";

type Choice = { id: string; name: string };
type Props = { base: string; task?: Task; timezone: string; ceremonies: Choice[]; owners: Choice[] };
async function submitJson(path: string, method: string, input: unknown) {
  const response = await fetch("/api/v1" + path, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "The task could not be saved.");
  return result.data as { id: string };
}
export function TaskEditor({ base, task, timezone, ceremonies, owners }: Props) {
  const router = useRouter();
  const ready = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initialDue = task?.dueAt ? localMinute(task.dueAt, timezone) : "";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    const local = value("dueAt");
    const dueAt = local === initialDue ? task?.dueAt ?? null : local ? toInstant(local, timezone) : null;
    if (local && !dueAt) { setError("Choose a valid deadline in the wedding timezone."); return; }
    setBusy(true); setError("");
    try {
      const result = await submitJson(base + (task ? "/" + task.id : ""), task ? "PATCH" : "POST", {
        title: value("title"), description: value("description"), eventId: value("eventId") || null,
        dueAt, priority: value("priority"), status: value("status"),
        assigneeMemberIds: form.getAll("assignee"), expectedVersion: task?.version,
      });
      router.replace(base + "?edit=" + result.id);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The task could not be saved.");
      setBusy(false);
    }
  }
  return <form className="credentials-form wedding-setup-card task-form" method="post" onSubmit={save}>
    <fieldset disabled={!ready || busy}>
      <label>Task title<input name="title" defaultValue={task?.title} maxLength={160} required /></label>
      <label>Description<textarea name="description" defaultValue={task?.description} maxLength={2000} rows={4} /></label>
      <label>Related ceremony<select name="eventId" defaultValue={task?.eventId ?? ""}><option value="">Wedding-wide</option>
        {ceremonies.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
      </select></label>
      <div className="task-form-row">
        <label>Status<select name="status" defaultValue={task?.status ?? "todo"}>
          {Object.entries(taskStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Priority<select name="priority" defaultValue={task?.priority ?? "medium"}>
          {Object.entries(taskPriorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      <label>Deadline · {timezone}<input name="dueAt" type="datetime-local" defaultValue={initialDue} /></label>
      <fieldset className="task-assignees"><legend>Assignees</legend>{owners.map(owner => <label key={owner.id}>
        <input type="checkbox" name="assignee" value={owner.id} defaultChecked={task?.assigneeMemberIds.includes(owner.id)} />{owner.name}
      </label>)}</fieldset>
      {error && <p className="account-error" role="alert">{error}</p>}
      <div className="task-form-actions"><Link className="account-text-link" href={base}>Back to tasks</Link>
        <button className="account-button">{busy ? "Saving…" : "Save task"}</button></div>
    </fieldset>
  </form>;
}
export function TaskCommentForm({ base, taskId }: { base: string; taskId: string }) {
  const router = useRouter();
  const ready = useHydrated();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function post(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    const form = event.currentTarget;
    const body = new FormData(form).get("body");
    setError(""); setBusy(true);
    try {
      await submitJson(base + "/" + taskId + "/comments", "POST", { body });
      form.reset(); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "The comment could not be posted."); }
    finally { setBusy(false); }
  }
  return <form className="credentials-form task-form" method="post" onSubmit={post}><fieldset disabled={!ready || busy}>
    <label>Add a comment<textarea name="body" maxLength={2000} rows={3} required /></label>
    {error && <p className="account-error" role="alert">{error}</p>}
    <button className="account-button">{busy ? "Posting…" : "Post comment"}</button>
  </fieldset></form>;
}
