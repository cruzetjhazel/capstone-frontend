import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FileText, Paperclip, ExternalLink } from "lucide-react";

export interface ReportAttachmentItem {
  url?: string;
  path?: string;
  original_name?: string;
  mime_type?: string;
}

/** Accepts the current object shape, and plain path strings from any older data. */
function normalize(a: ReportAttachmentItem | string): { url: string; name: string; isImage: boolean } {
  const item: ReportAttachmentItem = typeof a === "string" ? { path: a } : a;
  const url = item.url ?? item.path ?? "";
  const name = item.original_name ?? url.split("/").pop() ?? "file";
  const isImage =
    (item.mime_type ?? "").startsWith("image/") || /\.(jpe?g|png|gif|webp)$/i.test(name) || /\.(jpe?g|png|gif|webp)$/i.test(url);
  return { url, name, isImage };
}

/**
 * Images: thumbnail that opens in a modal.
 * Other files (PDF): link that opens in a new tab.
 */
export function ReportAttachments({ attachments }: { attachments: (ReportAttachmentItem | string)[] }) {
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const items = attachments.map(normalize).filter((i) => i.url);

  if (items.length === 0) return null;

  const images = items.filter((i) => i.isImage);
  const files = items.filter((i) => !i.isImage);

  return (
    <>
      <div className="space-y-3">
        {images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {images.map((img, idx) => (
              <button
                key={`${img.url}-${idx}`}
                type="button"
                onClick={() => setPreview({ url: img.url, name: img.name })}
                title={img.name}
                className="group relative w-24 h-24 rounded-xl overflow-hidden border border-border/50 bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={img.url}
                  alt={img.name}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                />
              </button>
            ))}
          </div>
        )}

        {files.length > 0 && (
          <div className="space-y-2">
            {files.map((file, idx) => (
              <a
                key={`${file.url}-${idx}`}
                href={file.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-xs bg-background border border-border/50 rounded-lg px-3 py-2 hover:bg-muted/40 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="truncate flex-1">{file.name}</span>
                <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </a>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="sm:max-w-[800px] rounded-2xl p-4">
          <DialogTitle className="text-sm font-semibold flex items-center gap-2 pr-6 truncate">
            <Paperclip className="w-4 h-4 shrink-0" /> <span className="truncate">{preview?.name}</span>
          </DialogTitle>
          {preview && (
            <div className="flex items-center justify-center max-h-[75vh] overflow-auto rounded-xl bg-muted/30">
              <img src={preview.url} alt={preview.name} className="max-w-full max-h-[75vh] object-contain" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
