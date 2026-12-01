import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountBrand } from "@/components/account/account-brand";
import { TaskTemplateLibrary } from "@/components/planning/task-template-library";
import { getSession } from "@/lib/auth/server";
import { getMyWedding } from "@/modules/weddings/service";
import { readEvents } from "@/modules/planning/events";
import { listTaskTemplates } from "@/modules/planning/task-templates";
import "@/components/account/account.css";
import "@/components/planning/tasks.css";
import "@/components/planning/task-templates.css";

export const metadata = { title: "Task Templates — Make My Marriage", robots: { index: false, follow: false } };

export default async function TaskTemplatesPage({ params }: { params: Promise<{ weddingId: string }> }) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const actor = session.user.id;
  const wedding = await getMyWedding(weddingId, actor);
  if (wedding?.myRole !== "admin") notFound();
  const [templates, events] = await Promise.all([listTaskTemplates(wedding.id, actor), readEvents(wedding.id, actor)]);
  const ceremonies = events.filter(event => event.status !== "cancelled").map(({ id, name }) => ({ id, name }));
  const base = "/weddings/" + wedding.id;
  return <div className="account-app">
    <header className="account-header"><AccountBrand /></header>
    <main className="weddings-main tasks-main template-main">
      <Link className="account-text-link" href={base + "/tasks"}>← Task Planner</Link>
      <div className="template-heading"><h1>Task Templates</h1>
        <p>Choose a checklist, customize its tasks, and add them to a ceremony.</p></div>
      <TaskTemplateLibrary base={base} templates={templates} ceremonies={ceremonies} />
    </main>
  </div>;
}
