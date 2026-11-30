function parseYmd(d?: string | null): Date | null {
  const m = String(d ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** "2026-12-23" -> "Dec 23, 2026" (no timezone shift) */
export function formatDateOnly(d?: string | null): string {
  const date = parseYmd(d);
  return date
    ? date.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })
    : d || "—";
}

/** "07:00:00" -> "7:00 AM" */
export function formatTimeOnly(t?: string | null): string {
  const m = String(t ?? "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || "";
  let h = Number(m[1]);
  const period = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m[2]} ${period}`;
}

/** Event date + start time (+ optional end time) */
export function formatEventDateTime(date?: string | null, start?: string | null, end?: string | null): string {
  const time = formatTimeOnly(start);
  const endTime = end ? ` – ${formatTimeOnly(end)}` : "";
  return `${formatDateOnly(date)}${time ? ` · ${time}${endTime}` : ""}`;
}

/** System timestamp (ISO) shown in Philippine time */
export function formatSubmittedAt(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-PH", {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
  });
}