/**
 * Finance — Scholarships
 *
 * Mark students as full or partial scholars. Partial scholarships cover a
 * percentage of each covered fee or a fixed amount per term. The server
 * deducts the covered amount from the student's fees (expected fees, balances
 * and defaulters stay correct) and adds a "Scholarship" line to new invoices.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search, Plus, GraduationCap, Pencil, CircleStop, Undo2, Download } from "lucide-react";
import { toast } from "sonner";
import { FinanceLayout, StatusPill } from "@/components/layout/FinanceLayout";
import { StatCard } from "@/components/ui-kit/StatCard";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Modal,
  TextField,
  TextAreaField,
  FormField,
  PrimaryButton,
  GhostButton,
} from "@/components/finance/ui";
import { apiRequest } from "@/lib/api";
import { exportToExcel } from "@/lib/exportExcel";
import { studentIdNumber } from "@/lib/studentIdentity";
import {
  formatRWF,
  toNum,
  listScholarships,
  getScholarshipSummary,
  createScholarship,
  updateScholarship,
  endScholarship,
  revokeScholarship,
  listFeeStructures,
  type FeeStructure,
  type Scholarship,
  type ScholarshipCoverageMode,
  type ScholarshipStatus,
  type ScholarshipSummary,
  type ScholarshipType,
} from "@/lib/financeApi";

export const Route = createFileRoute("/finance/scholarships")({ component: ScholarshipsPage });

type StudentRecord = {
  id: string;
  student_school_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  student_id_number?: string | null;
};
type AcademicYear = { id: string; name: string; is_current?: boolean };
type Term = { id: string; name: string; academic_year_id: string; is_current?: boolean };

const STATUS_TONE: Record<ScholarshipStatus, "success" | "muted" | "destructive"> = {
  active: "success",
  ended: "muted",
  revoked: "destructive",
};
const STATUS_LABEL: Record<ScholarshipStatus, string> = {
  active: "Active",
  ended: "Ended",
  revoked: "Revoked",
};

const studentLabel = (s: StudentRecord) =>
  `${[s.first_name, s.last_name].filter(Boolean).join(" ") || "Unnamed"} · Student ID Number: ${studentIdNumber(s)}`;

const errMsg = (err: unknown, fallback: string) =>
  (err as { message?: string })?.message ?? fallback;

const periodLabel = (s: Scholarship) =>
  s.term
    ? `${s.academic_year ?? ""} · ${s.term}`.replace(/^ · /, "")
    : (s.academic_year ?? "Every year (ongoing)");

const coversLabel = (s: Scholarship) =>
  s.fee_structures.length ? s.fee_structures.map((f) => f.name).join(", ") : "All fees";

function ScholarshipsPage() {
  const [rows, setRows] = useState<Scholarship[]>([]);
  const [summary, setSummary] = useState<ScholarshipSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<ScholarshipStatus | "all">("active");
  const [type, setType] = useState<ScholarshipType | "all">("all");
  const [editing, setEditing] = useState<Scholarship | "new" | null>(null);
  const [closing, setClosing] = useState<{
    scholarship: Scholarship;
    action: "end" | "revoke";
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, sum] = await Promise.all([
        listScholarships({
          limit: 200,
          q: q || undefined,
          status,
          scholarship_type: type === "all" ? undefined : type,
        }),
        getScholarshipSummary(),
      ]);
      setRows(list.data);
      setSummary(sum);
    } catch (err) {
      setError(errMsg(err, "Failed to load scholarships"));
    } finally {
      setLoading(false);
    }
  }, [q, status, type]);

  useEffect(() => {
    const timer = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);

  const exportRows = () =>
    exportToExcel(
      "scholarships.xlsx",
      "Scholarships",
      [
        { header: "Student", key: "student", width: 28 },
        { header: "Student ID", key: "number", width: 16 },
        { header: "Class", key: "class", width: 14 },
        { header: "Scholarship", key: "label", width: 34 },
        { header: "Covers", key: "covers", width: 30 },
        { header: "Period", key: "period", width: 22 },
        { header: "Sponsor", key: "sponsor", width: 22 },
        { header: "Amount covered (RWF)", key: "covered", width: 20 },
        { header: "Status", key: "status", width: 10 },
      ],
      rows.map((s) => ({
        student: s.student_name,
        number: s.student_number ?? "",
        class: s.class_name ?? "",
        label: s.label,
        covers: coversLabel(s),
        period: periodLabel(s),
        sponsor: s.sponsor ?? "",
        covered: toNum(s.amount_covered),
        status: STATUS_LABEL[s.status],
      })),
      "Student scholarships",
    );

  const headers = [
    "Student",
    "Scholarship",
    "Covers",
    "Period",
    "Sponsor",
    "Amount Covered",
    "Status",
    "",
  ];

  return (
    <FinanceLayout
      title="Scholarships"
      subtitle="Mark students as full or partial scholars; fees and invoices are adjusted automatically"
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <StatCard compact label="Active scholars" value={summary?.active ?? 0} />
        <StatCard compact label="Full scholarships" value={summary?.full ?? 0} tone="success" />
        <StatCard
          compact
          label="Partial scholarships"
          value={summary?.partial ?? 0}
          tone="warning"
        />
        <StatCard
          compact
          label="Fees covered"
          value={formatRWF(summary?.amount_covered)}
          tone="primary"
        />
      </div>

      <div className="flex flex-wrap gap-2 items-center mb-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search student name, Student ID Number or sponsor..."
            className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
          aria-label="Status"
        >
          <option value="active">Active</option>
          <option value="ended">Ended</option>
          <option value="revoked">Revoked</option>
          <option value="all">All statuses</option>
        </select>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as typeof type)}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
          aria-label="Type"
        >
          <option value="all">Full and partial</option>
          <option value="full">Full only</option>
          <option value="partial">Partial only</option>
        </select>
        <button
          onClick={() => void exportRows()}
          disabled={!rows.length}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Export
        </button>
        <button
          onClick={() => setEditing("new")}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-semibold hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" /> Award Scholarship
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                {headers.map((h, i) => (
                  <th key={`${h}-${i}`} className="text-left px-4 py-3 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }, (_, i) => (
                  <tr key={i} className="border-t border-border">
                    <td colSpan={headers.length} className="px-4 py-3">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              ) : error ? (
                <tr>
                  <td
                    colSpan={headers.length}
                    className="px-4 py-10 text-center text-sm text-destructive"
                  >
                    {error}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={headers.length}
                    className="px-4 py-12 text-center text-sm text-muted-foreground"
                  >
                    <GraduationCap className="mx-auto mb-2 h-6 w-6 opacity-60" />
                    {status === "active" && !q
                      ? "No scholars yet. Use Award Scholarship to mark a student as a full or partial scholar."
                      : "No scholarships match these filters."}
                  </td>
                </tr>
              ) : (
                rows.map((s) => (
                  <tr
                    key={s.id}
                    className="border-t border-border odd:bg-background even:bg-muted/20 hover:bg-accent/30"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium">{s.student_name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        Student ID Number: {s.student_number ?? "--"}
                        {s.class_name ? ` · ${s.class_name}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${s.scholarship_type === "full" ? "bg-success/15 text-success" : "bg-amber-100 text-amber-700"}`}
                      >
                        {s.scholarship_type === "full" ? "Full" : "Partial"}
                      </span>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {s.scholarship_type === "full"
                          ? "100% of covered fees"
                          : s.coverage_mode === "percentage"
                            ? `${toNum(s.value)}% of covered fees`
                            : `${formatRWF(s.value)} per term`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs max-w-56">{coversLabel(s)}</td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">{periodLabel(s)}</td>
                    <td className="px-4 py-3 text-xs">{s.sponsor ?? "--"}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-success whitespace-nowrap">
                      {formatRWF(s.amount_covered)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill label={STATUS_LABEL[s.status]} tone={STATUS_TONE[s.status]} />
                      {s.end_reason && (
                        <div
                          className="mt-1 text-[11px] text-muted-foreground max-w-40 truncate"
                          title={s.end_reason}
                        >
                          {s.end_reason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {s.status === "active" && (
                        <div className="flex items-center gap-3 whitespace-nowrap">
                          <button
                            onClick={() => setEditing(s)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            onClick={() => setClosing({ scholarship: s, action: "end" })}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:underline"
                          >
                            <CircleStop className="h-3.5 w-3.5" /> End
                          </button>
                          <button
                            onClick={() => setClosing({ scholarship: s, action: "revoke" })}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-destructive hover:underline"
                          >
                            <Undo2 className="h-3.5 w-3.5" /> Revoke
                          </button>
                        </div>
                      )}
                      {s.status === "ended" && (
                        <button
                          onClick={() => setClosing({ scholarship: s, action: "revoke" })}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-destructive hover:underline whitespace-nowrap"
                        >
                          <Undo2 className="h-3.5 w-3.5" /> Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <ScholarshipModal
          scholarship={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
      {closing && (
        <CloseScholarshipModal
          scholarship={closing.scholarship}
          action={closing.action}
          onClose={() => setClosing(null)}
          onDone={async () => {
            setClosing(null);
            await load();
          }}
        />
      )}
    </FinanceLayout>
  );
}

/* ───────────────────────── Award / edit ───────────────────────── */

function ScholarshipModal({
  scholarship,
  onClose,
  onSaved,
}: {
  scholarship: Scholarship | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = Boolean(scholarship);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);

  const [studentId, setStudentId] = useState(scholarship?.student_id ?? "");
  const [studentSearch, setStudentSearch] = useState(scholarship ? scholarship.student_name : "");
  const [showDropdown, setShowDropdown] = useState(false);
  const [scholarshipType, setScholarshipType] = useState<ScholarshipType>(
    scholarship?.scholarship_type ?? "full",
  );
  const [mode, setMode] = useState<ScholarshipCoverageMode>(
    scholarship?.coverage_mode ?? "percentage",
  );
  const [value, setValue] = useState(
    scholarship && scholarship.scholarship_type === "partial"
      ? String(toNum(scholarship.value))
      : "",
  );
  const [yearId, setYearId] = useState(scholarship?.academic_year_id ?? "");
  const [termId, setTermId] = useState(scholarship?.term_id ?? "");
  const [allFees, setAllFees] = useState(
    !scholarship || scholarship.fee_structure_ids.length === 0,
  );
  const [feeIds, setFeeIds] = useState<Set<string>>(new Set(scholarship?.fee_structure_ids ?? []));
  const [sponsor, setSponsor] = useState(scholarship?.sponsor ?? "");
  const [reason, setReason] = useState(scholarship?.reason ?? "");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      isEdit
        ? Promise.resolve([] as StudentRecord[])
        : apiRequest<StudentRecord[]>("/students?limit=1000", { auth: "school" }),
      listFeeStructures({ limit: 500 }),
      apiRequest<AcademicYear[]>("/academic-years?limit=100", { auth: "school" }),
      apiRequest<Term[]>("/terms?limit=200", { auth: "school" }),
    ])
      .then(([studentList, feeRes, yearList, termList]) => {
        setStudents(studentList);
        setStructures(feeRes.data);
        setYears(yearList);
        setTerms(termList);
      })
      .catch((err) => toast.error(errMsg(err, "Failed to load form options")));
  }, [isEdit]);

  const filteredStudents = useMemo(() => {
    const term = studentSearch.trim().toLowerCase();
    return term ? students.filter((s) => studentLabel(s).toLowerCase().includes(term)) : students;
  }, [students, studentSearch]);

  const yearTerms = terms.filter((t) => !yearId || t.academic_year_id === yearId);
  const visibleFees = structures.filter(
    (f) =>
      (!yearId || f.academic_year_id === yearId) && (!termId || !f.term_id || f.term_id === termId),
  );
  const numericValue = Number(value.replace(/[^\d.]/g, "")) || 0;

  // Example on a typical fee so the officer sees the effect before saving.
  const exampleFee = visibleFees.find((f) => allFees || feeIds.has(f.id));
  const example = (() => {
    if (!exampleFee) return null;
    const fee = toNum(exampleFee.amount);
    const covered =
      scholarshipType === "full"
        ? fee
        : mode === "percentage"
          ? Math.round((fee * Math.min(numericValue, 100)) / 100)
          : Math.min(numericValue, fee);
    return `On "${exampleFee.name}" (${formatRWF(fee)}): scholarship covers ${formatRWF(covered)}, student pays ${formatRWF(fee - covered)}${mode === "fixed_amount" && scholarshipType === "partial" ? " (the fixed amount is shared across the term's covered fees)" : ""}.`;
  })();

  const submit = async () => {
    if (!isEdit && !studentId) {
      toast.error("Select a student");
      return;
    }
    if (scholarshipType === "partial") {
      if (numericValue <= 0) {
        toast.error(
          mode === "percentage"
            ? "Enter the percentage covered"
            : "Enter the amount covered per term",
        );
        return;
      }
      if (mode === "percentage" && numericValue >= 100) {
        toast.error("Use a full scholarship for 100% coverage");
        return;
      }
    }
    if (!allFees && feeIds.size === 0) {
      toast.error("Select at least one fee, or choose All fees");
      return;
    }

    const body = {
      scholarship_type: scholarshipType,
      coverage_mode: scholarshipType === "partial" ? mode : null,
      value: scholarshipType === "partial" ? numericValue : null,
      fee_structure_ids: allFees ? [] : [...feeIds],
      academic_year_id: yearId || null,
      term_id: termId || null,
      sponsor: sponsor.trim() || null,
      reason: reason.trim() || null,
    };
    setSubmitting(true);
    try {
      const saved = scholarship
        ? await updateScholarship(scholarship.id, body)
        : await createScholarship({ ...body, student_id: studentId });
      const changed = saved.fee_assignments_updated ?? 0;
      toast.success(
        `${saved.student_name}: ${saved.label} ${isEdit ? "updated" : "awarded"}` +
          (changed ? ` · ${changed} fee record${changed === 1 ? "" : "s"} adjusted` : ""),
      );
      await onSaved();
    } catch (err) {
      toast.error(errMsg(err, "Failed to save scholarship"));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleBtn = (active: boolean) =>
    `rounded-lg border px-3 py-2.5 text-left text-sm ${active ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/40"}`;

  return (
    <Modal
      title={isEdit ? "Edit Scholarship" : "Award Scholarship"}
      subtitle="Covered amounts are removed from the student's fees and shown on new invoices"
      onClose={onClose}
      wide
      footer={
        <>
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton onClick={submit} disabled={submitting}>
            {submitting ? "Saving..." : isEdit ? "Save Changes" : "Award Scholarship"}
          </PrimaryButton>
        </>
      }
    >
      {isEdit ? (
        <div className="rounded-lg bg-muted/40 p-3 text-sm">
          <span className="font-semibold">{scholarship!.student_name}</span> · Student ID Number:{" "}
          {scholarship!.student_number ?? "--"}
        </div>
      ) : (
        <div className="relative">
          <FormField label="Student" required>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={studentSearch}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                  setStudentId("");
                  setShowDropdown(true);
                }}
                onFocus={() => setShowDropdown(true)}
                onBlur={() => setShowDropdown(false)}
                placeholder="Search student by name or Student ID Number..."
                className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm"
              />
            </div>
          </FormField>
          {showDropdown && (
            <div className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-card shadow-lg max-h-52 overflow-y-auto">
              {filteredStudents.length === 0 ? (
                <div className="px-3 py-2 text-sm text-muted-foreground">
                  No students match "{studentSearch}".
                </div>
              ) : (
                filteredStudents.slice(0, 50).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={() => {
                      setStudentId(s.id);
                      setStudentSearch(studentLabel(s));
                      setShowDropdown(false);
                    }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50"
                  >
                    {studentLabel(s)}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <FormField label="Scholarship type" required>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScholarshipType("full")}
            className={toggleBtn(scholarshipType === "full")}
            aria-pressed={scholarshipType === "full"}
          >
            <div className="font-semibold">Full scholarship</div>
            <div className="text-xs text-muted-foreground">Covers 100% of the covered fees</div>
          </button>
          <button
            type="button"
            onClick={() => setScholarshipType("partial")}
            className={toggleBtn(scholarshipType === "partial")}
            aria-pressed={scholarshipType === "partial"}
          >
            <div className="font-semibold">Partial scholarship</div>
            <div className="text-xs text-muted-foreground">
              Covers a percentage or a fixed amount
            </div>
          </button>
        </div>
      </FormField>

      {scholarshipType === "partial" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Partial coverage" required>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as ScholarshipCoverageMode)}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
            >
              <option value="percentage">Percentage of each fee</option>
              <option value="fixed_amount">Fixed amount per term</option>
            </select>
          </FormField>
          <TextField
            label={
              mode === "percentage" ? "Percentage covered (%)" : "Amount covered per term (RWF)"
            }
            value={value}
            onChange={setValue}
            placeholder={mode === "percentage" ? "e.g. 50" : "e.g. 200000"}
            required
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="Academic year" hint="Leave as Every year for an ongoing scholarship">
          <select
            value={yearId}
            onChange={(e) => {
              setYearId(e.target.value);
              setTermId("");
            }}
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="">Every year</option>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
                {y.is_current ? " (current)" : ""}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Term" hint="Limit to one term, or cover every term">
          <select
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="">Every term</option>
            {yearTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.is_current ? " (current)" : ""}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <FormField label="Fees covered">
        <label className="mb-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allFees} onChange={(e) => setAllFees(e.target.checked)} />
          All fees (tuition, boarding, and any other fee)
        </label>
        {!allFees &&
          (visibleFees.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No fee structures for the selected period.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {visibleFees.map((f) => (
                <label
                  key={f.id}
                  className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm cursor-pointer hover:bg-muted/30"
                >
                  <span className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={feeIds.has(f.id)}
                      onChange={(e) =>
                        setFeeIds((cur) => {
                          const next = new Set(cur);
                          if (e.target.checked) next.add(f.id);
                          else next.delete(f.id);
                          return next;
                        })
                      }
                    />
                    {f.name}
                    {f.class_name && (
                      <span className="text-[10px] uppercase text-muted-foreground">
                        ({f.class_name})
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs">{formatRWF(f.amount)}</span>
                </label>
              ))}
            </div>
          ))}
      </FormField>

      {example && (
        <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{example}</p>
      )}

      <TextField
        label="Sponsor (optional)"
        value={sponsor}
        onChange={setSponsor}
        placeholder="e.g. Government, Church, Alumni fund"
      />
      <TextAreaField
        label="Reason / notes (optional)"
        value={reason}
        onChange={setReason}
        placeholder="e.g. Top performer in national exams"
        rows={2}
      />
    </Modal>
  );
}

/* ───────────────────────── End / revoke ───────────────────────── */

function CloseScholarshipModal({
  scholarship,
  action,
  onClose,
  onDone,
}: {
  scholarship: Scholarship;
  action: "end" | "revoke";
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isRevoke = action === "revoke";

  const submit = async () => {
    setSubmitting(true);
    try {
      const saved = isRevoke
        ? await revokeScholarship(scholarship.id, reason)
        : await endScholarship(scholarship.id, reason);
      const changed = saved.fee_assignments_updated ?? 0;
      toast.success(
        `Scholarship ${isRevoke ? "revoked" : "ended"} for ${saved.student_name}` +
          (changed ? ` · ${changed} fee record${changed === 1 ? "" : "s"} restored` : ""),
      );
      await onDone();
    } catch (err) {
      toast.error(errMsg(err, `Failed to ${action} scholarship`));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isRevoke ? "Revoke Scholarship" : "End Scholarship"}
      subtitle={`${scholarship.student_name} · ${scholarship.label}`}
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton onClick={submit} disabled={submitting}>
            {submitting ? "Saving..." : isRevoke ? "Revoke Scholarship" : "End Scholarship"}
          </PrimaryButton>
        </>
      }
    >
      <p
        className={`rounded-lg p-3 text-sm ${isRevoke ? "bg-destructive/10 text-destructive" : "bg-muted/50 text-muted-foreground"}`}
      >
        {isRevoke
          ? `Use this if the scholarship was awarded by mistake. The ${formatRWF(scholarship.amount_covered)} it covered is added back to the student's fees. Invoices already issued are not changed.`
          : "The scholarship stops applying to new fees and invoices. Amounts it already covered stay covered."}
      </p>
      <TextAreaField
        label="Reason (optional)"
        value={reason}
        onChange={setReason}
        placeholder={isRevoke ? "e.g. Awarded to the wrong student" : "e.g. Sponsorship ended"}
        rows={2}
      />
    </Modal>
  );
}
