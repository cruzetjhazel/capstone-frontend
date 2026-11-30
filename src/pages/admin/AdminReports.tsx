import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { DashboardLayout } from "@/components/DashboardLayout";
import { 
  Search, Filter, ShieldAlert, AlertTriangle, 
  CheckCircle2, Clock, Eye, X, MessageSquare, 
  FileText, AlertCircle, Shield, User, Send, Check,
  Loader2, ChevronLeft, ChevronRight, Paperclip
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import toast from "react-hot-toast";
import api, { getApiErrorMessage } from "@/lib/api";
import { AdminStatCard } from "@/components/AdminStatCard";
import { ReportAttachments, type ReportAttachmentItem } from "@/components/reporting/ReportAttachments";

// --- Types aligned with the real backend (Report / ReportNote models) ---
type ReportStatus = "submitted" | "under_review" | "upheld" | "dismissed" | "closed";


interface AdminReportNote {
  date: string | null;
  note: string;
  author: string;
}

interface AdminReport {
  id: string; // display reference code, e.g. RPT-00042
  rawId: number; // numeric PK, used for API calls
  date: string | null;
  reporterName: string;
  reporterRole: "Client" | "Studio" | "Freelancer";
  reportType: string; // already human-labeled by the backend
  referenceId: string;
  referenceLabel: string | null;
  reason: string;
  details: string;
  expectedOutcome: string; // already human-labeled by the backend
  status: ReportStatus;
  attachments: ReportAttachmentItem[];
  adminNotes: AdminReportNote[];
  reportedUserName: string | null;
  response: string | null;
  responseAttachments: ReportAttachmentItem[];
  responseDeadline: string | null;
  canDecide: boolean;
  relatedReports: { id: string; rawId: number; reporterName: string; reason: string; status: ReportStatus; response: string | null }[];
}

function fromApi(raw: any): AdminReport {
  return {
    id: raw.id,
    rawId: raw.raw_id,
    date: raw.date,
    reporterName: raw.reporterName,
    reporterRole: raw.reporterRole,
    reportType: raw.reportType,
    referenceId: raw.referenceId,
    referenceLabel: raw.referenceLabel ?? null,
    reason: raw.reason,

    details: raw.details,
    expectedOutcome: raw.expectedOutcome,
    status: raw.status,
    attachments: raw.attachments ?? [],
    reportedUserName: raw.reportedUserName ?? null,
    response: raw.response ?? null,
    responseAttachments: raw.responseAttachments ?? [],
    responseDeadline: raw.responseDeadline ?? null,
    canDecide: raw.canDecide ?? true,
    relatedReports: raw.relatedReports ?? [],
    adminNotes: (raw.adminNotes ?? []).map((n: any) => ({
      date: n.date,
      note: n.note,
      author: n.author,
    })),
  };
}

// Handles res.data.data vs res.data.data.data etc. without assuming a fixed depth.
function unwrapObject(payload: any): any {
  let cur = payload;
  for (let i = 0; i < 4 && cur && typeof cur === "object" && !Array.isArray(cur) && "data" in cur; i++) {
    cur = cur.data;
  }
  return cur && typeof cur === "object" ? cur : {};
}

function unwrapList(payload: any): any[] {
  let cur = payload;
  for (let i = 0; i < 4 && cur && !Array.isArray(cur); i++) {
    cur = cur.data;
  }
  return Array.isArray(cur) ? cur : [];
}

const ITEMS_PER_PAGE = 10;

// A report moves forward only: Submitted → Under Review → Resolved or Closed.
const STATUS_NEXT: Record<ReportStatus, ReportStatus[]> = {
  submitted: ["under_review"],
  under_review: ["upheld", "dismissed", "closed"],
  upheld: [],
  dismissed: [],
  closed: [],
};
const isFinalStatus = (s: ReportStatus) => s === "upheld" || s === "dismissed" || s === "closed";

const STATUS_CONFIG: Record<ReportStatus, { label: string; color: string; icon: any }> = {
  submitted: { label: "Submitted", color: "text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900/50", icon: Clock },
  under_review: { label: "Under Review", color: "text-blue-600 bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-900/50", icon: Search },
  upheld: { label: "Upheld", color: "text-emerald-600 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900/50", icon: CheckCircle2 },
  dismissed: { label: "Dismissed", color: "text-slate-600 bg-slate-50 border-slate-200 dark:bg-slate-950/30 dark:border-slate-900/50", icon: AlertCircle },
  closed: { label: "Closed", color: "text-muted-foreground bg-muted border-border", icon: AlertCircle },
};



// Shown only for "No-show dispute" reports that are still open. Calls
// POST /admin/bookings/{id}/non-completion/resolve (the report's referenceId
// is the booking id).
function NoShowResolvePanel({ report, onResolved }: { report: AdminReport; onResolved: () => void }) {
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<"upheld" | "overturned" | null>(null);
  const [pending, setPending] = useState<"upheld" | "overturned" | null>(null);

  const isNoShowDispute = report.reason === "No-show dispute" && /^\d+$/.test(report.referenceId);
  if (!isNoShowDispute) return null;
  if (isFinalStatus(report.status)) return null;

  const decide = async (decision: "upheld" | "overturned") => {
    setPending(null);

    setBusy(decision);
    try {
      await api.post(`/admin/bookings/${report.referenceId}/non-completion/resolve`, {
        decision,
        notes: notes.trim() || undefined,
      });
      toast.success(decision === "upheld" ? "Report upheld." : "Report dismissed.");
      onResolved();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't resolve this dispute."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-destructive/5 border border-destructive/20 rounded-xl p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold">Disputed no-show — booking #{report.referenceId}</p>
        {pending && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-card w-full max-w-sm rounded-2xl border border-border shadow-2xl p-6 space-y-4">
              <h3 className="text-lg font-bold font-heading">
                {pending === "upheld" ? "Uphold this report?" : "Dismiss this report?"}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {pending === "upheld"
                  ? `Booking #${report.referenceId} will be marked as Not Completed.`
                  : `The no-show report on booking #${report.referenceId} will be dismissed and the booking goes back to Confirmed.`}
              </p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => setPending(null)}>Back</Button>
                <Button size="sm" variant={pending === "upheld" ? "destructive" : "default"} onClick={() => decide(pending)}>
                  {pending === "upheld" ? "Yes, uphold" : "Yes, dismiss"}
                </Button>
              </div>
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground mt-0.5">
          Uphold keeps the booking as Not Completed. Dismiss restores it to Confirmed. Refunds are still recorded separately from the Payments page.
        </p>
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
        maxLength={1000}
        placeholder="Decision notes (optional, shown to both parties)"
        className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
      />
      <div className="flex gap-2 justify-end">
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setPending("overturned")}>
          {busy === "overturned" ? "Dismissing…" : "Dismiss report"}
        </Button>
        <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => setPending("upheld")}>
          {busy === "upheld" ? "Upholding…" : "Uphold report"}
        </Button>
      </div>
    </div>
  );
}

export default function AdminReports() {
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [stats, setStats] = useState({ total: 0, submitted: 0, under_review: 0, upheld: 0, dismissed: 0, closed: 0 });

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [selectedReport, setSelectedReport] = useState<AdminReport | null>(null);
  const [editingStatus, setEditingStatus] = useState<ReportStatus>("submitted");
  const [isConfirmingStatus, setIsConfirmingStatus] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [finalMessage, setFinalMessage] = useState("");
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // Deep link from a notification: /admin/reports?open=<report raw id>
  useEffect(() => {
    const id = searchParams.get("open");
    if (!id || isLoading) return;
    setSearchParams({}, { replace: true });
    const onPage = reports.find((r) => String(r.rawId) === id);
    if (onPage) {
      setSelectedReport(onPage);
      return;
    }
    api.get("/admin/reports", { params: { search: `RPT-${id.padStart(5, "0")}`, per_page: 10 } })
      .then((res) => {
        const env = unwrapObject(res.data);
        const found = unwrapList(env.reports ?? env).map(fromApi).find((r) => String(r.rawId) === id);
        if (found) setSelectedReport(found);
        else toast.error("That report could not be found.");
      })
      .catch(() => toast.error("That report could not be loaded."));
  }, [searchParams, isLoading, reports]);

  const fetchReports = () => {
    setIsLoading(true);
    setLoadError("");

    api.get("/admin/reports", {
      params: {
        per_page: ITEMS_PER_PAGE,
        page: currentPage,
        status: statusFilter !== "all" ? statusFilter : undefined,

        search: searchQuery || undefined,
      },
    })
      .then((res) => {
        const envelope = unwrapObject(res.data);
        const paginated = envelope.reports ?? {};
        const list = unwrapList(paginated);
        setReports(list.map(fromApi));
        setTotalPages(paginated.last_page ?? 1);
        setTotalCount(paginated.total ?? list.length);
        if (envelope.stats) setStats(envelope.stats);
      })
      .catch((err) => {
        setLoadError(getApiErrorMessage(err, "Failed to load reports."));
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    fetchReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, currentPage]);

  // Debounce free-text search so it doesn't fire a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setCurrentPage(1);
      fetchReports();
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Sync editing status and reset confirmation when a new report is opened
  useEffect(() => {
    if (selectedReport) {
      setEditingStatus(selectedReport.status);
      setIsConfirmingStatus(false);
      setNewNote("");
      setFinalMessage("");
    }
  }, [selectedReport?.rawId]);

  const handleUpdateStatus = async () => {
    if (!selectedReport) return;
    if (isFinalStatus(editingStatus)) {
      if (!selectedReport.canDecide) {
        toast.error("The reported party can still respond. A final decision is possible after they respond or when their time ends.");
        setIsConfirmingStatus(false);
        return;
      }
      if (!finalMessage.trim()) {
        toast.error("Please write the final message for both parties.");
        return;
      }
    }
    setIsUpdatingStatus(true);
    try {
      const res = await api.patch(`/admin/reports/${selectedReport.rawId}/status`, {
        status: editingStatus,
        message: finalMessage.trim() || undefined,
      });
      const updated = fromApi(unwrapObject(res.data));
      setSelectedReport(updated);
      setReports((prev) => prev.map((r) => (r.rawId === updated.rawId ? updated : r)));
      setIsConfirmingStatus(false);
      setFinalMessage("");
      toast.success(`Report ${updated.id} status updated to ${STATUS_CONFIG[updated.status].label}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't update the report status."));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim() || !selectedReport) return;

    setIsAddingNote(true);
    try {
      const res = await api.post(`/admin/reports/${selectedReport.rawId}/notes`, {
        note: newNote.trim(),
      });
      const updated = fromApi(unwrapObject(res.data));
      setSelectedReport(updated);
      setReports((prev) => prev.map((r) => (r.rawId === updated.rawId ? updated : r)));
      setNewNote("");
      toast.success("Message sent to both parties.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't send that message."));
    } finally {
      setIsAddingNote(false);
    }
  };

  const startItem = totalCount === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1;
  const endItem = Math.min(currentPage * ITEMS_PER_PAGE, totalCount);

  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto space-y-6 animate-fade-up">
        
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
<h1 className="text-2xl font-heading font-bold">Reports</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Manage and resolve trust & safety issues, user disputes, and platform bug reports.
            </p>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: "Submitted", value: stats.submitted, icon: Clock, color: "bg-amber-500/10 text-amber-600" },
            { label: "Under Review", value: stats.under_review, icon: Search, color: "bg-blue-500/10 text-blue-600" },
            { label: "Upheld", value: stats.upheld, icon: CheckCircle2, color: "bg-emerald-500/10 text-emerald-600" },
            { label: "Dismissed", value: stats.dismissed, icon: AlertCircle, color: "bg-slate-500/10 text-slate-600" },
            { label: "Closed", value: stats.closed, icon: AlertCircle, color: "bg-muted text-muted-foreground" },
          ].map((s) => (
            <AdminStatCard key={s.label} label={s.label} value={s.value.toLocaleString()} icon={s.icon} color={s.color} />
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="Search by Report ID, Reporter, or Reference..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-10 rounded-xl bg-card"
            />
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
                className="h-10 w-full sm:w-auto rounded-xl border border-input bg-card px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="submitted">Submitted</option>
                <option value="under_review">Under Review</option>
                <option value="upheld">Upheld</option>
                <option value="dismissed">Dismissed</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            

          </div>
        </div>

        {/* Reports Table */}
        <div className="bg-card border border-border/50 rounded-xl shadow-sm overflow-hidden text-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-muted/50 border-b border-border/50">
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Report ID / Date</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Reporter</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Report Type / Reference</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Reason</th>

                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading && (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Loading reports…
                    </td>
                  </tr>
                )}

                {!isLoading && loadError && (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-rose-600">{loadError}</td>
                  </tr>
                )}

                {!isLoading && !loadError && reports.map((report) => {
                  const StatusIcon = STATUS_CONFIG[report.status].icon;
                  return (
                    <tr key={report.rawId} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-primary">{report.id}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {report.date ? new Date(report.date).toLocaleString() : "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{report.reporterName}</div>
                        <div className="text-xs text-muted-foreground">{report.reporterRole}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground/80">{report.reportType}</div>
                        <div className="text-xs text-muted-foreground font-mono mt-0.5">{report.referenceLabel ?? report.referenceId}</div>
                      </td>
                      <td className="px-4 py-3 max-w-[200px] truncate" title={report.reason}>{report.reason}</td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border flex items-center gap-1.5 w-max ${STATUS_CONFIG[report.status].color}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          {STATUS_CONFIG[report.status].label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => setSelectedReport(report)}
                          className="h-8 text-primary hover:text-primary hover:bg-primary/10 transition-colors"
                        >
                          <Eye className="w-4 h-4 mr-1.5" />
                          Review
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && !loadError && reports.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <Shield className="w-8 h-8 opacity-20" />
                        <p>No reports found matching your criteria.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {!isLoading && !loadError && totalCount > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border/50 text-sm">
              <p className="text-xs text-muted-foreground">
                Showing {startItem}–{endItem} of {totalCount}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline" size="sm" className="h-8 gap-1"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="w-4 h-4" /> Prev
                </Button>
                <span className="text-xs text-muted-foreground px-2">Page {currentPage} of {totalPages}</span>
                <Button
                  variant="outline" size="sm" className="h-8 gap-1"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Admin Report Details & Resolution Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm animate-in fade-in duration-200 p-4">
          <div className="bg-card border border-border/50 rounded-2xl shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200 overflow-hidden relative">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-border/50 bg-muted/30">
              <div>
                <h3 className="text-xl font-heading font-bold flex items-center gap-2">
                  Report {selectedReport.id}
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Submitted on {selectedReport.date ? new Date(selectedReport.date).toLocaleString() : "—"}
                </p>
              </div>
              <button 
                onClick={() => setSelectedReport(null)}
                className="p-2 bg-muted/50 text-muted-foreground hover:bg-destructive hover:text-destructive-foreground rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body (Scrollable Grid) */}
            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* Left Column: Report Details */}
              <div className="lg:col-span-2 space-y-6">
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
                    <FileText className="w-4 h-4" /> Incident Details
                  </h4>
                  <div className="bg-background rounded-xl p-5 space-y-5 border border-border/60 shadow-sm">
                    <div className="grid grid-cols-2 gap-4 border-b border-border/50 pb-5">
                      <div>
                        <p className="text-xs text-muted-foreground mb-1.5 uppercase tracking-wide">Reported By</p>
                        <p className="font-semibold text-sm flex items-center gap-1.5">
                          <User className="w-4 h-4 text-primary" /> {selectedReport.reporterName}
                          <span className="text-xs font-normal text-muted-foreground bg-muted px-1.5 py-0.5 rounded-md">({selectedReport.reporterRole})</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1.5 uppercase tracking-wide">Report Type</p>
                        <p className="font-semibold text-sm flex items-center">
                          {selectedReport.reportType} 
                          <span className="font-mono text-xs font-normal bg-muted border border-border/50 px-2 py-0.5 rounded ml-2 text-muted-foreground">
                            {selectedReport.referenceLabel ?? selectedReport.referenceId}
                          </span>
                        </p>
                      </div>
                    </div>
                    
                    <div>
                      <p className="text-xs text-muted-foreground mb-1.5 uppercase tracking-wide">Reason</p>
                      <p className="font-semibold text-sm">{selectedReport.reason}</p>
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground mb-1.5 uppercase tracking-wide">Full Description</p>
                      <div className="text-sm leading-relaxed bg-muted/40 p-4 rounded-xl border border-border/40">
                        {selectedReport.details}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground mb-1.5 uppercase tracking-wide">User's Requested Outcome</p>
                      <p className="text-sm font-medium text-primary bg-primary/10 w-max px-3 py-1 rounded-md">
                        {selectedReport.expectedOutcome}
                      </p>
                    </div>
                  </div>
                </div>

                {/* The reported party's side */}
                {selectedReport.reportedUserName && (
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
                      <User className="w-4 h-4" /> Reported Party: {selectedReport.reportedUserName}
                    </h4>
                    <div className="bg-background rounded-xl p-5 border border-border/60 shadow-sm text-sm">
                      {selectedReport.response ? (
                        <div className="space-y-3">
                          <p className="leading-relaxed">{selectedReport.response}</p>
                          {selectedReport.responseAttachments.length > 0 && (
                            <ReportAttachments attachments={selectedReport.responseAttachments} />
                          )}
                        </div>
                      ) : selectedReport.responseDeadline && new Date(selectedReport.responseDeadline) > new Date() ? (
                        <p className="text-muted-foreground">
                          No response yet. They can respond until {new Date(selectedReport.responseDeadline).toLocaleString()}.
                        </p>
                      ) : (
                        <p className="text-muted-foreground">No response was sent. Decide with the information available.</p>
                      )}
                    </div>
                  </div>
                )}

                {/* Other reports on the same booking */}
                {selectedReport.relatedReports.length > 0 && (
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" /> Other Reports on This {selectedReport.reportType === "Payments" ? "Payment" : "Booking"}
                    </h4>
                    <div className="space-y-3">
                      {selectedReport.relatedReports.map((r) => (
                        <div key={r.rawId} className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-4 text-sm space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono font-bold text-primary text-xs">{r.id}</span>
                            <span className="text-xs text-muted-foreground">
                              Filed by {r.reporterName} · {STATUS_CONFIG[r.status].label}
                            </span>
                          </div>
                          <p className="font-semibold">{r.reason}</p>
                          {r.response && (
                            <p className="text-muted-foreground">
                              <span className="font-semibold text-foreground">Response:</span> {r.response}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                                {selectedReport.reason === "No-show dispute" && /^\d+$/.test(selectedReport.referenceId) && (
                  <div className="bg-destructive/5 border border-destructive/20 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-muted-foreground">
                      This is a dispute on a no-show report. The full case record, the evidence from both sides and the decision are on the booking.
                    </p>
                    <Link
                      to={`/admin/bookings?open=${selectedReport.referenceId}`}
                      className="inline-flex items-center justify-center rounded-md bg-primary px-3 h-8 text-xs font-semibold text-primary-foreground shrink-0"
                    >
                      Open no-show case
                    </Link>
                  </div>
                )}

                {/* Evidence Section */}
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
                    <Shield className="w-4 h-4" /> Attached Evidence
                  </h4>
                  {selectedReport.attachments.length === 0 ? (
                    <div className="bg-muted/20 rounded-xl p-4 border border-border/50 border-dashed flex items-center justify-center text-sm text-muted-foreground min-h-[100px]">
                      No files attached by the user.
                    </div>
                  ) : (
                    <div className="bg-muted/20 rounded-xl p-4 border border-border/50">
                      <ReportAttachments attachments={selectedReport.attachments} />
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Admin Tools & Notes */}
              <div className="space-y-6 flex flex-col h-full">
                
                {/* Admin Status Management */}
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" /> Status Management
                  </h4>
                  <div className="bg-primary/5 rounded-xl p-5 border border-primary/10 space-y-4">
                    <div className="space-y-2">
                      <label className="text-xs font-semibold uppercase text-muted-foreground">Update Status</label>
                      <select 
                        value={editingStatus}
                        onChange={(e) => {
                          setEditingStatus(e.target.value as ReportStatus);
                          setIsConfirmingStatus(false);
                        }}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                      >
                        {[selectedReport.status, ...STATUS_NEXT[selectedReport.status]].map((s) => (
                          <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                        ))}
                      </select>
                    </div>
                    
                    <Button 
                      onClick={() => setIsConfirmingStatus(true)} 
                      className="w-full gap-2 transition-all"
                      disabled={editingStatus === selectedReport.status}
                    >
                      <Check className="w-4 h-4" /> Update Status
                    </Button>
                  </div>
                </div>

                {/* Internal Notes / Timeline */}
                <div className="flex-1 flex flex-col min-h-[350px]">
                  <h4 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4" /> Messages to the parties
                  </h4>
                  <div className="flex-1 bg-background rounded-xl border border-border/60 shadow-sm flex flex-col overflow-hidden">
                    
                    {/* Notes List */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/10">
                      {selectedReport.adminNotes.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-muted-foreground space-y-2 opacity-50">
                          <MessageSquare className="w-8 h-8" />
                          <p className="text-xs">No messages yet.</p>
                        </div>
                      ) : (
                        selectedReport.adminNotes.map((note, idx) => (
                          <div key={idx} className="space-y-1.5">
                            <div className="flex justify-between items-center text-[10px] text-muted-foreground uppercase tracking-wider">
                              <span className="font-semibold text-primary/80">{note.author}</span>
                              <span>{note.date ? new Date(note.date).toLocaleDateString() : ""}</span>
                            </div>
                            <div className="text-sm bg-background p-3 rounded-lg border border-border/50 shadow-sm">
                              {note.note}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Add Note Form */}
                    <form onSubmit={handleAddNote} className="p-4 bg-muted/30 border-t border-border/60 flex gap-2">
                      <Input 
                        placeholder="Write a message to both parties..." 
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        className="h-10 text-sm bg-background"
                        disabled={isAddingNote || isFinalStatus(selectedReport.status)}
                      />
                      <Button 
                        type="submit" 
                        size="sm" 
                        className="h-10 px-4 shrink-0 gap-2"
                        disabled={!newNote.trim() || isAddingNote || isFinalStatus(selectedReport.status)}
                      >
                        {isAddingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        <span className="hidden sm:inline">Send</span>
                      </Button>
                    </form>
                  </div>
                </div>
              </div>
            </div>
            
            {/* Confirmation Modal Overlay (Stacked on top of Report Modal) */}
            {isConfirmingStatus && (
              <div className="absolute inset-0 z-[60] flex items-center justify-center bg-background/80 backdrop-blur-sm animate-in fade-in duration-200 rounded-2xl">
                <div className="bg-card border border-border/50 rounded-xl shadow-2xl w-full max-w-sm flex flex-col animate-in zoom-in-95 duration-200 p-6 space-y-4">
                  <div className="flex flex-col items-center text-center space-y-3">
                    <div className="w-12 h-12 bg-primary/10 text-primary rounded-full flex items-center justify-center mb-1">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold font-heading">Confirm Status Change</h3>
                    <p className="text-sm text-muted-foreground">
                      Are you sure you want to change the status of <span className="font-mono font-bold text-foreground">{selectedReport.id}</span> to <span className="font-bold text-foreground">{STATUS_CONFIG[editingStatus].label}</span>?
                    </p>
                  </div>
                  {isFinalStatus(editingStatus) && (
                    <div className="space-y-1.5 text-left">
                      <label className="text-xs font-semibold">
                        Final message to both parties <span className="text-destructive">*</span>
                      </label>
                      <textarea
                        value={finalMessage}
                        onChange={(e) => setFinalMessage(e.target.value)}
                        rows={3}
                        maxLength={2000}
                        placeholder="Explain the decision and what was done (for example, booking cancelled or refund recorded)."
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                  <div className="flex gap-3 pt-4">
                    <Button 
                      variant="outline" 
                      className="flex-1"
                      onClick={() => setIsConfirmingStatus(false)}
                      disabled={isUpdatingStatus}
                    >
                      Cancel
                    </Button>
                    <Button 
                      className="flex-1 gap-2"
                      onClick={handleUpdateStatus}
                      disabled={isUpdatingStatus}
                    >
                      {isUpdatingStatus ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Confirm
                    </Button>
                  </div>
                </div>
              </div>
            )}
            
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
