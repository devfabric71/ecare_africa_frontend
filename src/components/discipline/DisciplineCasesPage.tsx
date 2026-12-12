import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { DodLayout } from "@/components/layout/DodLayout";
import { DosLayout } from "@/components/layout/DosLayout";
import { PatronLayout } from "@/components/layout/PatronLayout";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatCard } from "@/components/ui-kit/StatCard";
import {
  createDisciplineCase,
  getDisciplineCase,
  getDisciplineSummary,
  listDisciplineCases,
  notifyDisciplineParents,
  reopenDisciplineCase,
  resolveDisciplineCase,
  searchDisciplineStudents,
  type DisciplineCapabilities,
  type DisciplineCase,
  type DisciplineCaseDetail,
  type DisciplineStatus,
  type DisciplineStudent,
  type DisciplineSummary,
} from "@/lib/disciplineApi";
import { studentIdNumber } from "@/lib/studentIdentity";
import { cn } from "@/lib/utils";

export type DisciplineVariant = "teacher" | "patron" | "dos" | "dod" | "admin";

const TITLE = "Discipline Cases";
const SUBTITLE: Record<DisciplineVariant, string> = {
  teacher: "Report a student discipline case to the school administration.",
  patron: "Report and follow student discipline cases.",
  dos: "Review, solve and send discipline cases to parents.",
  dod: "Review, solve and send discipline cases to parents.",
  admin: "Review, solve and send discipline cases to parents.",
};

const errorMessage = (err: unknown, fallback = "Something went wrong") => {
  const e = err as { message?: string; details?: string[] };
  return e?.details?.length ? e.details.join(", ") : (e?.message ?? fallback);
};

const formatDate = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "—";

const formatRole = (role: string) =>
  role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const smsSegments = (length: number) => (length <= 160 ? 1 : Math.ceil(length / 153));

const inputClass =
  "w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const outlineButton =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50";

function Layout({ variant, children }: { variant: DisciplineVariant; children: ReactNode }) {
  const props = { title: TITLE, subtitle: SUBTITLE[variant], children };
  switch (variant) {
    case "teacher":
      return <TeacherLayout {...props} />;
    case "patron":
      return <PatronLayout {...props} />;
    case "dos":
      return <DosLayout {...props} />;
    case "dod":
      return <DodLayout {...props} />;
    default:
      return <AppLayout {...props} />;
  }
}

function StatusPill({ status }: { status: DisciplineStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        status === "open" ? "bg-amber-100 text-amber-700" : "bg-success/15 text-success",
      )}
    >
      {status === "open" ? "Open" : "Solved"}
    </span>
  );
}

const TABS: { key: DisciplineStatus | "all"; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "resolved", label: "Solved" },
  { key: "all", label: "All" },
];

export function DisciplineCasesPage({ variant }: { variant: DisciplineVariant }) {
  const [tab, setTab] = useState<DisciplineStatus | "all">("open");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [cases, setCases] = useState<DisciplineCase[]>([]);
  const [summary, setSummary] = useState<DisciplineSummary | null>(null);
  const [capabilities, setCapabilities] = useState<DisciplineCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, stats] = await Promise.all([
        listDisciplineCases({
          status: tab === "all" ? undefined : tab,
          search: debouncedSearch || undefined,
        }),
        getDisciplineSummary(),
      ]);
      setCases(list.cases);
      setCapabilities(list.capabilities);
      setSummary(stats);
    } catch (err) {
      toast.error(errorMessage(err, "Could not load discipline cases"));
    } finally {
      setLoading(false);
    }
  }, [tab, debouncedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const ownScope = capabilities?.scope === "own";
  const closeDetail = useCallback(() => setSelectedId(null), []);
  const refresh = useCallback(() => void load(), [load]);

  return (
    <Layout variant={variant}>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <StatCard
          label={ownScope ? "My open cases" : "Open cases"}
          value={summary?.open ?? "—"}
          tone="warning"
          icon={<ShieldAlert className="h-5 w-5" />}
        />
        <StatCard
          label={ownScope ? "My solved cases" : "Solved cases"}
          value={summary?.resolved ?? "—"}
          tone="success"
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label={ownScope ? "Cases I reported" : "All cases"}
          value={summary?.total ?? "—"}
          tone="secondary"
        />
      </div>

      {ownScope && (
        <p className="mb-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Cases you report go to the Director of Discipline, Director of Studies, patron/matron and
          school administration. You can follow the status of the cases you reported here.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                tab === t.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student or case title…"
            className={cn(inputClass, "h-10 pl-9")}
          />
        </div>
        <button onClick={() => setReportOpen(true)} className={cn(primaryButton, "h-10")}>
          <Plus className="h-4 w-4" /> Report case
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Case</th>
              <th className="px-4 py-3">Reported by</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            ) : cases.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  No discipline cases found.
                </td>
              </tr>
            ) : (
              cases.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className="cursor-pointer border-t border-border hover:bg-muted/30"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium">{c.student.full_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.student.section_name ?? "No class"} · ID {studentIdNumber(c.student)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{c.title}</div>
                    <div className="line-clamp-1 max-w-sm text-xs text-muted-foreground">
                      {c.description}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{c.reported_by.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatRole(c.reported_by.role)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate(c.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <StatusPill status={c.status} />
                      {c.parent_notified_at && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <MessageSquare className="h-3 w-3" /> Parent informed
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReportCaseDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        onCreated={() => {
          setReportOpen(false);
          void load();
        }}
      />
      <CaseDetailSheet caseId={selectedId} onClose={closeDetail} onChanged={refresh} />
    </Layout>
  );
}

// ─── Student picker ─────────────────────────────────────────────────────────

function StudentPicker({
  value,
  onChange,
}: {
  value: DisciplineStudent | null;
  onChange: (s: DisciplineStudent | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DisciplineStudent[]>([]);
  const [searching, setSearching] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const id = ++requestId.current;
    const t = window.setTimeout(async () => {
      setSearching(true);
      try {
        const rows = await searchDisciplineStudents(q);
        if (id === requestId.current) setResults(rows);
      } catch (err) {
        if (id === requestId.current) toast.error(errorMessage(err, "Student search failed"));
      } finally {
        if (id === requestId.current) setSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [query]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2">
        <div>
          <div className="text-sm font-medium">{value.full_name}</div>
          <div className="text-xs text-muted-foreground">
            {value.section_name ?? "No class"} · ID {studentIdNumber(value)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="rounded-md p-1 hover:bg-muted"
          aria-label="Change student"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type a student name or ID number…"
          className={cn(inputClass, "h-10 pl-9")}
        />
        {searching && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>
      {query.trim().length >= 2 && (
        <div className="mt-2 max-h-60 overflow-y-auto rounded-lg border border-border">
          {results.length === 0 && !searching ? (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">
              No students match “{query.trim()}”.
            </div>
          ) : (
            results.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChange(s)}
                className="flex w-full items-center justify-between border-b border-border px-3 py-2 text-left last:border-b-0 hover:bg-muted/50"
              >
                <span className="text-sm font-medium">{s.full_name}</span>
                <span className="text-xs text-muted-foreground">
                  {s.section_name ?? "No class"} · ID {studentIdNumber(s)}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ─── Report dialog ──────────────────────────────────────────────────────────

function ReportCaseDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [student, setStudent] = useState<DisciplineStudent | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setStudent(null);
      setTitle("");
      setDescription("");
    }
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return toast.error("Select a student");
    if (title.trim().length < 3) return toast.error("Enter a case title (at least 3 characters)");
    if (description.trim().length < 5) return toast.error("Describe what happened");
    setSaving(true);
    try {
      await createDisciplineCase({
        student_id: student.id,
        title: title.trim(),
        description: description.trim(),
      });
      toast.success("Discipline case submitted to the administration");
      onCreated();
    } catch (err) {
      toast.error(errorMessage(err, "Could not submit the case"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Report a discipline case</DialogTitle>
          <DialogDescription>
            The case will be sent to the DOD, DOS, patron/matron and school administration.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Student</label>
            <StudentPicker value={student} onChange={setStudent} />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium" htmlFor="discipline-title">
              Case title
            </label>
            <input
              id="discipline-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              placeholder="e.g. Fighting during break time"
              className={cn(inputClass, "h-10")}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium" htmlFor="discipline-description">
              Description
            </label>
            <textarea
              id="discipline-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={5000}
              rows={5}
              placeholder="What happened, when and where?"
              className={cn(inputClass, "py-2")}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onOpenChange(false)} className={outlineButton}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryButton}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Submit case
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Case detail ────────────────────────────────────────────────────────────

function CaseDetailSheet({
  caseId,
  onClose,
  onChanged,
}: {
  caseId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<DisciplineCaseDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [resolveNote, setResolveNote] = useState("");
  const [resolving, setResolving] = useState(false);
  const [showResolve, setShowResolve] = useState(false);
  const [selectedParents, setSelectedParents] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(
    async (id: string) => {
      setLoading(true);
      try {
        const data = await getDisciplineCase(id);
        setDetail(data);
        // Parents are selected automatically; staff can untick any of them.
        setSelectedParents((data.parents ?? []).filter((p) => p.phone).map((p) => p.id));
        setMessage(data.default_parent_message ?? "");
      } catch (err) {
        toast.error(errorMessage(err, "Could not load the case"));
        onClose();
      } finally {
        setLoading(false);
      }
    },
    [onClose],
  );

  useEffect(() => {
    setDetail(null);
    setShowResolve(false);
    setResolveNote("");
    if (caseId) void load(caseId);
  }, [caseId, load]);

  const caps = detail?.capabilities;
  const parents = useMemo(() => detail?.parents ?? [], [detail]);
  const reachable = useMemo(() => parents.filter((p) => p.phone), [parents]);

  const toggleParent = (id: string, checked: boolean) =>
    setSelectedParents((prev) =>
      checked ? [...new Set([...prev, id])] : prev.filter((p) => p !== id),
    );

  const resolve = async () => {
    if (!detail) return;
    setResolving(true);
    try {
      await resolveDisciplineCase(detail.id, resolveNote.trim() || undefined);
      toast.success("Case marked as solved");
      onChanged();
      await load(detail.id);
      setShowResolve(false);
    } catch (err) {
      toast.error(errorMessage(err, "Could not mark the case as solved"));
    } finally {
      setResolving(false);
    }
  };

  const reopen = async () => {
    if (!detail || !window.confirm("Reopen this case?")) return;
    try {
      await reopenDisciplineCase(detail.id);
      toast.success("Case reopened");
      onChanged();
      await load(detail.id);
    } catch (err) {
      toast.error(errorMessage(err, "Could not reopen the case"));
    }
  };

  const send = async () => {
    if (!detail) return;
    if (!selectedParents.length) return toast.error("Select at least one parent");
    if (message.trim().length < 10) return toast.error("The message is too short");
    setSending(true);
    try {
      const result = await notifyDisciplineParents(detail.id, {
        parent_ids: selectedParents,
        message: message.trim(),
      });
      if (result.failed === 0)
        toast.success(`SMS sent to ${result.sent} parent${result.sent === 1 ? "" : "s"}`);
      else if (result.sent === 0)
        toast.error(
          `SMS failed: ${result.results.map((r) => `${r.name} (${r.error ?? "error"})`).join(", ")}`,
        );
      else
        toast.warning(
          `Sent to ${result.sent}, failed for ${result.results
            .filter((r) => r.status === "failed")
            .map((r) => r.name)
            .join(", ")}`,
        );
      onChanged();
      await load(detail.id);
    } catch (err) {
      toast.error(errorMessage(err, "Could not send the SMS"));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet open={Boolean(caseId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{detail?.title ?? "Discipline case"}</SheetTitle>
          <SheetDescription>
            {detail
              ? `${detail.student.full_name} · ${detail.student.section_name ?? "No class"}`
              : "Loading…"}
          </SheetDescription>
        </SheetHeader>

        {loading && !detail ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : detail ? (
          <div className="mt-6 space-y-6">
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <StatusPill status={detail.status} />
                <span className="text-xs text-muted-foreground">
                  Reported {formatDate(detail.created_at)}
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Student ID</dt>
                  <dd className="font-medium">{studentIdNumber(detail.student)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Reported by</dt>
                  <dd className="font-medium">
                    {detail.reported_by.name}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({formatRole(detail.reported_by.role)})
                    </span>
                  </dd>
                </div>
              </dl>
              <div>
                <div className="mb-1 text-xs text-muted-foreground">Description</div>
                <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-sm">
                  {detail.description}
                </p>
              </div>
              {detail.status === "resolved" && (
                <div className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
                  <div className="font-medium">
                    Solved by {detail.resolved_by?.name ?? "—"} · {formatDate(detail.resolved_at)}
                  </div>
                  {detail.resolution_note && (
                    <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                      {detail.resolution_note}
                    </p>
                  )}
                </div>
              )}
            </section>

            {caps?.can_resolve && (
              <section className="border-t border-border pt-5">
                {detail.status === "open" ? (
                  showResolve ? (
                    <div className="space-y-2">
                      <label className="block text-sm font-medium" htmlFor="discipline-resolution">
                        Resolution note (optional)
                      </label>
                      <textarea
                        id="discipline-resolution"
                        value={resolveNote}
                        onChange={(e) => setResolveNote(e.target.value)}
                        maxLength={2000}
                        rows={3}
                        placeholder="How was the case handled?"
                        className={cn(inputClass, "py-2")}
                      />
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setShowResolve(false)} className={outlineButton}>
                          Cancel
                        </button>
                        <button
                          onClick={() => void resolve()}
                          disabled={resolving}
                          className={primaryButton}
                        >
                          {resolving && <Loader2 className="h-4 w-4 animate-spin" />} Confirm solved
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={() => setShowResolve(true)} className={primaryButton}>
                      <CheckCircle2 className="h-4 w-4" /> Mark as solved
                    </button>
                  )
                ) : (
                  <button onClick={() => void reopen()} className={outlineButton}>
                    <RotateCcw className="h-4 w-4" /> Reopen case
                  </button>
                )}
              </section>
            )}

            {caps?.can_notify_parent && (
              <section className="space-y-3 border-t border-border pt-5">
                <h3 className="flex items-center gap-2 font-semibold">
                  <MessageSquare className="h-4 w-4" /> Send to parent by SMS
                </h3>
                {parents.length === 0 ? (
                  <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                    No parent or guardian is linked to this student. Link a parent on the student's
                    profile first.
                  </p>
                ) : (
                  <>
                    <div className="space-y-2">
                      {parents.map((p) => (
                        <label
                          key={p.id}
                          className={cn(
                            "flex items-center gap-3 rounded-lg border border-border px-3 py-2",
                            !p.phone && "opacity-60",
                          )}
                        >
                          <Checkbox
                            checked={selectedParents.includes(p.id)}
                            disabled={!p.phone}
                            onCheckedChange={(checked) => toggleParent(p.id, checked === true)}
                          />
                          <div className="flex-1 text-sm">
                            <div className="font-medium">
                              {p.full_name}
                              {p.is_primary && (
                                <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">
                                  Primary
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {p.relationship} · {p.phone ?? "No phone number"}
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium" htmlFor="discipline-sms">
                        Message
                      </label>
                      <textarea
                        id="discipline-sms"
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        maxLength={480}
                        rows={5}
                        className={cn(inputClass, "py-2")}
                      />
                      <div className="mt-1 text-xs text-muted-foreground">
                        {message.length}/480 characters · about {smsSegments(message.length)} SMS
                        per parent
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        onClick={() => void send()}
                        disabled={sending || !selectedParents.length || reachable.length === 0}
                        className={primaryButton}
                      >
                        {sending && <Loader2 className="h-4 w-4 animate-spin" />}
                        Send SMS to {selectedParents.length} parent
                        {selectedParents.length === 1 ? "" : "s"}
                      </button>
                    </div>
                  </>
                )}

                {(detail.notifications?.length ?? 0) > 0 && (
                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                      SMS history
                    </div>
                    <ul className="space-y-2">
                      {detail.notifications!.map((n) => (
                        <li key={n.id} className="rounded-lg border border-border p-3 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {n.parent_name} · {n.phone}
                            </span>
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                n.status === "queued" ? "text-success" : "text-destructive",
                              )}
                            >
                              {n.status === "queued" ? "Sent" : "Failed"}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            By {n.sent_by} · {formatDate(n.created_at)}
                            {n.error ? ` · ${n.error}` : ""}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
