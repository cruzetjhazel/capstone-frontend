import { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useRole } from "@/contexts/RoleContext";
import { reportService, getApiErrorMessage, type Report } from "@/services/reportService";
import { ReportingNav, getReportRoute } from "@/components/reporting/ReportingNav";
import { ReportAttachments } from "@/components/reporting/ReportAttachments";
import { 
  ClipboardList, Plus, Search, AlertCircle, 
  CheckCircle2, Clock, MessageSquare, FileText, ChevronRight, Loader2, UploadCloud, X
} from "lucide-react";

const STATUS_CONFIG = {
  submitted: { label: "Submitted", color: "text-amber-600 bg-amber-500/10 border-amber-500/20", icon: Clock },
  under_review: { label: "Under Review", color: "text-blue-600 bg-blue-500/10 border-blue-500/20", icon: Search },
  upheld: { label: "Upheld", color: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20", icon: CheckCircle2 },
  dismissed: { label: "Dismissed", color: "text-slate-600 bg-slate-500/10 border-slate-500/20", icon: AlertCircle },
  closed: { label: "Closed", color: "text-muted-foreground bg-muted border-border/50", icon: AlertCircle },
};

const getStatusConfig = (status: string) =>
  STATUS_CONFIG[status as keyof typeof STATUS_CONFIG] ?? {
    label: status ? status.replace(/_/g, " ") : "Unknown",
    color: "text-muted-foreground bg-muted border-border/50",
    icon: AlertCircle,
  };

const STATUS_TABS: { value: string; label: string }[] = [
  { value: "all", label: "All" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under Review" },
  { value: "upheld", label: "Upheld" },
  { value: "dismissed", label: "Dismissed" },
  { value: "closed", label: "Closed" },
];

// Below this many reports, a search box adds more clutter than it saves.
const SEARCH_VISIBLE_THRESHOLD = 4;

export default function MyReports() {
  const { role } = useRole();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);

  const [reports, setReports] = useState<Report[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [responseText, setResponseText] = useState("");
  const [isSendingResponse, setIsSendingResponse] = useState(false);
  const [responseFiles, setResponseFiles] = useState<File[]>([]);

  // Start with an empty response box whenever a different report is opened.
  useEffect(() => {
    setResponseText("");
    setResponseFiles([]);
  }, [selectedReport?.rawId]);

  const handleResponseFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const next = [...responseFiles];
    for (const file of picked) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!["png", "jpg", "jpeg", "pdf"].includes(ext)) {
        toast.error(`${file.name} isn't supported. Please attach a PNG, JPG, JPEG or PDF file.`);
        continue;
      }
      if (file.size > 2 * 1024 * 1024) {
        toast.error(`${file.name} is larger than 2 MB. Please choose a smaller file.`);
        continue;
      }
      if (next.length >= 3) {
        toast.error("You can attach up to 3 files.");
        break;
      }
      next.push(file);
    }
    setResponseFiles(next);
  };

  const sendResponse = async () => {
    if (!selectedReport) return;
    if (responseText.trim().length < 10) {
      toast.error("Please write at least 10 characters.");
      return;
    }
    setIsSendingResponse(true);
    try {
      const updated = await reportService.respond(role, selectedReport.rawId, responseText.trim(), responseFiles);
      setReports((prev) => prev.map((r) => (r.rawId === updated.rawId ? updated : r)));
      setSelectedReport(updated);
      setResponseText("");
      setResponseFiles([]);
      toast.success("Your response was sent.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't send your response."));
    } finally {
      setIsSendingResponse(false);
    }
  };
  
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const data = await reportService.list(role);
        if (!cancelled) setReports(data);
      } catch (err) {
        if (!cancelled) setLoadError(getApiErrorMessage(err, "Couldn't load your reports."));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [role]);

  // Filter Logic
  const filteredReports = reports.filter((report) => {
    const matchesTab = activeTab === "all" || report.status === activeTab;
    const matchesSearch = report.id.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          report.reason.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          report.referenceId.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesTab && matchesSearch;
  });

  const hasReports = reports.length > 0;
  const hasActiveFilters = activeTab !== "all" || searchQuery.trim().length > 0;
  const showSearch = reports.length >= SEARCH_VISIBLE_THRESHOLD;

  const clearFilters = () => {
    setActiveTab("all");
    setSearchQuery("");
  };

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto space-y-5 animate-fade-up py-4 sm:py-6">
        
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-heading font-bold flex items-center gap-2 text-foreground">
              <ClipboardList className="w-5 h-5 text-primary" />
              My Reports
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Track the reports you filed and the reports filed about you.
            </p>
          </div>

          <ReportingNav active="reports" />
        </div>

        {/* Filters and Search */}
        {hasReports && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/40 pb-3">
            <div className="flex flex-wrap gap-1">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.value}
                  onClick={() => setActiveTab(tab.value)}
                  className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors border ${
                    activeTab === tab.value 
                      ? "bg-primary/10 text-primary border-primary/20" 
                      : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {showSearch && (
              <div className="relative w-full sm:w-56 shrink-0">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <input 
                  type="text" 
                  placeholder="Search by ID or reason" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-input bg-background text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                />
              </div>
            )}
          </div>
        )}

        {/* Reports Container */}
        <div className="space-y-2">
          {isLoading ? (
            <div className="text-center py-10 bg-card rounded-xl border border-border/50 border-dashed">
              <Loader2 className="w-7 h-7 text-muted-foreground/40 mx-auto mb-2 animate-spin" />
              <p className="text-muted-foreground text-xs">Loading your reports...</p>
            </div>
          ) : loadError ? (
            <div className="text-center py-10 bg-card rounded-xl border border-destructive/30 border-dashed">
              <AlertCircle className="w-8 h-8 text-destructive/40 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-foreground">Couldn't load reports</h3>
              <p className="text-muted-foreground text-xs mt-1">{loadError}</p>
            </div>
          ) : !hasReports ? (
            <div className="text-center py-10 bg-card rounded-xl border border-border/50 border-dashed">
              <ClipboardList className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-foreground">No reports yet</h3>
              <p className="text-muted-foreground text-xs mt-1">You haven't submitted a report yet.</p>
              <Button
                size="sm"
                onClick={() => navigate(getReportRoute(role))}
                className="mt-4 gap-2 rounded-xl"
              >
                <Plus className="w-3.5 h-3.5" /> Report a Problem
              </Button>
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="text-center py-10 bg-card rounded-xl border border-border/50 border-dashed">
              <Search className="w-7 h-7 text-muted-foreground/30 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-foreground">No matching reports</h3>
              <p className="text-muted-foreground text-xs mt-1">Try a different search term or status filter.</p>
              {hasActiveFilters && (
                <button
                  onClick={clearFilters}
                  className="mt-3 text-xs font-semibold text-primary hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            filteredReports.map((report) => {
              const statusCfg = getStatusConfig(report.status);
              const StatusIcon = statusCfg.icon;
              return (
                <div 
                  key={report.id} 
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedReport(report)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedReport(report);
                    }
                  }}
                  className="group flex flex-col sm:flex-row gap-3 p-4 bg-card border border-border/50 rounded-xl hover:border-primary/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono font-bold text-primary text-sm">{report.id}</span>
                      {!report.isReporter && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border border-amber-500/30 bg-amber-500/10 text-amber-600">
                          About you
                        </span>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border flex items-center gap-1 ${statusCfg.color}`}>
                        <StatusIcon className="w-3 h-3" />
                        {statusCfg.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-sm flex-wrap">
                      <span className="font-semibold text-foreground">{report.reason}</span>
                      <span className="text-muted-foreground text-xs">• Submitted {report.date}</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between sm:justify-end gap-4 border-t border-border/50 sm:border-0 pt-2 sm:pt-0">
                    <div className="text-xs text-muted-foreground font-mono flex items-center gap-1.5 bg-muted/40 px-2.5 py-1 rounded-lg">
                      <FileText className="w-3.5 h-3.5 text-muted-foreground" /> {report.referenceId !== "N/A" ? (report.referenceLabel ?? report.referenceId) : "General"}
                    </div>
                    <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* DETAILED REPORT TIMELINE & DIALOG MODAL */}
      <Dialog open={!!selectedReport} onOpenChange={(open) => !open && setSelectedReport(null)}>
        <DialogContent className="sm:max-w-[600px] rounded-2xl max-h-[85vh] flex flex-col p-6">
          <DialogHeader className="border-b border-border/50 pb-4">
            <div className="flex items-center gap-3">
              <DialogTitle className="text-lg font-mono font-bold text-primary">
                {selectedReport?.id}
              </DialogTitle>
              {selectedReport && (
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border flex items-center gap-1 ${getStatusConfig(selectedReport.status).color}`}>
                  {getStatusConfig(selectedReport.status).label}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Submitted on {selectedReport?.date}</p>
          </DialogHeader>

          {selectedReport && (
            <div className="flex-1 overflow-y-auto space-y-6 pt-4 pr-1">
              
              {/* Report Details */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Original Submission</h4>
                <div className="bg-muted/30 rounded-2xl p-4 space-y-3 border border-border/50">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[11px] text-muted-foreground font-semibold">Reason Category</p>
                      <p className="font-semibold text-xs mt-0.5">{selectedReport.reason}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground font-semibold">Associated Reference</p>
                      <p className="font-mono font-semibold text-xs mt-0.5">{selectedReport.referenceLabel ?? selectedReport.referenceId}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-[11px] text-muted-foreground font-semibold">Report Details</p>
                      <p className="text-xs leading-relaxed text-foreground mt-1">{selectedReport.details}</p>
                    </div>
                    <div className="col-span-2 border-t border-border/40 pt-2">
                      <p className="text-[11px] text-muted-foreground font-semibold">Requested Outcome</p>
                      <p className="text-xs text-foreground mt-0.5">{selectedReport.expectedOutcome}</p>
                    </div>
                    {selectedReport.attachments.length > 0 && (
                      <div className="col-span-2 border-t border-border/40 pt-2">
                        <p className="text-[11px] text-muted-foreground font-semibold mb-2">Attachments</p>
                        <ReportAttachments attachments={selectedReport.attachments} />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* The other side's response */}
              {!(selectedReport.isReporter && selectedReport.responseDeadline === null) && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {selectedReport.isReporter ? "Response from the reported party" : "Your response"}
                  </h4>
                  {selectedReport.response ? (
                    <div className="bg-muted/30 rounded-2xl p-4 border border-border/50 space-y-1">
                      <p className="text-[11px] text-muted-foreground font-mono">{selectedReport.respondedAt}</p>
                      <p className="text-xs leading-relaxed text-foreground">{selectedReport.response}</p>
                      {selectedReport.responseAttachments.length > 0 && (
                        <div className="pt-2">
                          <ReportAttachments attachments={selectedReport.responseAttachments} />
                        </div>
                      )}
                    </div>
                  ) : selectedReport.canRespond ? (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">
                        Sending a response is optional. You can respond until{" "}
                        {selectedReport.responseDeadline ? new Date(selectedReport.responseDeadline).toLocaleString() : "the deadline"}.
                        An administrator decides after you respond or when this time ends.
                      </p>
                      <textarea
                        value={responseText}
                        onChange={(e) => setResponseText(e.target.value)}
                        rows={4}
                        maxLength={2000}
                        placeholder="Tell your side of what happened (at least 10 characters)"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      />
                                            <div className="space-y-1.5">
                        <div className="relative">
                          <input
                            type="file"
                            multiple
                            accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
                            onChange={handleResponseFiles}
                            disabled={responseFiles.length >= 3}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
                          />
                          <div className="flex items-center justify-center gap-2 h-9 w-full rounded-xl border border-dashed border-input bg-muted/30 text-xs text-muted-foreground">
                            <UploadCloud className="w-4 h-4" />
                            {responseFiles.length >= 3 ? "Maximum files attached" : "Attach screenshots or documents (optional)"}
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-snug">
                          PNG, JPG, JPEG or PDF, up to 3 files, 2 MB each. Attachments are visible to administrators. Don't upload IDs or private information.
                        </p>
                        {responseFiles.map((file, index) => (
                          <div key={index} className="flex items-center justify-between gap-2 bg-muted/40 border border-border/50 rounded-xl px-3 py-1.5">
                            <span className="text-xs truncate">{file.name}</span>
                            <button
                              type="button"
                              onClick={() => setResponseFiles((prev) => prev.filter((_, i) => i !== index))}
                              aria-label={`Remove ${file.name}`}
                              className="p-1 shrink-0 text-muted-foreground hover:text-destructive"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-end">
                        <Button size="sm" onClick={sendResponse} disabled={isSendingResponse} className="gap-2 rounded-xl">
                          {isSendingResponse && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Send response
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground bg-muted/30 rounded-xl p-3 border border-border/50">
                      {selectedReport.isReporter && selectedReport.hasResponse
                        ? "The reported party has responded. The administrator will review it together with your report."
                        : selectedReport.isReporter
                        ? (selectedReport.status === "submitted" || selectedReport.status === "under_review") &&
                          selectedReport.responseDeadline &&
                          new Date(selectedReport.responseDeadline) > new Date()
                          ? `The reported party can respond until ${new Date(selectedReport.responseDeadline).toLocaleString()}.`
                          : "No response was sent. The administrator decides with the information available."
                        : "The response period has ended or the report is closed."}
                    </p>
                  )}
                </div>
              )}

              {/* Administrator Status Timeline */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Case Timeline</h4>
                
                <div className="space-y-4 pl-3 border-l-2 border-primary/20 ml-2">
                  {/* Queue Node */}
                  <div className="relative pl-6">
                    <div className="absolute w-3 h-3 bg-muted border-2 border-primary rounded-full -left-[7px] top-1" />
                    <p className="text-[11px] text-muted-foreground font-mono">{selectedReport.date}</p>
                    <p className="text-xs font-bold text-foreground mt-0.5">Report Received</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {selectedReport.isReporter
                        ? "Your report was received and is waiting for an administrator."
                        : "A report was filed about you. You can send your side below."}
                    </p>
                  </div>

                  {/* Dynamic Admin Updates */}
                  {selectedReport.adminNotes.map((note, index) => (
                    <div key={index} className="relative pl-6">
                      <div className="absolute w-3 h-3 bg-primary border-2 border-background rounded-full -left-[7px] top-1" />
                      <p className="text-[11px] text-muted-foreground font-mono">{note.date}</p>
                      <p className="text-xs font-bold text-foreground flex items-center gap-1.5 mt-0.5">
                        <MessageSquare className="w-3.5 h-3.5 text-primary" /> Administrator Update
                      </p>
                      <p className="text-xs text-muted-foreground mt-1 bg-muted/50 p-3 rounded-xl border border-border/50">{note.note}</p>
                    </div>
                  ))}

                  {/* Resolution Node */}
                  {["upheld", "dismissed", "closed"].includes(selectedReport.status) && (
                    <div className="relative pl-6">
                      <div className="absolute w-3 h-3 bg-emerald-500 border-2 border-background rounded-full -left-[7px] top-1" />
                      <p className="text-xs font-bold text-emerald-600">{selectedReport.status === "upheld" ? "Report Upheld" : selectedReport.status === "dismissed" ? "Report Dismissed" : "Case Closed"}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">This report has been closed by platform administration.</p>
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
