"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TaskTemplate } from "@/modules/planning/task-template-schema";

type Ceremony = { id: string; name: string };
const subscribe = () => () => {};
async function submit(path: string, body: unknown) {
  const response = await fetch("/api/v1" + path, {
    method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "The template could not be saved.");
  return result.data as { createdTaskIds?: string[] };
}

export function TaskTemplateLibrary({ base, templates, ceremonies }: {
  base: string; templates: TaskTemplate[]; ceremonies: Ceremony[];
}) {
  const router = useRouter();
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [filter, setFilter] = useState("");
  const [preview, setPreview] = useState<TaskTemplate | null>(null);
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ message: string; eventId?: string }>();
  const formHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { formHeading.current?.focus(); }, [custom, preview]);
  const groups = [...new Set(templates.map(template => template.eventType))];
  const templatePath = base + "/task-templates";

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || !ready || busy) return;
    const form = new FormData(event.currentTarget);
    const eventId = String(form.get("eventId"));
    const items = form.getAll("items").map(key => ({ key, title: String(form.get("title-" + key)) }));
    if (!items.length) { setError("Select at least one task to add."); return; }
    setBusy(true); setError(""); setNotice(undefined);
    try {
      const result = await submit(templatePath + "/" + preview.id + "/apply", { eventId, dueDateBasis: "eventStart", items });
      const count = result.createdTaskIds?.length ?? 0;
      setNotice({ message: count ? `${count} ${count === 1 ? "task added" : "tasks added"} to the ceremony.` :
        "These tasks have already been added to this ceremony.", eventId });
      setPreview(null);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not add these tasks."); }
    finally { setBusy(false); }
  }

  async function saveCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    const form = new FormData(event.currentTarget);
    const items = String(form.get("items")).split(/\r?\n/).map(title => title.trim()).filter(Boolean)
      .map(title => ({ title, priority: "medium", relativeDueDays: -7 }));
    setBusy(true); setError(""); setNotice(undefined);
    try {
      await submit(templatePath, { name: form.get("name"), eventType: form.get("eventType"), items });
      setCustom(false); setFilter("");
      setNotice({ message: "Custom template saved." }); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save the template."); }
    finally { setBusy(false); }
  }

  return <>
    <div className="template-toolbar">
      <label>Ceremony type<select value={filter} onChange={event => setFilter(event.target.value)} disabled={!ready}>
        <option value="">All ceremonies</option>
        {groups.map(group => <option key={group}>{group}</option>)}
      </select></label>
      <button type="button" className="account-button subtle" disabled={!ready || busy} onClick={() => {
        setPreview(null); setCustom(true); setError(""); setNotice(undefined);
      }}>Create custom template</button>
    </div>
    {notice && <div className="setup-info template-notice" role="status"><p>{notice.message}</p>
      {notice.eventId && <Link href={base + "/tasks?event=" + notice.eventId} className="account-text-link">View ceremony tasks →</Link>}
    </div>}
    {!ceremonies.length && <p className="template-empty">Add a ceremony to use a checklist. <Link href={base + "/events?edit=new"} className="account-text-link">Add a ceremony</Link></p>}
    {custom && <form className="credentials-form wedding-setup-card template-form" onSubmit={saveCustom} method="post">
      <h2 ref={formHeading} tabIndex={-1}>Create a custom template</h2>
      <fieldset disabled={busy || !ready}>
        <label>Template name<input name="name" required maxLength={100} /></label>
        <label>Ceremony type<input name="eventType" required maxLength={80} /></label>
        <label>Task titles, one per line<textarea name="items" required maxLength={3300} rows={5} /></label>
        <p>Templates can contain up to 20 tasks. Suggested deadlines are seven days before the ceremony.</p>
        {error && <p role="alert" className="account-error">{error}</p>}
        <div className="task-form-actions"><button className="account-button subtle" type="button" onClick={() => setCustom(false)}>Cancel</button>
          <button className="account-button" type="submit">{busy ? "Saving…" : "Save template"}</button></div>
      </fieldset>
    </form>}
    {preview && <form key={preview.id} className="credentials-form wedding-setup-card template-form" onSubmit={apply} method="post">
      <h2 ref={formHeading} tabIndex={-1}>{preview.name}</h2>
      <fieldset disabled={busy || !ready}>
        <label>Target ceremony<select name="eventId" defaultValue="" required>
          <option value="" disabled>Choose a ceremony</option>{ceremonies.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
        </select></label>
        {preview.items.map(item => <div className="template-item" key={item.key}>
          <label><input name="items" type="checkbox" value={item.key} defaultChecked />Include task</label>
          <label>Task title<input name={"title-" + item.key} defaultValue={item.title} maxLength={160} /></label>
          <small>{item.relativeDueDays === 0 ? "Due at ceremony start" :
            `Due ${Math.abs(item.relativeDueDays)} ${Math.abs(item.relativeDueDays) === 1 ? "day" : "days"} ${item.relativeDueDays < 0 ? "before" : "after"} the ceremony`}</small>
        </div>)}
        {error && <p role="alert" className="account-error">{error}</p>}
        <div className="task-form-actions"><button className="account-button subtle" type="button" onClick={() => setPreview(null)}>Close preview</button>
          <button className="account-button" type="submit" disabled={!ceremonies.length}>{busy ? "Adding…" : "Add selected tasks"}</button></div>
      </fieldset>
    </form>}
    <div className="template-grid">{templates.filter(template => !filter || template.eventType === filter).map(template =>
      <article className="wedding-setup-card template-card" key={template.id}>
        <p className="account-eyebrow">{template.eventType} · {template.items.length} {template.items.length === 1 ? "task" : "tasks"}</p>
        <h2>{template.name}</h2>
        <ul>{template.items.slice(0, 3).map(item => <li key={item.key}>{item.title}</li>)}</ul>
        <button type="button" className="account-button subtle" disabled={!ready || busy} onClick={() => {
          setCustom(false); setPreview(template); setError(""); setNotice(undefined);
        }}>Preview checklist</button>
      </article>
    )}</div>
  </>;
}
