import api, { getApiErrorMessage } from "@/lib/api";

export type ReportStatus = "submitted" | "under_review" | "upheld" | "dismissed" | "closed";
export type ReportTarget = "client" | "studio" | "booking" | "payment" | "bug" | "other";

export type ReportRequestedAction = "investigate" | "refund" | "cancel" | "warn" | "remove_review" | "other";

export interface ReportAttachment {
  url: string;
  original_name: string;
  mime_type: string;
}

export interface ReportNote {
  id: number;
  note: string;
  date: string;
}

export interface Report {
  id: string; // display reference code, e.g. "RPT-00042"
  rawId: number; // numeric id, used for API calls
  isReporter: boolean; // false when the report is about the current user
  response: string | null;
  responseAttachments: ReportAttachment[];
  hasResponse: boolean;
  respondedAt: string | null;
  responseDeadline: string | null;
  canRespond: boolean;
  status: ReportStatus;
  date: string; // formatted submission date, e.g. "July 18, 2026"
  target: ReportTarget;
  referenceId: string; // "N/A" when none was provided
  referenceLabel: string | null; // readable name for the record, when known
  reason: string;
  details: string;
  expectedOutcome: string; // human label, e.g. "Refund Request"
  attachments: ReportAttachment[];
  adminNotes: { date: string; note: string }[];
}

type RawReport = {
  id: number;
  reference_code: string;
  is_reporter: boolean;
  response: string | null;
  response_attachments: ReportAttachment[] | null;
  has_response: boolean;
  responded_at: string | null;
  response_deadline: string | null;
  can_respond: boolean;
  target_type: ReportTarget;
  reference_id: string | null;
  reference_label: string | null;
  reason: string;
  details: string;
  requested_action: ReportRequestedAction;
  status: ReportStatus;
  attachments: ReportAttachment[] | null;
  notes: { id: number; note: string; created_at: string }[];
  created_at: string;
  resolved_at: string | null;
};

const REQUESTED_ACTION_LABELS: Record<ReportRequestedAction, string> = {
  investigate: "Investigate User",
  refund: "Refund Request",
  cancel: "Cancel Booking",
  warn: "Warn User",
  remove_review: "Remove Review",
  other: "Other",
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function toReport(raw: RawReport): Report {
  return {
    id: raw.reference_code,
    rawId: raw.id,
    isReporter: raw.is_reporter,
    response: raw.response ?? null,
    responseAttachments: raw.response_attachments ?? [],
    hasResponse: !!raw.has_response,
    respondedAt: raw.responded_at ? formatDate(raw.responded_at) : null,
    responseDeadline: raw.response_deadline ?? null,
    canRespond: !!raw.can_respond,
    status: raw.status,
    date: formatDate(raw.created_at),
    target: raw.target_type,
    referenceId: raw.reference_id ?? "N/A",
    referenceLabel: raw.reference_label ?? null,
    reason: raw.reason,
    details: raw.details,
    expectedOutcome: REQUESTED_ACTION_LABELS[raw.requested_action] ?? raw.requested_action,
    attachments: raw.attachments ?? [],
    adminNotes: (raw.notes ?? []).map((n) => ({ date: formatDate(n.created_at), note: n.note })),
  };
}

export interface SubmitReportPayload {
  target_type: ReportTarget;
  reference_id?: string;
  reason: string;
  details: string;
  requested_action: ReportRequestedAction;
  evidence?: File[];
}

/** role: "client" or "studio" (matches RoleContext's `role` value). */
function basePath(role: string): string {
  return role === "studio" ? "/photographer/reports" : "/client/reports";
}

export const reportService = {
  list: async (role: string): Promise<Report[]> => {
    const res = await api.get(basePath(role));
    return (res.data.data as RawReport[]).map(toReport);
  },

  respond: async (role: string, reportId: number, response: string, evidence: File[] = []): Promise<Report> => {
    const formData = new FormData();
    formData.append("response", response);
    evidence.forEach((file) => formData.append("evidence[]", file));
    const res = await api.post(`${basePath(role)}/${reportId}/response`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return toReport(res.data.data as RawReport);
  },

  submit: async (role: string, payload: SubmitReportPayload): Promise<Report> => {
    const formData = new FormData();
    formData.append("target_type", payload.target_type);
    if (payload.reference_id) formData.append("reference_id", payload.reference_id);
    formData.append("reason", payload.reason);

    formData.append("details", payload.details);
    formData.append("requested_action", payload.requested_action);
    (payload.evidence ?? []).forEach((file) => formData.append("evidence[]", file));

    const res = await api.post(basePath(role), formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return toReport(res.data.data as RawReport);
  },
};

export { getApiErrorMessage };