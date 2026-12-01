import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/server";
import { AccountBrand } from "@/components/account/account-brand";
import { TaskCommentForm, TaskEditor } from "@/components/planning/task-editor";
import { readEvents } from "@/modules/planning/events";
import { getTask, listTasks, listTaskComments, taskCoOwners, TaskError } from "@/modules/planning/tasks";
import { taskPriorities, taskStatuses } from "@/modules/planning/tasks-schema";
import { getMyWedding } from "@/modules/weddings/service";
import "@/components/account/account.css";
import "@/components/planning/tasks.css";

const requestTime = () => Date.now();

export const metadata = { title: "Task Planner — Make My Marriage", robots: { index: false, follow: false } };
type Props = { params: Promise<{ weddingId: string }>; searchParams: Promise<{ [key: string]: string | string[] | undefined }> };
export default async function TasksPage({ params, searchParams }: Props) {
  const session = await getSession(await headers());
  if (!session) redirect("/login");
  const { weddingId } = await params;
  const actor = session.user.id;
  const wedding = await getMyWedding(weddingId, actor);
  if (wedding?.myRole !== "admin") notFound();
  const base = "/weddings/" + wedding.id + "/tasks";
  const query = await searchParams;
  const edit = typeof query.edit === "string" ? query.edit : undefined;
  const taskId = edit && edit !== "new" ? edit : undefined;
  const [events, owners, tasks, task, comments] = await Promise.all([
    readEvents(wedding.id, actor), taskCoOwners(wedding.id, actor),
    edit ? [] : listTasks(wedding.id, actor),
    taskId ? getTask(wedding.id, actor, taskId) : undefined,
    taskId ? listTaskComments(wedding.id, actor, taskId) : [],
  ]).catch(error => {
    if (error instanceof TaskError && error.status === 404) notFound();
    throw error;
  });
  const ceremonies = events.map(({ id, name }) => ({ id, name }));
  const eventFilter = typeof query.event === "string" &&
    (query.event === "general" || ceremonies.some(ceremony => ceremony.id === query.event)) ? query.event : "";
  const assigneeFilter = typeof query.assignee === "string" &&
    (query.assignee === "unassigned" || owners.some(owner => owner.id === query.assignee)) ? query.assignee : "";
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: wedding.timezone });
  const visible = tasks.filter(task => (!eventFilter || (task.eventId ?? "general") === eventFilter)
    && (!assigneeFilter || (assigneeFilter === "unassigned" ? !task.assigneeMemberIds.length : task.assigneeMemberIds.includes(assigneeFilter))));
  const now = requestTime();
  return <div className="account-app"><header className="account-header"><AccountBrand /></header>
    <main className="weddings-main tasks-main">
      <Link className="account-text-link" href={edit ? base : "/weddings/" + wedding.id}>← {edit ? "Task Planner" : "Wedding dashboard"}</Link>
      <div className="tasks-heading"><div><h1>{task ? task.title : edit ? "Create task" : "Task Planner"}</h1>
        <p>{wedding.title || wedding.brideName + " & " + wedding.groomName}</p></div>
        {!edit && <div className="task-form-actions">
          <Link className="account-button subtle" href={"/weddings/" + wedding.id + "/task-templates"}>Task Templates</Link>
          <Link className="account-button" href={base + "?edit=new"}>+ Create task</Link>
        </div>}</div>
      {edit ? <div className="task-detail-grid">
        <TaskEditor key={task ? task.id + ":" + task.version : "new"} base={base} task={task} timezone={wedding.timezone} ceremonies={ceremonies} owners={owners} />
        {task && <section className="wedding-setup-card task-comments"><h2>Comments</h2>
          {comments.length ? <ol>{comments.map(comment => <li key={comment.id}><strong>{comment.author}</strong>
            <time dateTime={comment.createdAt}>{date.format(new Date(comment.createdAt))}</time><p>{comment.body}</p>
          </li>)}</ol> : <p>No comments yet.</p>}
          <TaskCommentForm base={base} taskId={task.id} /></section>}
      </div> : <>
        <form action={base} className="task-filters">
          <label>Ceremony<select name="event" defaultValue={eventFilter}><option value="">All ceremonies</option>
            <option value="general">Wedding-wide</option>{ceremonies.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select></label>
          <label>Assignee<select name="assignee" defaultValue={assigneeFilter}><option value="">Everyone</option>
            <option value="unassigned">Unassigned</option>{owners.map(owner => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select></label>
          <button className="account-button subtle">Apply filters</button>
          {(eventFilter || assigneeFilter) && <Link className="account-text-link" href={base}>Clear filters</Link>}
        </form>
        <p className="task-progress">{tasks.filter(task => task.status === "completed").length} of {tasks.length} tasks done</p>
        <div className="task-board">{Object.entries(taskStatuses).map(([status, label]) => {
          const column = visible.filter(task => task.status === status);
          return <section className="task-column" key={status}><h2>{label} <span>{column.length}</span></h2>
            {column.length === 0 && <p>No tasks</p>}
            {column.map(task => <article key={task.id}>
              <div className="task-card-meta"><small>{ceremonies.find(event => event.id === task.eventId)?.name || "Wedding-wide"}</small>
                <small>{taskPriorities[task.priority]} priority</small></div>
              <h3><Link href={base + "?edit=" + task.id}>{task.title}</Link></h3>
              <p>{owners.filter(owner => task.assigneeMemberIds.includes(owner.id)).map(owner => owner.name).join(", ") || "Unassigned"}</p>
              {task.dueAt && <time dateTime={task.dueAt}>
                {task.status !== "completed" && Date.parse(task.dueAt) < now && <strong>Overdue · </strong>}{date.format(new Date(task.dueAt))}
              </time>}
            </article>)}</section>;
        })}</div>
      </>}
    </main></div>;
}
