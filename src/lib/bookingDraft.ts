/**
 * The unfinished booking form, saved on this device.
 * One draft per client and per photographer.
 */
const PREFIX = "snapbulan:booking-draft:v1:";

/** A draft that has not changed for this long is deleted. */
export const DRAFT_MAX_AGE_DAYS = 7;
const MAX_AGE_MS = DRAFT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

export interface BookingDraft<Session = unknown> {
  step: number;
  packageMode: "fixed" | "custom";
  // Saved as IDs, not list positions, in case the photographer reorders or removes items.
  packageId: number | null;
  addOnIds: string[];
  customExtraIds: string[];
  customHours: number | null;
  customPeople: string;
  date: string; // "YYYY-MM-DD" or ""
  startTime: string;
  endTime: string;
  showMultiSchedule: boolean;
  additionalSchedules: Session[];
  sessionCustomHours: Record<string, number>;
  eventType: string;
  specificEventType: string;
  locationType: string;
  eventAddress: string;
  provinceId: number | null;
  cityMunicipalityId: number | null;
  barangayId: number | null;
  guestCount: string;
  notes: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
}

const draftKey = (userId: string, photographerId: string) => `${PREFIX}${userId}:${photographerId}`;

export function loadBookingDraft<Session>(userId: string, photographerId: string): BookingDraft<Session> | null {
  try {
    const raw = localStorage.getItem(draftKey(userId, photographerId));
    if (!raw) return null;
    const saved = JSON.parse(raw) as { savedAt: number; draft: BookingDraft<Session> };
    if (!saved.draft || Date.now() - saved.savedAt > MAX_AGE_MS) {
      removeBookingDraft(userId, photographerId);
      return null;
    }
    return saved.draft;
  } catch {
    return null;
  }
}

export function saveBookingDraft<Session>(userId: string, photographerId: string, draft: BookingDraft<Session>): void {
  try {
    const key = draftKey(userId, photographerId);
    const previous = localStorage.getItem(key);
    // Only a real change restarts the 7-day clock; reopening the page does not.
    if (previous && JSON.stringify(JSON.parse(previous).draft) === JSON.stringify(draft)) return;
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), draft }));
  } catch {
    // Storage is unavailable (e.g. blocked by the browser). The form still works.
  }
}

export function removeBookingDraft(userId: string, photographerId: string): void {
  try {
    localStorage.removeItem(draftKey(userId, photographerId));
  } catch {
    // ignore
  }
}

/** Used on logout, because drafts contain contact details and an address. */
export function removeAllBookingDrafts(userId: string): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`${PREFIX}${userId}:`))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}