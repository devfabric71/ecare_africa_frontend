import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { apiRequest } from "@/lib/api";
import { teacherRouteGuard } from "@/lib/schoolAuth";

export const Route = createFileRoute("/teacher/assignments")({
  beforeLoad: ({ location }) => teacherRouteGuard(location),
  component: AssignmentsPage,
});

type Target = { section_id: string; section_name: string; subject_id: string; subject_name: string };
type Assignment = {
  id: string;
  section_name: string;
  subject_name: string;
  title: string;
  description: string | null;
  due_date: string;
};

const EMPTY = { target: "", title: "", description: "", due_date: "" };
const message = (err: unknown) => (err as { message?: string })?.message ?? "Something went wrong";

function AssignmentsPage() {
  const [targets, setTargets] = useState<Target[]>([]);
  const [items, setItems] = useState<Assignment[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [t, a] = await Promise.all([
      apiRequest<Target[]>("/assignments/targets", { auth: "school" }),
      apiRequest<Assignment[]>("/assignments", { auth: "school" }),
    ]);
    setTargets(t);
    setItems(a);
  }, []);

  useEffect(() => {
    void load().catch((e) => toast.error(message(e)));
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const [section_id, subject_id] = form.target.split(":");
    setSaving(true);
    try {
      await apiRequest("/assignments", {
        auth: "school",
        method: "POST",
        body: JSON.stringify({
          section_id,
          subject_id,
          title: form.title,
          description: form.description || undefined,
          due_date: form.due_date,
        }),
      });
      setForm(EMPTY);
      toast.success("Assignment posted. Parents have been notified.");
      await load();
    } catch (err) {
      toast.error(message(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this assignment?")) return;
    try {
      await apiRequest(`/assignments/${id}`, { auth: "school", method: "DELETE" });
      await load();
    } catch (err) {
      toast.error(message(err));
    }
  };

  const input = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm";

  return (
    <TeacherLayout title="Assignments" subtitle="Set work for your classes; parents see it in the app">
      <form onSubmit={(e) => void submit(e)} className="rounded-xl border border-border bg-card p-4 grid gap-3 md:grid-cols-3 mb-4">
        <select required className={input} value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
          <option value="">Class and subject</option>
          {targets.map((t) => (
            <option key={`${t.section_id}:${t.subject_id}`} value={`${t.section_id}:${t.subject_id}`}>
              {t.section_name} · {t.subject_name}
            </option>
          ))}
        </select>
        <input required maxLength={200} className={input} placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input required type="date" aria-label="Due date" className={input} value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
        <textarea maxLength={4000} rows={3} className={`${input} md:col-span-3`} placeholder="Instructions (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button disabled={saving} className="justify-self-start h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
          {saving ? "Posting..." : "Post assignment"}
        </button>
      </form>

      <div className="rounded-xl border border-border bg-card divide-y divide-border">
        {items.length === 0 && <p className="p-4 text-sm text-muted-foreground">No assignments yet.</p>}
        {items.map((a) => (
          <div key={a.id} className="p-4 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">{a.title}</p>
              <p className="text-xs text-muted-foreground">{a.section_name} · {a.subject_name} · due {a.due_date}</p>
              {a.description && <p className="text-sm mt-1 whitespace-pre-wrap">{a.description}</p>}
            </div>
            <button onClick={() => void remove(a.id)} aria-label="Delete" className="rounded-md border border-border p-2 hover:bg-muted">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </TeacherLayout>
  );
}
