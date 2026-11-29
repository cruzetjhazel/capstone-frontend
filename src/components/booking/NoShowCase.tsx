import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle, FileText } from "lucide-react";

export interface EvidenceFile {
  url: string;
  original_name: string;
  mime_type?: string;
}

export interface NoShowCaseBooking {
  nonCompletionReason: string | null;
  nonCompletionState: string | null;
  nonCompletionDeadline: string | null;
  nonCompletionStatement?: string | null;
  nonCompletionEvidence?: EvidenceFile[];
  nonCompletionDisputeReason: string | null;
  nonCompletionDisputeEvidence?: EvidenceFile[];
  nonCompletionAdminNotes: string | null;
  nonCompletionResolvedAt?: string | null;
}

interface NoShowCaseProps {
  booking: NoShowCaseBooking;
  viewer: "client" | "photographer";
  /** Photographer only: send a dispute with evidence. */
  onDispute?: (reason: string, files: File[]) => Promise<unknown>;
}

const MAX_FILES = 3;
const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "application/pdf"];

function errorMessage(err: any): string {
  const errors = err?.response?.data?.errors;
  if (errors) return (Object.values(errors).flat() as string[]).join(" ");
  return err?.response?.data?.message ?? err?.message ?? "Something went wrong. Please try again.";
}

function Evidence({ files }: { files?: EvidenceFile[] }) {
  if (!files || files.length === 0) {
    return <p className="text-xs text-muted-foreground">No evidence attached.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((f) => (
        <a
          key={f.url}
          href={f.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs text-primary underline"
        >
          <FileText className="w-3.5 h-3.5" /> {f.original_name}
        </a>
      ))}
    </div>
  );
}

export function NoShowCase({ booking, viewer, onDispute }: NoShowCaseProps) {
  const state = booking.nonCompletionState;
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!booking.nonCompletionReason && state !== "overturned" && state !== "inconclusive") return null;

  const deadline = booking.nonCompletionDeadline ? new Date(booking.nonCompletionDeadline).toLocaleString() : "the deadline";
  const decided = state === "upheld" || state === "overturned" || state === "inconclusive" || state === "final";
  const canDispute = viewer === "photographer" && !!onDispute && state === "open" && !booking.nonCompletionDisputeReason;

  const title =
    state === "upheld" || state === "final"
      ? "Not Completed: no-show confirmed by an admin"
      : state === "overturned"
      ? "No-show report not supported"
      : state === "inconclusive"
      ? "No-show report inconclusive"
      : state === "disputed" || state === "awaiting_admin"
      ? "No-show report under admin review"
      : viewer === "photographer"
      ? "A client reported that you did not attend"
      : "No-show report sent";

  const summary =
    state === "open"
      ? viewer === "photographer"
        ? `You can send your side with evidence until ${deadline}. An admin decides after you respond or when that time ends.`
        : `The photographer can send their side until ${deadline}. An admin decides after they respond or when that time ends.`
      : state === "disputed" || state === "awaiting_admin"
      ? "An admin is reviewing the evidence from both sides. The booking stays as it is until then."
      : state === "upheld" || state === "final"
      ? `An admin reviewed both sides and confirmed the no-show. The booking is Not Completed.${viewer === "client" ? " You can now leave a review." : ""}`
      : state === "overturned"
      ? "An admin reviewed both sides and found the report was not supported. The booking continues as normal."
      : "An admin reviewed both sides and could not reach a conclusion from the evidence. No finding was made against either party and the booking continues as normal.";

  const outcomeLabel =
    state === "upheld" || state === "final" ? "Upheld" : state === "overturned" ? "Overturned" : "Inconclusive";

  const pickFiles = (picked: File[]) => {
    const bad = picked.find((f) => !ALLOWED_TYPES.includes(f.type) || f.size > MAX_BYTES);
    if (bad) {
      setError("Evidence must be a PNG, JPG or PDF file of 2 MB or smaller.");
      return;
    }
    setError("");
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_FILES));
  };

  const submit = async () => {
    if (reason.trim().length < 20) {
      setError("Please explain your side (at least 20 characters).");
      return;
    }
    if (files.length === 0) {
      setError("Please attach at least one photo, screenshot or PDF as evidence.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onDispute!(reason.trim(), files);
      setShowForm(false);
      setReason("");
      setFiles([]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const tone =
    state === "upheld" || state === "final"
      ? "bg-destructive/10 border-destructive/30"
      : decided
      ? "bg-muted/40 border-border/60"
      : "bg-amber-500/10 border-amber-500/30";

  return (
    <div className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${tone}`}>
      <p className="text-sm font-semibold flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" /> {title}
      </p>
      <p className="text-xs text-muted-foreground">{summary}</p>

      <div className="space-y-3 text-sm">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Report</p>
          {booking.nonCompletionStatement && (
            <p className="bg-background rounded-lg border border-border p-3 text-xs leading-relaxed">{booking.nonCompletionStatement}</p>
          )}
          <Evidence files={booking.nonCompletionEvidence} />
        </div>

        {booking.nonCompletionDisputeReason ? (
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Dispute</p>
            <p className="bg-background rounded-lg border border-border p-3 text-xs leading-relaxed">{booking.nonCompletionDisputeReason}</p>
            <Evidence files={booking.nonCompletionDisputeEvidence} />
          </div>
        ) : (
          state === "open" && <p className="text-xs text-muted-foreground">No dispute has been sent yet.</p>
        )}

        {decided && (
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Decision: {outcomeLabel}</p>
            {booking.nonCompletionAdminNotes && (
              <p className="bg-background rounded-lg border border-border p-3 text-xs leading-relaxed">{booking.nonCompletionAdminNotes}</p>
            )}
            {booking.nonCompletionResolvedAt && (
              <p className="text-[11px] text-muted-foreground">{new Date(booking.nonCompletionResolvedAt).toLocaleString()}</p>
            )}
          </div>
        )}
      </div>

      {canDispute &&
        (!showForm ? (
          <Button size="sm" variant="outline" onClick={() => setShowForm(true)}>
            Send your side
          </Button>
        ) : (
          <div className="space-y-3 border-t border-border/60 pt-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">
                Your side <span className="text-destructive">*</span>
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={4}
                maxLength={1000}
                placeholder="What happened? When did you arrive and how did you try to reach the client?"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">
                Evidence <span className="text-destructive">*</span>
              </label>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={(e) => {
                  pickFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
                className="block w-full text-xs"
              />
              <p className="text-[11px] text-muted-foreground">Photos, screenshots or a PDF. Up to {MAX_FILES} files, 2 MB each.</p>
              {files.map((f, i) => (
                <p key={`${f.name}-${i}`} className="text-xs flex items-center justify-between gap-2">
                  <span className="truncate">{f.name}</span>
                  <button type="button" className="text-destructive underline" onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </p>
              ))}
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setShowForm(false); setError(""); }}>
                Cancel
              </Button>
              <Button size="sm" disabled={busy} onClick={submit}>
                {busy ? "Submitting…" : "Submit your side"}
              </Button>
            </div>
          </div>
        ))}
    </div>
  );
}