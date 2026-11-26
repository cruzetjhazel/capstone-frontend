import { useEffect, useMemo, useState } from "react";
import { Loader2, Clock } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { useMonthAvailability } from "@/hooks/usePhotographerAvailability";
import { useRescheduleSlots } from "@/hooks/useBookings";

// Same look and same availability source as the booking wizard's "Choose Your Start Time" step:
//  - the calendar colours come from the photographer's real availability (booking hours, blocked dates, bookings)
//  - the start times come from the server (useRescheduleSlots), which already leaves out this booking's own slot,
//    the 5-hour notice window, and anything that doesn't fit the booked coverage length.

// Keep in sync with MIN_NOTICE_HOURS in the backend (config/platform.php).
const MIN_NOTICE_HOURS = 5;

const toYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromYmd = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fmt12 = (t: string) => { const [hh, mm] = t.split(":").map(Number); return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh >= 12 ? "PM" : "AM"}`; };

type DayStatus = "past" | "booked" | "partial" | "available" | "unknown";

type Props = {
  bookingId: string;
  photographerId?: string;
  /** Standard packages: the package id. Custom packages: leave undefined and pass durationMinutes. */
  packageId?: number;
  /** Booked coverage length in minutes (used for custom packages, where there is no fixed package). */
  durationMinutes?: number;
  /** The booking's current date (YYYY-MM-DD). It stays pickable so the client can change only the time. */
  currentDate: string;
  currentTime: string;
  date: string;
  time: string;
  onDate: (ymd: string) => void;
  onTime: (t: string) => void;
};

export default function ChangeSchedulePicker({
  bookingId, photographerId, packageId, durationMinutes, currentDate, currentTime, date, time, onDate, onTime,
}: Props) {
  const selected = date ? fromYmd(date) : undefined;
  const [viewMonth, setViewMonth] = useState<Date>(selected ?? (currentDate ? fromYmd(currentDate) : new Date()));
  const monthStr = `${viewMonth.getFullYear()}-${String(viewMonth.getMonth() + 1).padStart(2, "0")}`;

  const { data: month, isLoading: loadingMonth } = useMonthAvailability(
    photographerId,
    monthStr,
    packageId,
    packageId ? undefined : durationMinutes,
    undefined
  );

  const statusOf = (d: Date): DayStatus => {
    const today = new Date(new Date().setHours(0, 0, 0, 0));
    if (d < today) return "past";
    const ymd = toYmd(d);
    const st = (month as Record<string, string> | undefined)?.[ymd];
    // This booking's own day: other days' bookings may fill it, but the client must still be able to move
    // the time within it. The server's start-time list is the final word.
    const isOwnDay = ymd === currentDate;
    if (st === "unavailable" || st === "booked" || st === "fully_booked") return isOwnDay ? "partial" : "booked";
    if (st === "partial" || st === "partially_booked") return "partial";
    if (st === "available") return "available";
    if (isOwnDay) return "partial";
    // No answer for this day. While loading, wait. If the lookup never answered, don't lock the client
    // out of the form: the server still checks every start time below.
    return loadingMonth ? "unknown" : "available";
  };

  const slotsQuery = useRescheduleSlots(bookingId, date, !!date);
  const times = useMemo(
    () => [...((slotsQuery.data as string[] | undefined) ?? [])].sort(),
    [slotsQuery.data]
  );
  const byPeriod = useMemo(() => {
    const g = { am: [] as string[], pm: [] as string[] };
    for (const t of times) (Number(t.slice(0, 2)) < 12 ? g.am : g.pm).push(t);
    return g;
  }, [times]);

  const [period, setPeriod] = useState<"am" | "pm">("am");
  useEffect(() => {
    if (time && times.some((t) => t.slice(0, 5) === time.slice(0, 5))) {
      setPeriod(Number(time.slice(0, 2)) < 12 ? "am" : "pm");
    } else if (byPeriod.am.length) setPeriod("am");
    else if (byPeriod.pm.length) setPeriod("pm");
  }, [date, byPeriod.am.length, byPeriod.pm.length, time, times]);

  // Drop a picked time that is no longer offered (e.g. the notice window moved past it).
  useEffect(() => {
    if (!time || slotsQuery.isLoading || slotsQuery.isFetching) return;
    if (!times.some((t) => t.slice(0, 5) === time.slice(0, 5))) onTime("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [times, slotsQuery.isLoading, slotsQuery.isFetching]);

  const PERIODS = [
    { key: "am" as const, label: "AM", dot: "bg-amber-500" },
    { key: "pm" as const, label: "PM", dot: "bg-indigo-400" },
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-x-3 gap-y-1 text-[11px] flex-wrap">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-primary/20 border border-primary/40" /> Available</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500/20 border border-amber-500/60" /> Partially booked</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-destructive/20 border border-destructive/60" /> Fully booked / blocked</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-muted border border-border" /> Past</span>
        {loadingMonth && (
          <span className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="w-3 h-3 animate-spin" /> Checking…</span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-start">
        <div className="shrink-0">
          <Calendar
            mode="single"
            selected={selected}
            month={viewMonth}
            onMonthChange={setViewMonth}
            onSelect={(d) => { if (d) { onDate(toYmd(d)); onTime(""); } }}
            disabled={(d) => { const s = statusOf(d); return s === "past" || s === "booked" || s === "unknown"; }}
            modifiers={{
              past: (d) => statusOf(d) === "past",
              booked: (d) => statusOf(d) === "booked",
              partial: (d) => statusOf(d) === "partial",
              unknown: (d) => statusOf(d) === "unknown",
            }}
            modifiersClassNames={{
              past: "pointer-events-none !text-muted-foreground/40 !bg-transparent cursor-not-allowed",
              booked: "relative isolate pointer-events-none !text-destructive !opacity-100 !bg-transparent !font-semibold line-through cursor-not-allowed before:content-[''] before:absolute before:left-1/2 before:top-1/2 before:-z-10 before:h-8 before:w-8 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-destructive/15",
              partial: "relative isolate !text-amber-700 dark:!text-amber-400 !bg-transparent !font-semibold before:content-[''] before:absolute before:left-1/2 before:top-1/2 before:-z-10 before:h-8 before:w-8 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:!bg-amber-500/15",
              unknown: "pointer-events-none !text-muted-foreground/40 !bg-transparent cursor-not-allowed",
            }}
            className="rounded-xl border pointer-events-auto p-2"
            classNames={{
              day: "h-8 w-8 text-center text-sm p-0 relative rounded-full focus-within:relative focus-within:z-20",
              day_button: "h-8 w-8 p-0 inline-flex items-center justify-center rounded-full font-normal transition-colors duration-150 hover:bg-primary/10 hover:text-foreground disabled:pointer-events-none disabled:hover:bg-transparent",
              selected: "relative isolate bg-transparent text-primary font-semibold ring-1 ring-primary/40 rounded-full before:content-[''] before:absolute before:left-1/2 before:top-1/2 before:-z-10 before:h-7 before:w-7 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-primary/20",
              today: "bg-transparent text-foreground ring-1 ring-primary/30 rounded-full",
            }}
            showOutsideDays
          />
        </div>

        <div className="flex-1 min-w-0 w-full rounded-xl border border-border p-3">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="w-3.5 h-3.5 text-primary" />
            <p className="font-medium text-xs">Start time</p>
            {!!date && !slotsQuery.isLoading && times.length > 0 && (
              <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                {times.length} open
              </span>
            )}
          </div>

          {!date ? (
            <p className="text-[11px] text-muted-foreground">
              Now: {currentDate} at {fmt12(currentTime)}. Pick a date (the same day works for a time-only change), then a start time.
            </p>
          ) : slotsQuery.isLoading ? (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" /> Checking available times…
            </p>
          ) : times.length === 0 ? (
            <p className="text-[11px] text-destructive">No start times are open on this date. Try another date.</p>
          ) : (
            <>
              <p className="text-[10px] text-muted-foreground mb-2">At least {MIN_NOTICE_HOURS} hours' advance notice.</p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-muted/60 mb-2">
                {PERIODS.map((p) => {
                  const n = byPeriod[p.key].length;
                  return (
                    <button
                      key={p.key} type="button" disabled={n === 0} onClick={() => setPeriod(p.key)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 py-1 rounded-full text-xs font-medium transition-all",
                        period === p.key ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                          : n === 0 ? "text-muted-foreground/40 cursor-not-allowed" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span className={cn("w-1.5 h-1.5 rounded-full", p.dot)} />{p.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {byPeriod[period].map((t) => (
                  <button
                    key={t} type="button" onClick={() => onTime(t)}
                    className={cn(
                      "h-8 px-1 rounded-full border text-[12px] font-medium whitespace-nowrap transition-all active:scale-[0.97]",
                      time.slice(0, 5) === t.slice(0, 5)
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : "border-border bg-background hover:border-primary/50 hover:bg-primary/5"
                    )}
                  >
                    {fmt12(t.slice(0, 5))}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
