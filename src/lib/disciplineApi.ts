import { apiRequest } from "@/lib/api";

export type DisciplineStatus = "open" | "resolved";

export type DisciplineStudent = {
  id: string;
  first_name: string;
  last_name: string;
  other_names: string | null;
  full_name: string;
  student_school_id: string | null;
  student_id_number: string | null;
  photo_url: string | null;
  student_type: string;
  section_id: string | null;
  section_name: string | null;
};

export type DisciplineCapabilities = {
  can_resolve: boolean;
  can_notify_parent: boolean;
  scope: "own" | "all";
};

export type DisciplineCase = {
  id: string;
  title: string;
  description: string;
  status: DisciplineStatus;
  student: DisciplineStudent;
  reported_by: { id: string; name: string; role: string };
  resolved_by: { id: string; name: string } | null;
  resolved_at: string | null;
  resolution_note: string | null;
  parent_notified_at: string | null;
  created_at: string;
  updated_at: string;
};

export type DisciplineParent = {
  id: string;
  full_name: string;
  relationship: string;
  phone: string | null;
  is_primary: boolean;
};

export type DisciplineNotification = {
  id: string;
  parent_id: string;
  parent_name: string;
  phone: string;
  message: string;
  status: "queued" | "failed";
  error: string | null;
  sent_by: string;
  created_at: string;
};

export type DisciplineCaseDetail = DisciplineCase & {
  capabilities: DisciplineCapabilities;
  parents?: DisciplineParent[];
  notifications?: DisciplineNotification[];
  default_parent_message?: string;
};

export type DisciplineSummary = {
  open: number;
  resolved: number;
  total: number;
  capabilities: DisciplineCapabilities;
};

export type NotifyParentsResult = {
  sent: number;
  failed: number;
  results: {
    parent_id: string;
    name: string;
    phone: string | null;
    status: "queued" | "failed";
    error?: string;
  }[];
};

const opts = { auth: "school" as const };

export const searchDisciplineStudents = (q: string) =>
  apiRequest<DisciplineStudent[]>(`/discipline/students/search?q=${encodeURIComponent(q)}`, opts);

export const listDisciplineCases = async (params: {
  status?: DisciplineStatus;
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  query.set("page", String(params.page ?? 1));
  query.set("limit", String(params.limit ?? 50));
  const payload = await apiRequest<{
    data: { cases: DisciplineCase[]; capabilities: DisciplineCapabilities };
    meta: { page: number; limit: number; total: number };
  }>(`/discipline/cases?${query}`, { ...opts, returnMeta: true });
  return { cases: payload.data.cases, capabilities: payload.data.capabilities, meta: payload.meta };
};

export const getDisciplineSummary = () =>
  apiRequest<DisciplineSummary>("/discipline/cases/summary", opts);

export const getDisciplineCase = (id: string) =>
  apiRequest<DisciplineCaseDetail>(`/discipline/cases/${id}`, opts);

export const createDisciplineCase = (body: {
  student_id: string;
  title: string;
  description: string;
}) =>
  apiRequest<DisciplineCase>("/discipline/cases", {
    ...opts,
    method: "POST",
    body: JSON.stringify(body),
  });

export const resolveDisciplineCase = (id: string, resolution_note?: string) =>
  apiRequest<DisciplineCase>(`/discipline/cases/${id}/resolve`, {
    ...opts,
    method: "PATCH",
    body: JSON.stringify(resolution_note ? { resolution_note } : {}),
  });

export const reopenDisciplineCase = (id: string) =>
  apiRequest<DisciplineCase>(`/discipline/cases/${id}/reopen`, { ...opts, method: "PATCH" });

export const notifyDisciplineParents = (
  id: string,
  body: { parent_ids: string[]; message: string },
) =>
  apiRequest<NotifyParentsResult>(`/discipline/cases/${id}/notify-parents`, {
    ...opts,
    method: "POST",
    body: JSON.stringify(body),
  });
