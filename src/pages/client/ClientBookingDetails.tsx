import { useParams, Link } from "react-router-dom";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { useRole } from "@/contexts/RoleContext";
import { useBookings, useRequestBookingCancellation, useReportBookingNonCompletion, useDisputeBookingNonCompletion, useRequestBookingReschedule, useRequestBookingModification, useModifyBooking, useRequestBookingExtension, useRescheduleSlots, useConfirmBookingCompletion } from "@/hooks/useBookings";
import { usePhotographer } from "@/hooks/usePhotographers";
import { usePaymentsForBooking } from "@/hooks/useClientPayments";
import { useMyReviews, useSubmitReview } from "@/hooks/useReviews";
import { useToast } from "@/hooks/use-toast";
import toast from "react-hot-toast";
import { useQueryClient } from "@tanstack/react-query";
import { bookingService } from "@/services/bookingService";
import { NoShowCase } from "@/components/booking/NoShowCase";
import { cn, getInitials, formatGcashRef } from "@/lib/utils";
import { formatDateOnly, formatSubmittedAt } from "@/lib/bookingTime";
import {
  Calendar, Clock, MapPin, ArrowLeft,
  AlertCircle, ChevronDown, X, CalendarPlus, FileX, Edit3, Loader2, Sparkles, Receipt,
  CheckCircle2, Camera, FolderOpen, Users, Globe, Phone, Mail, Star, AlertTriangle, type LucideIcon
} from "lucide-react";
import { FaFacebook as Facebook, FaInstagram as Instagram } from "react-icons/fa";
import { useState, useMemo } from "react";
import { SlotOfferCard } from "@/components/booking/SlotOfferCard";
// BUDGETING (disabled for now): import { BudgetRequestPanel } from "@/components/booking/BudgetRequestPanel";
import ChangeSchedulePicker from "@/components/booking/ChangeSchedulePicker";
import ChangeLocationFields, { emptyChangeLoc, type ChangeLoc } from "@/components/booking/ChangeLocationFields";
import { ServiceProgressTracker, SERVICE_PROGRESS_STEPS, getCurrentStepIndex } from "@/components/booking/ServiceProgressTracker";

type RequestType = "reschedule" | "cancel" | "modify" | null;

const CARD = "bg-card rounded-2xl border border-border/50 card-shadow";

const PILL_TONES = {
  good: "text-emerald-700 border-emerald-200 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/10",
  warn: "text-amber-700 border-amber-200 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/10",
  muted: "text-muted-foreground border-border bg-muted/50",
  bad: "text-destructive border-destructive/30 bg-destructive/10",
} as const;

// "2026-10-22" -> "Thu, Oct 22, 2026". Display only, the stored value is never changed.
const formatDate = (dateString?: string) => {
  if (!dateString) return "";
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(dateString);
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return d.toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};

const InfoItem = ({ Icon, label, children }: { Icon: LucideIcon; label: string; children: React.ReactNode }) => (
  <div className="flex items-start gap-3">
    <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
      <Icon className="w-4 h-4 text-primary" />
    </div>
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm font-medium text-foreground break-words">{children}</div>
    </div>
  </div>
);

const BreakdownRow = ({ label, value, strong }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean }) => (
  <div className={cn("flex justify-between items-center gap-3", strong && "font-semibold text-foreground")}>
    <span className={cn(!strong && "text-muted-foreground")}>{label}</span>
    <span className={cn("tabular-nums", !strong && "font-medium text-foreground")}>{value}</span>
  </div>
);

const RESCHEDULE_MODIFY_ENABLED = true;

const formatPrice = (price: number) => {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(price);
};

// Display-only — never mutates the stored value, just renders "23:00:00" as "11:00 PM"
const formatTime = (timeString: string) => {
  if (!timeString) return "";
  const match = timeString.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return timeString;
  const hours = parseInt(match[1], 10);
  const minutes = match[2];
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${period}`;
};
export default function BookingDetails() {
  const { id } = useParams<{ id: string }>();
  const { user } = useRole();
  const { data: bookings = [], isLoading: isBookingsLoading } = useBookings(user?.email);

  const { data: payments = [] } = usePaymentsForBooking(id);
  const { data: myReviews = [] } = useMyReviews();
  const submitReviewMutation = useSubmitReview();
  const { toast } = useToast();
   const cancelMutation = useRequestBookingCancellation();
  const confirmCompletion = useConfirmBookingCompletion();
  const [showConfirmComplete, setShowConfirmComplete] = useState(false);
  const reportNonCompletion = useReportBookingNonCompletion();
  const disputeNonCompletion = useDisputeBookingNonCompletion();
  const [disputeText, setDisputeText] = useState("");
  const [showDispute, setShowDispute] = useState(false);
  const [showNoShowModal, setShowNoShowModal] = useState(false);
  const [noShowStatement, setNoShowStatement] = useState("");
  const [noShowConfirmed, setNoShowConfirmed] = useState(false);
  const [noShowFiles, setNoShowFiles] = useState<File[]>([]);
  const [noShowError, setNoShowError] = useState("");
  const [isReportingNoShow, setIsReportingNoShow] = useState(false);
  const queryClient = useQueryClient();
  const rescheduleMutation = useRequestBookingReschedule();
  const modifyMutation = useRequestBookingModification();
  const directModifyMutation = useModifyBooking();  const extensionMutation = useRequestBookingExtension();
  const isSubmittingRequest = cancelMutation.isPending || rescheduleMutation.isPending || modifyMutation.isPending || directModifyMutation.isPending;
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");

  const [showExtensionModal, setShowExtensionModal] = useState(false);
  const [extensionHours, setExtensionHours] = useState(1);
  // undefined = not yet chosen (only relevant when booking.schedules.length > 1,
  // which forces an explicit choice); null = the primary schedule itself
  // (also a valid, deliberate choice — not the same as "unset").
  const [extensionScheduleId, setExtensionScheduleId] = useState<string | null | undefined>(undefined);

  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [requestFormType, setRequestFormType] = useState<RequestType>(null);
  const [reason, setReason] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  // Modify = event details only (address, guest count, notes). Date/time -> Reschedule,
  // extra hours -> Request Additional Coverage, package/add-ons/location type -> cancel and rebook.
  const [modGuestCount, setModGuestCount] = useState("");
  const [modAddress, setModAddress] = useState("");
  const [modLoc, setModLoc] = useState<ChangeLoc>(emptyChangeLoc);
  const [modNotes, setModNotes] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");
  const [rescheduleKind, setRescheduleKind] = useState<"standard" | "weather" | "venue" | "agreed">("standard");
  const [isConfirming, setIsConfirming] = useState(false);

  const booking: any = bookings.find((b) => String(b.id) === String(id));
  const { data: photographer } = usePhotographer(booking?.photographerId);
  const hasVerifiedPayment = payments.some((p) => !!p.verifiedAt);

  // Modification Timing Rule: Up to 7 days before event date, AND only
  // before the service has actually started (serviceStatus is still unset —
  // event_day/editing/delivered all mean the service has begun). Cancellation
  // eligibility is a separate, backend-enforced rule, below.
  
  
  
  
  
  // Start times the photographer is actually free for this booking's length (checked by the server).
  const rescheduleSlotsQuery = useRescheduleSlots(
    booking?.id ? String(booking.id) : undefined,
    rescheduleDate,
    requestFormType === "modify" && requestModalOpen
  );

  const modifyBlockedReason = useMemo(() => {
    if (!booking?.date) return "This booking has no event date.";
    if (booking.serviceStatus && booking.serviceStatus !== "upcoming") {
      return "Changes aren't available once the service has started.";
    }
    const [y, m, d] = booking.date.split("-").map(Number);
    const eventDay = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((eventDay.getTime() - today.getTime()) / 86400000);
    if (diffDays < 0) {
      return "This event date has already passed.";
    }
    return null;
  }, [booking?.date, booking?.serviceStatus]);
  const canModifyDetails = booking?.allowedActions ? booking.allowedActions.can_modify : modifyBlockedReason === null;
  const canRescheduleBooking = booking?.allowedActions ? booking.allowedActions.can_reschedule : modifyBlockedReason === null;

  if (isBookingsLoading && !booking) {
    return (
      <DashboardLayout>
        <div className="max-w-3xl mx-auto py-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
          Loading booking…
        </div>
      </DashboardLayout>
    );
  }

  if (!booking) {
    return (
      <DashboardLayout>
        <div className="max-w-3xl mx-auto py-16 text-center">
          <p className="text-muted-foreground">Booking not found or you lack authorized access.</p>
          <Link to="/bookings" className="mt-4 inline-block">
            <Button variant="outline" size="sm">Back to Bookings</Button>
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const isCustom = booking.packageType === "custom";
  // Pending / Waitlisted: details are saved right away, no photographer approval, no reason needed.
  const isDirectEdit = requestFormType === "modify" && (booking.status === "pending" || booking.status === "waitlisted");
  // Confirmed bookings with a single schedule can also move date/time (needs the photographer's approval).
  const showPicker = requestFormType === "modify" && booking.status === "confirmed" && (!booking.schedules || booking.schedules.length <= 1);
  const bookingLocType = String((booking as any).locationType ?? "").toLowerCase().trim().replace(/[\s_]+/g, "_");
  const bookedMinutes: number | undefined = (() => {
    if (!booking.startTime || !booking.endTime) return undefined;
    const toMin = (t: string) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
    const mins = toMin(booking.endTime) - toMin(booking.startTime);
    return mins > 0 ? mins : undefined;
  })();
  const reasonField = (
    <div className={cn("col-span-2 space-y-2", isDirectEdit && "hidden")}>
      <label className="text-xs font-semibold">Reason / Notes{!isDirectEdit && <span className="text-destructive"> *</span>}</label>
      <textarea required={!isDirectEdit} placeholder="Please explain your request in detail..." value={reason} onChange={(e) => setReason(e.target.value)} className="flex min-h-[64px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none" />
    </div>
  );
  // booking.dueNow already IS the remaining balance owed (bookingService maps it
  // straight from raw.remaining_balance) — don't subtract it from subtotal again.
  const remainingBalance = booking.status === "completed" ? 0 : booking.dueNow;
  const amountPaid = Math.max(0, booking.subtotal - remainingBalance);
  // Any request still waiting for the photographer: cancellation, reschedule or modification.
  const hasActiveRequest =
    !!booking.hasActiveRequest ||
    !!(booking.rescheduleInfo && !booking.rescheduleInfo.decision) ||
    !!(booking.modificationInfo && !booking.modificationInfo.decision);
  // Nothing paid yet = cancelling is instant. Otherwise it is a request the photographer answers.
  const cancelsImmediately = !["pending_verification", "partially_paid", "fully_paid"].includes(booking.paymentStatus ?? "");
  // Scheduled start of the booking.
  const noShowStartAt = (() => {
    if (!booking.date || !booking.startTime) return null;
    const [y, m, d] = String(booking.date).split("-").map(Number);
    const [hh, mm] = String(booking.startTime).split(":").map(Number);
    return new Date(y, m - 1, d, hh || 0, mm || 0);
  })();
  const hasStarted = !!noShowStartAt && new Date() >= noShowStartAt;
  const serviceTooFarAlong = ["delivered", "completed"].includes(booking.serviceStatus ?? "");
    const noShowAlreadyReported = !!booking.nonCompletionReason || booking.nonCompletionState === "overturned";
  // Only after the start time, never once Delivered, and only once per booking.
  const canReportNoShow = booking.allowedActions
    ? booking.allowedActions.can_report_photographer_no_show
    : booking.status === "confirmed" && hasStarted && !noShowAlreadyReported;
  const noShowDeadline: Date | null = booking.allowedActions?.no_show_report_deadline
    ? new Date(booking.allowedActions.no_show_report_deadline)
    : null;
  const noShowReportExpired = !!booking.allowedActions?.no_show_report_expired;
  // A photographer no-show can be reviewed only after the admin confirms it.
  const noShowBlocksReview =
    booking.nonCompletionReason === "photographer_no_show" && booking.nonCompletionState !== "upheld";
  // Matches RequestBookingCancellationAction / Booking::isEligibleForCancellationRequest:
  // Pending is always cancellable; Confirmed only before the service has
  // started (serviceStatus unset or Upcoming — event_day/editing/delivered/
  // completed all mean the service has begun and cancellation is no longer
  // available).
  const canRequestCancellation = booking.allowedActions
    ? booking.allowedActions.can_cancel
    : booking.status === "pending" ||
      (booking.status === "confirmed" && (!booking.serviceStatus || booking.serviceStatus === "upcoming"));

  const customBuild = booking.customBuild || {
    baseFee: 5000,
    editedPhotos: { label: "500 Edited Photos", price: 2000 },
    photographers: { label: "3 Photographers", price: 3000 },
    rawFiles: { price: 1000 },
    secondLocation: { price: 2000 },
    delivery: { label: "Express Delivery", price: 2000 }
  };

  const handleOpenForm = (type: RequestType, kind: "standard" | "weather" | "venue" | "agreed" = "standard") => {
    setRequestFormType(type);
    setRescheduleKind(kind);
    setIsConfirming(false);
    setReason("");
    setPreferredDate("");
    setModGuestCount("");
    setModAddress("");
    setModLoc(emptyChangeLoc);
    setModNotes("");
    setRescheduleDate("");
    setRescheduleTime("");
    setRequestModalOpen(true);
  };

  const handleRequestExtension = async () => {
    try {
      const effectiveScheduleId = (booking.schedules && booking.schedules.length > 1) ? extensionScheduleId : null;
      await extensionMutation.mutateAsync({ id: booking.id, additionalHours: extensionHours, scheduleId: effectiveScheduleId });
      toast({
        title: "Extension requested",
        description: "Your request for additional coverage has been sent to the photographer for approval.",
      });
      setShowExtensionModal(false);
      setExtensionHours(1);
      setExtensionScheduleId(undefined);
    } catch (err: any) {
      toast({ title: "Couldn't request extension", description: err?.message ?? "Please try again.", variant: "destructive" });
    }
  };

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (requestFormType === "modify" && rescheduleDate && !rescheduleTime) {
      toast({ title: "Pick a start time", description: "Choose one of the available start times for the new date.", variant: "destructive" as never });
      return;
    }
    if (requestFormType === "reschedule" && (!rescheduleDate || !rescheduleTime)) {
      toast({ title: "Pick a new date and time", description: "Choose a date, then one of the available start times.", variant: "destructive" as never });
      return;
    }
    if (requestFormType === "modify" && (isCustom || !modGuestCount.trim()) && !modAddress.trim() && !modNotes.trim() && !rescheduleDate && !modLoc.provinceId) {
      toast({ title: "Nothing to change", description: "Fill in at least one detail you want to update.", variant: "destructive" as never });
      return;
    }
    if (requestFormType === "modify" && modLoc.provinceId) {
      if (!modLoc.cityId || !modLoc.barangayId) {
        toast({ title: "Complete the new venue area", description: "Pick the province, city / municipality and barangay.", variant: "destructive" as never });
        return;
      }
      if (!modAddress.trim()) {
        toast({ title: "Add the specific address", description: "Enter the street, building or venue name for the new area.", variant: "destructive" as never });
        return;
      }
    }
    if (requestFormType === "modify" && !isDirectEdit && !reason.trim()) {
      toast({ title: "Add a reason", description: "Tell the photographer why you want this change.", variant: "destructive" as never });
      return;
    }
    setIsConfirming(true);
  };

  const handleFinalSubmit = async () => {
    if (!requestFormType) return;

    try {
      if (requestFormType === "cancel") {
        const cancelled: any = await cancelMutation.mutateAsync({ id: booking.id, reason });
        toast({
          title: cancelled?.status === "cancelled" ? "Booking cancelled" : "Cancellation requested",
          description: cancelled?.status === "cancelled"
            ? "Your booking has been cancelled and the photographer was notified."
            : "Your cancellation request has been sent to the photographer. They will approve or decline it.",
        });
      } else if (requestFormType === "reschedule") {
        const datePart = rescheduleDate;
        const timePart = rescheduleTime;
        await rescheduleMutation.mutateAsync({ id: booking.id, eventDate: datePart, startTime: timePart, reason, type: rescheduleKind });
        toast({
          title: "Reschedule requested",
          description: "Your requested date and time was sent to the photographer. They will approve or decline it.",
        });
      } else if (requestFormType === "modify") {
        const changes: { guest_count?: number; event_address?: string; special_requests?: string; event_date?: string; start_time?: string; province_id?: number; city_municipality_id?: number; barangay_id?: number } = {};
        if (!isCustom && modGuestCount.trim() !== "") changes.guest_count = Number(modGuestCount);
        if (modAddress.trim() !== "") changes.event_address = modAddress.trim();
        if (modNotes.trim() !== "") changes.special_requests = modNotes.trim();
        if (modLoc.provinceId && modLoc.cityId && modLoc.barangayId) {
          changes.province_id = modLoc.provinceId; changes.city_municipality_id = modLoc.cityId; changes.barangay_id = modLoc.barangayId;
        }
        if (rescheduleDate && rescheduleTime) { changes.event_date = rescheduleDate; changes.start_time = rescheduleTime; }
        if (booking.status === "pending" || booking.status === "waitlisted") {
          await directModifyMutation.mutateAsync({ id: booking.id, payload: changes });
        } else {
          await modifyMutation.mutateAsync({ id: booking.id, changes, reason });
        }
        toast({
          title: booking.status === "confirmed" ? "Change requested" : "Details updated",
          description: booking.status === "confirmed" ? "Your request was sent to the photographer. They will approve or decline it." : "The photographer will see your latest details.",
        });
      }
      setRequestModalOpen(false);
      setRequestFormType(null);
      setIsConfirming(false);
    } catch (error) {
      toast({
        title: "Something went wrong",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive" as never,
      });
    }
  };
  const handleConfirmCompletion = () => {
    confirmCompletion.mutate(booking.id, {
      onSuccess: () => {
        setShowConfirmComplete(false);
        toast({ title: "Booking completed", description: "Thanks for confirming. You can now leave a review." });
      },
      onError: (e: any) =>
        toast({ title: "Couldn't complete booking", description: e?.message ?? "Please try again.", variant: "destructive" as never }),
    });
  };
  const handleSubmitNoShowReport = async () => {
    if (noShowStatement.trim().length < 20) {
      setNoShowError("Please describe what happened (at least 20 characters).");
      return;
    }
    if (noShowFiles.length === 0) {
      setNoShowError("Please attach at least one photo, screenshot or PDF as evidence.");
      return;
    }
    if (!noShowConfirmed) {
      setNoShowError("Please confirm that your report is honest and accurate.");
      return;
    }
    setNoShowError("");
    setIsReportingNoShow(true);
    try {
      await bookingService.reportNonCompletion(booking.id, "photographer_no_show", noShowStatement.trim(), noShowFiles);
      await queryClient.invalidateQueries();
      setShowNoShowModal(false);
      setNoShowStatement("");
      setNoShowFiles([]);
      setNoShowConfirmed(false);
      toast({ title: "Report submitted", description: "Your report was sent to an admin for review. Your booking is not cancelled." });
    } catch (e: any) {
      setNoShowError(e?.message ?? "Couldn't submit the report. Please try again.");
    } finally {
      setIsReportingNoShow(false);
    }
  };

  const isToday = (dateString: string) => {
    try {
      return new Date().toDateString() === new Date(dateString).toDateString();
    } catch {
      return false;
    }
  };

  const currentStep = getCurrentStepIndex(booking);

  // ---- Display-only values for the simplified layout (no new requests, no new data) ----
  const showProgress = !["cancelled", "rejected", "expired", "no_show"].includes(booking.status);
  const canManage = showProgress && booking.status !== "completed";
  const paidShown = booking.status === "confirmed" || booking.status === "completed" ? amountPaid : 0;
  const isPaidInFull = booking.paymentStatus === "fully_paid" || (remainingBalance <= 0 && paidShown > 0);
  const paidPercent = booking.subtotal > 0 ? Math.min(100, (paidShown / booking.subtotal) * 100) : 0;
  const showPayNow = booking.status === "confirmed" && booking.paymentStatus === "pending" && !booking.awaitingOfferAcceptance;
  const canReview = !!booking.isReviewable && !noShowBlocksReview && !myReviews.some((r) => r.bookingId === String(booking.id));
  const pendingRequestTitle = booking.hasActiveRequest
    ? "Cancellation request pending"
    : booking.rescheduleInfo && !booking.rescheduleInfo.decision
    ? "Reschedule request pending"
    : "Modification request pending";

  // ONE status pill instead of several badges, banners and repeated labels.
  const statusPill: { label: string; tone: keyof typeof PILL_TONES; Icon: LucideIcon; spin?: boolean } | null = (() => {
    if (hasActiveRequest) return { label: "Request pending", tone: "warn", Icon: AlertCircle };
    if (booking.status === "cancelled") return { label: "Cancelled", tone: "bad", Icon: X };
    if (booking.status === "waitlisted" && booking.awaitingOfferAcceptance) return { label: "Offer available", tone: "warn", Icon: Clock };
    if (booking.status === "waitlisted") return { label: "Waitlisted", tone: "warn", Icon: Clock };
    if (booking.status === "pending") return { label: "Waiting for approval", tone: "muted", Icon: Clock };
    if (booking.status === "expired") return { label: "Expired", tone: "muted", Icon: Clock };
    if (booking.status === "completed") return { label: "Completed", tone: "good", Icon: CheckCircle2 };
    if (booking.status === "confirmed" && booking.awaitingOfferAcceptance) return { label: "Offer available", tone: "warn", Icon: Clock };
    if (booking.status === "confirmed" && booking.paymentStatus === "pending") return { label: "Payment due", tone: "warn", Icon: Clock };
    if (booking.status === "confirmed" && booking.paymentStatus === "pending_verification") return { label: "Payment under review", tone: "muted", Icon: Loader2, spin: true };
    if (booking.status === "confirmed") return { label: "Confirmed", tone: "good", Icon: CheckCircle2 };
    return null;
  })();
  const StatusIcon = statusPill?.Icon;

  const showEventChip =
    !!booking.eventType &&
    !String(booking.packageName ?? "").toLowerCase().includes(String(booking.eventType).toLowerCase());

  const customComponents: { label: string; price: number }[] = (booking.customBuild as any)?.components ?? [];
  const inclusions: { Icon: LucideIcon; label: string }[] = isCustom
    ? customComponents.length > 0
      ? customComponents.map((c) => ({ Icon: CheckCircle2, label: c.label }))
      : [{ Icon: Sparkles, label: "See the price breakdown for your selections" }]
    : [
        { Icon: Camera, label: `${booking.packagePhotos || "300"} edited photos` },
        { Icon: FolderOpen, label: "RAW files included" },
        { Icon: Clock, label: "30-day delivery" },
      ];

  // Only offer actions that are actually available right now.
  const canShowReschedule = false; // merged into "Request change"
  const canShowModify = RESCHEDULE_MODIFY_ENABLED && canModifyDetails;
  const canShowExtension = false;
  const canShowPostpone = false; // merged into "Request change"
  const showNoShow = booking.status === "confirmed" && !noShowAlreadyReported && !serviceTooFarAlong && canReportNoShow;
  const hasAnyAction = canShowReschedule || canShowModify || canShowExtension || canShowPostpone || canRequestCancellation || showNoShow;
  const hasChangeActions = canShowReschedule || canShowModify || canShowExtension || canShowPostpone || (!!modifyBlockedReason && (!canShowReschedule || !canShowModify));
  const canReportProblem = booking.status !== "completed";
  const hasDangerActions = canRequestCancellation || showNoShow || canReportProblem || (booking.status === "confirmed" && !noShowAlreadyReported && noShowReportExpired);

  const fallbackName: string = typeof booking?.photographerName === "string" && booking.photographerName.trim() !== ""
    ? booking.photographerName
    : "studio";

  // The system doesn't collect phone/email for photographers — confirmed against
  // PhotographerProfile.tsx, which only ever renders p.socials (facebook/instagram/website).
  // Mirror that here rather than showing contact fields that don't exist.
  const socialLinks = [
    { url: photographer?.socials?.facebook, Icon: Facebook, label: "Facebook" },
    { url: photographer?.socials?.instagram, Icon: Instagram, label: "Instagram" },
    { url: photographer?.socials?.website, Icon: Globe, label: "Website" },
  ].filter((s): s is { url: string; Icon: typeof Facebook; label: string } => !!s.url);
  
  return (
    <DashboardLayout>
      <div className="max-w-5xl mx-auto space-y-4 pb-8 animate-fade-up">
        {/* Header — title, ONE status pill, and at most one primary action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/bookings">
              <Button variant="outline" size="icon" className="h-9 w-9 rounded-xl shrink-0" aria-label="Back to bookings">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Booking #{booking.id}</p>
              <h1 className="text-xl font-bold font-heading -mt-0.5 truncate">
                {isCustom ? "Customized Package" : booking.packageName}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {statusPill && StatusIcon && (
              <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold border rounded-full px-3 py-1.5", PILL_TONES[statusPill.tone])}>
                <StatusIcon className={cn("w-3.5 h-3.5", statusPill.spin && "animate-spin")} /> {statusPill.label}
              </span>
            )}
            {!hasActiveRequest && showPayNow && (
              <Link to={`/booking/${booking.id}/pay`}>
                <Button size="sm" className="text-xs rounded-full bg-primary">Pay Now</Button>
              </Link>
            )}
            {!hasActiveRequest && canReview && (
              <Button size="sm" className="text-xs rounded-full gap-1.5 bg-amber-600 hover:bg-amber-700 text-white" onClick={() => setShowReviewModal(true)}>
                <Star className="w-3.5 h-3.5" /> Review & Rate
              </Button>
            )}
          </div>
        </div>

        {booking.status === "cancelled" && !booking.nonCompletionReason && (
          <div className="bg-destructive/10 p-4 rounded-2xl border border-destructive/30 space-y-1">
            <p className="text-sm font-semibold text-destructive">
              {booking.isDeclined
                ? "Booking Request Declined"
                : booking.cancelledBy === "photographer"
                ? "Cancelled by the Photographer"
                : booking.cancelledBy === "admin"
                ? "Cancelled by an Administrator"
                : "Booking Cancelled"}
            </p>
            {(booking.isDeclined ? booking.rejectionReason : booking.cancellationReason) && (
              <p className="text-xs text-muted-foreground">Reason: “{booking.isDeclined ? booking.rejectionReason : booking.cancellationReason}”</p>
            )}
          </div>
        )}

   <SlotOfferCard booking={booking} />
   {/* BUDGETING (disabled for now): <BudgetRequestPanel booking={booking} /> */}

   {booking.statusNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            {booking.statusNotice}
          </div>
        )}

        {booking.status !== "cancelled" && booking.cancellationDecision === "rejected" && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            Your cancellation request was declined — the booking is still active.
            {booking.cancellationDeclineReason && (
              <span className="block mt-1">Reason: “{booking.cancellationDeclineReason}”</span>
            )}
          </div>
        )}
        {booking.status !== "cancelled" && booking.rescheduleInfo?.decision && (
          <div className={`rounded-xl border p-4 text-sm ${booking.rescheduleInfo.decision === "approved" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
            {booking.rescheduleInfo.decision === "approved"
              ? "Your reschedule request was approved — the booking moved to the new date and time."
              : "Your reschedule request was declined — the booking keeps its original date and time."}
          </div>
        )}
        {Array.isArray(booking.rescheduleHistory) && booking.rescheduleHistory.length > 0 && (
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs space-y-1">
            <p className="font-semibold text-foreground">Schedule changes</p>
            {booking.rescheduleHistory.map((h: any, i: number) => (
              <p key={i} className="text-muted-foreground">
                {h.original_event_date} {formatTime(h.original_start_time)} → {h.new_event_date} {formatTime(h.new_start_time)}
                {h.type !== "standard" ? ` (${h.type === "weather" ? "weather" : h.type === "venue" ? "venue" : "agreed"} postponement)` : ""}
                {h.reason ? ` — “${h.reason}”` : ""}
              </p>
            ))}
          </div>
        )}
        {booking.status !== "cancelled" && booking.modificationInfo?.decision && (
          <div className={`rounded-xl border p-4 text-sm ${booking.modificationInfo.decision === "approved" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
            {booking.modificationInfo.decision === "approved"
              ? "Your request to update the booking details was approved."
              : "Your request to update the booking details was declined — the booking stays as it was."}
          </div>
        )}

         {(booking.nonCompletionReason || booking.nonCompletionState === "overturned" || booking.nonCompletionState === "inconclusive") && (
          <NoShowCase booking={booking} viewer="client" />
        )}

        {/* Service progress — one tracker, one sentence. No badge or banner repeating the same stage. */}
        {showProgress && (
          <div className={cn(CARD, "p-4 sm:p-5")}>
            <h2 className="font-heading font-semibold text-sm mb-2">Service progress</h2>

            <ServiceProgressTracker booking={booking} />

            <p className="mt-4 text-sm text-center text-muted-foreground">
              {currentStep >= 0
                ? SERVICE_PROGRESS_STEPS[currentStep].description
                : "Once your payment is confirmed, your service progress will appear here."}
            </p>

            {booking.allowedActions?.can_confirm_completion && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Happy with your photos?</p>
                <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-300/80">
                  Confirm to complete this booking now.{" "}
                  {noShowDeadline && noShowDeadline > new Date()
                    ? `If you don't, it completes automatically after ${noShowDeadline.toLocaleString()}. `
                    : ""}
                  Once confirmed, you can no longer report a no-show for this booking.
                </p>
                <div className="mt-3">
                  <Button size="sm" className="gap-1.5" onClick={() => setShowConfirmComplete(true)}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Confirm booking as completed
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {/* LEFT — the shoot, then changes & requests */}
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <section className={cn(CARD, "p-5 space-y-5")}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-heading font-semibold">Shoot details</h2>
                <div className="flex items-center gap-2 flex-wrap">
                  {showEventChip && (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary px-2.5 py-1 rounded-full">
                      {booking.eventType}
                    </span>
                  )}
                  {isCustom && (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 px-2.5 py-1 rounded-full flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Custom package
                    </span>
                  )}
                </div>
              </div>

              {booking.schedules && booking.schedules.length > 1 ? (
                /* Several sessions: list them once instead of repeating the primary date above them. */
                <div className="space-y-3">
                  {booking.schedules.map((sch: any) => {
                    const where = sch.isPrimary
                      ? booking.eventLocation || (String((booking as any).locationType ?? "").toLowerCase() === "studio" ? "At the studio" : "")
                      : sch.locationType
                      ? [sch.eventAddress, sch.locationLabel].filter(Boolean).join(", ") || String(sch.locationType).replace(/_/g, " ")
                      : "Same location as the booking";
                    return (
                      <div key={sch.id ?? "primary"} className="flex items-start gap-3 rounded-xl bg-muted/30 p-3">
                        <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                          <Calendar className="w-4 h-4 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground">{sch.label}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {formatDate(sch.eventDate)} · {formatTime(sch.startTime)}
                            {sch.endTime ? ` – ${formatTime(sch.endTime)}` : " · End time to be confirmed"}
                          </p>
                          {where && (
                            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" /> {where}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <InfoItem Icon={Calendar} label="Event Date">{formatDate(booking.date)}</InfoItem>
                  <InfoItem Icon={Clock} label={booking.endTime ? "Event Time" : "Event Start Time"}>
                    {formatTime(booking.startTime)}{booking.endTime ? ` – ${formatTime(booking.endTime)}` : ""}
                  </InfoItem>
                  <InfoItem Icon={MapPin} label="Venue">
                    {booking.eventLocation ? (
                      (() => {
                        const v = booking as any;
                        const area = [v.barangayName, v.cityMunicipalityName, v.provinceName].filter(Boolean).join(", ");
                        return v.eventAddress ? (
                          <span className="block min-w-0 break-words">
                            <span className="block">{v.eventAddress}</span>
                            {area && <span className="block text-xs font-normal text-muted-foreground">{area}</span>}
                          </span>
                        ) : (
                          booking.eventLocation
                        );
                      })()
                    ) : String((booking as any).locationType ?? "").toLowerCase() === "studio" ? (
                      "At the studio"
                    ) : canShowModify && !hasActiveRequest ? (
                      <button type="button" onClick={() => handleOpenForm("modify")} className="text-primary hover:underline font-medium">
                        Add venue
                      </button>
                    ) : (
                      <span className="text-muted-foreground font-normal">Not provided</span>
                    )}
                  </InfoItem>
                </div>
              )}

              {(() => {
                const b = booking as any;
                const locType = String(b.locationType ?? "").replace(/_/g, " ");
                const guests = Number(b.guestCount);
                const requested: { name: string; price: number }[] = b.requestedAddOns ?? [];
                return (
                  <div className="pt-4 border-t border-border/60 space-y-4">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your request</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <InfoItem Icon={MapPin} label="Location type">
                        {locType ? <span className="capitalize">{locType}</span> : <span className="text-muted-foreground font-normal">Not provided</span>}
                      </InfoItem>
                      <InfoItem Icon={Users} label="Guests">
                        {guests > 0 ? `${guests} ${guests === 1 ? "guest" : "guests"}` : <span className="text-muted-foreground font-normal">Not provided</span>}
                      </InfoItem>
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Special requests / notes</p>
                      <p className="text-sm text-foreground bg-muted/30 border border-border/40 rounded-lg p-3 whitespace-pre-wrap break-words">
                        {b.specialRequests || <span className="text-muted-foreground">None provided.</span>}
                      </p>
                    </div>
                    {requested.length > 0 && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-2">Add-ons you chose</p>
                        <div className="flex flex-wrap gap-2">
                          {requested.map((a) => (
                            <span key={a.name} className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-3 py-1.5 text-xs text-foreground">
                              {a.name} · {formatPrice(a.price)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="pt-4 border-t border-border/60">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Package</p>
                <p className="text-sm font-medium text-foreground mb-3 flex items-center gap-1.5">
                  {isCustom ? (
                    <><Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" /> Customized package</>
                  ) : (
                    booking.packageName
                  )}
                </p>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">What's included</p>
                <div className="flex flex-wrap gap-2">
                  {inclusions.map(({ Icon, label }) => (
                    <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-3 py-1.5 text-xs text-foreground">
                      <Icon className="w-3.5 h-3.5 text-primary shrink-0" /> {label}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* Changes & requests — collapsed by default, only shows what is actually available */}
            {canManage && (
              hasActiveRequest ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex gap-3 items-start">
                  <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-amber-800">{pendingRequestTitle}</p>
                    <p className="text-xs text-amber-700/80 mt-0.5">
                      The photographer has been notified. You can send another request once they approve or decline this one.
                    </p>
                  </div>
                </div>
              ) : hasAnyAction ? (
                <details className={cn(CARD, "group")} open={showNoShow || undefined}>
                  <summary className="flex items-center justify-between gap-3 p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <div>
                      <h2 className="text-sm font-heading font-semibold">Need to make a change?</h2>
                      <p className="text-xs text-muted-foreground mt-0.5">Requests are sent to the photographer for approval.</p>
                    </div>
                    <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 transition-transform group-open:rotate-180" />
                  </summary>

                  <div className="px-4 pb-4 pt-4 border-t border-border/60 space-y-3">
<div className={cn("grid gap-4 md:gap-6", hasChangeActions && hasDangerActions && "md:grid-cols-2")}>
                    {hasChangeActions && (
                      <div className="space-y-3 min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Change your booking</p>
                        {(canShowReschedule || canShowModify || canShowExtension || canShowPostpone) && (
                          <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
                            {canShowReschedule && (
                              <Button onClick={() => handleOpenForm("reschedule")} variant="outline" className="w-full text-xs font-semibold h-10 gap-1.5">
                                <CalendarPlus className="w-3.5 h-3.5" /> Reschedule
                              </Button>
                            )}
                            {canShowModify && (
                              <Button onClick={() => handleOpenForm("modify")} variant="outline" className="w-full text-xs font-semibold h-10 gap-1.5">
                                <Edit3 className="w-3.5 h-3.5" /> Request change
                              </Button>
                            )}
                            {canShowExtension && (
                              <Button
                                onClick={() => setShowExtensionModal(true)}
                                disabled={booking.hasPendingExtension}
                                variant="outline"
                                className="w-full text-xs font-semibold h-10 gap-1.5 disabled:opacity-50"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                {booking.hasPendingExtension ? "Extension pending" : "Add coverage time"}
                              </Button>
                            )}
                            {canShowPostpone && (
                              <Button onClick={() => handleOpenForm("reschedule", "weather")} variant="outline" className="w-full text-xs font-semibold h-10 gap-1.5">
                                <CalendarPlus className="w-3.5 h-3.5" /> Postpone
                              </Button>
                            )}
                          </div>
                        )}

                      </div>
                    )}

                    {hasDangerActions && (
                      <div className={cn("space-y-3 min-w-0", hasChangeActions && "pt-4 border-t border-border/60 md:pt-0 md:border-t-0 md:border-l md:pl-6")}>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Cancel or report</p>
                        {canRequestCancellation && (
                          <Button
                            onClick={() => handleOpenForm("cancel")}
                            variant="outline"
                            className="w-full text-xs font-semibold h-10 gap-1.5 text-destructive/80 border-destructive/25 bg-destructive/5 hover:bg-destructive/10 hover:text-destructive"
                          >
                            <FileX className="w-3.5 h-3.5" /> {cancelsImmediately ? "Cancel booking" : "Request cancellation"}
                          </Button>
                        )}
                        {showNoShow && (
                          <div className="space-y-1.5">
                            <Button
                              onClick={() => setShowNoShowModal(true)}
                              variant="outline"
                              className="w-full text-xs font-semibold h-10 gap-1.5 text-destructive/80 border-destructive/25 bg-destructive/5 hover:bg-destructive/10 hover:text-destructive"
                            >
                              <AlertCircle className="w-3.5 h-3.5" /> Report photographer no-show
                            </Button>
                            {noShowDeadline && (
                              <p className="text-[11px] text-muted-foreground">
                                You can report until {noShowDeadline.toLocaleString()} (48 hours after the scheduled end).
                              </p>
                            )}
                          </div>
                        )}
                        {canReportProblem && (
                          <Link
                            to={`/report-problem?bookingId=${booking.id}`}
                            className="flex w-full items-center justify-center gap-1.5 h-9 rounded-md text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" /> Report a problem
                          </Link>
                        )}
                        {!showNoShow && booking.status === "confirmed" && !noShowAlreadyReported && noShowReportExpired && (
                          <p className="text-[11px] text-muted-foreground">
                            The window to report a no-show for this booking has ended.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {canShowPostpone && (
                    <p className="text-[11px] text-muted-foreground">
                      Postpone is for bad weather, venue problems or another agreed reason.
                    </p>
                  )}
                  {(!canShowReschedule || !canShowModify) && modifyBlockedReason && (
                    <p className="text-[11px] text-muted-foreground flex items-start gap-1.5 rounded-lg bg-muted/50 px-3 py-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {modifyBlockedReason}
                    </p>
                  )}
                </div>
                </details>
              ) : (
                <div className="text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Changes and cancellations are no longer available for this booking.
                  </p>
                  {canReportProblem && (
                    <Link
                      to={`/report-problem?bookingId=${booking.id}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" /> Something went wrong? Report a problem
                    </Link>
                  )}
                </div>
              )
            )}
          </div>

          {/* RIGHT — money and people */}
          <div className="space-y-4">
            {/* Payment: one headline number, details tucked away */}
            <section className={cn(CARD, "p-5")}>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-heading font-semibold">Payment</h2>
                {hasVerifiedPayment && (
                  <Link to={`/booking/${booking.id}/receipt`} className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1">
                    <Receipt className="w-3.5 h-3.5" /> View receipt
                  </Link>
                )}
              </div>

              {isPaidInFull ? (
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Paid in full</p>
                    <p className="text-xs text-muted-foreground">{formatPrice(booking.subtotal)} total</p>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-xs text-muted-foreground">
                    {booking.paymentStatus === "partially_paid" ? "Balance due on-site" : "Balance due"}
                  </p>
                  <p className="text-2xl font-bold font-heading text-primary">{formatPrice(remainingBalance)}</p>
                  <div className="mt-3 h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-primary rounded-full transition-all duration-700" style={{ width: `${paidPercent}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5">
                    {formatPrice(paidShown)} paid of {formatPrice(booking.subtotal)}
                  </p>
                </div>
              )}

              <details className="group mt-4 pt-4 border-t border-border/60">
                <summary className="flex items-center justify-between cursor-pointer list-none [&::-webkit-details-marker]:hidden text-xs font-semibold text-primary">
                  <span>View breakdown &amp; history</span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
                </summary>

                <div className="mt-3 space-y-2 text-xs">
                  {isCustom && (
                    <>
                      {customBuild.hourlyRate != null ? (
                        <>
                          <BreakdownRow label="Booked coverage" value={`${customBuild.hours ?? 0} hour${(customBuild.hours ?? 0) === 1 ? "" : "s"}`} />
                          <BreakdownRow label="Hourly rate" value={`${formatPrice(customBuild.hourlyRate)}/hour`} />
                          <BreakdownRow label="Coverage price" value={formatPrice(customBuild.hourlyRate * (customBuild.hours ?? 0))} />
                          {booking.extensions && booking.extensions.length > 0 && (
                            <div className="pt-2 mt-1 border-t border-border/30 space-y-1.5">
                              <p className="text-[11px] font-semibold text-foreground">Additional coverage</p>
                              {booking.extensions.map((ext: any) => (
                                <BreakdownRow
                                  key={ext.id}
                                  label={`+${ext.requestedHours}h ${ext.status === "approved" ? `(approved, ends ${ext.newEndTime})` : ext.status === "declined" ? "(declined)" : "(pending approval)"}`}
                                  value={ext.status === "declined" ? "—" : formatPrice(ext.additionalCharge)}
                                />
                              ))}
                              {booking.approvedExtensionCharge > 0 && (
                                <BreakdownRow strong label="Total additional charge" value={formatPrice(booking.approvedExtensionCharge)} />
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <BreakdownRow label="Base fee" value={formatPrice(customBuild.baseFee)} />
                      )}
                      {customComponents.map((c, i) => (
                        <BreakdownRow key={`${c.label}-${i}`} label={c.label} value={formatPrice(c.price)} />
                      ))}
                      {customBuild.hourlyRate != null && (
                        <p className="text-[11px] text-muted-foreground pt-1">
                          Coverage is the agreed photography period and isn't reduced or refunded if your event ends early.
                          Need more time? Request additional coverage — subject to photographer approval and an hourly charge.
                        </p>
                      )}
                    </>
                  )}

                  <div className="pt-2 border-t border-border/60 space-y-2">
                    {!isCustom && <BreakdownRow label="Package & add-ons" value={formatPrice(booking.subtotal - Number((booking as any).travelFee ?? 0))} />}
                    {Number((booking as any).travelFee ?? 0) > 0 && (
                      <BreakdownRow label="Transportation fee" value={formatPrice(Number((booking as any).travelFee))} />
                    )}
                    <BreakdownRow strong label="Total" value={formatPrice(booking.subtotal)} />
                    <BreakdownRow label="Paid so far" value={formatPrice(paidShown)} />
                    <BreakdownRow label="Balance" value={formatPrice(remainingBalance)} />
                  </div>

                  {payments.length > 0 && (
                    <div className="space-y-2 pt-3">
                      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Payment history</p>
                      {payments.map((p) => (
                        <div key={p.id} className="flex items-start justify-between gap-2 rounded-lg border border-border/50 bg-muted/30 px-3 py-2">
                          <div
                            className="min-w-0 space-y-0.5"
                            title={`Date paid (entered by client): ${formatDateOnly(p.paymentDate)}${p.verifiedAt ? ` · ${String(p.matchingStatus) === "rejected" ? "Rejected" : "Verified"}: ${formatSubmittedAt(p.verifiedAt)}` : ""}`}
                          >
                            {p.referenceNumber ? (
                              <>
                                <p className="text-[11px] text-muted-foreground">GCash reference no.</p>
                                <p className="font-mono font-semibold text-foreground whitespace-nowrap">{formatGcashRef(p.referenceNumber)}</p>
                              </>
                            ) : (
                              <p className="font-semibold text-foreground">Onsite payment (cash)</p>
                            )}
                            <p className="text-muted-foreground"><span className="font-medium text-foreground/80">{p.referenceNumber ? "Submitted:" : "Recorded:"}</span> {formatSubmittedAt(p.createdAt)}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-semibold">{formatPrice(p.amount)}</p>
                            <p
                              className={cn(
                                "text-[10px] font-semibold uppercase",
                                String(p.matchingStatus) === "rejected"
                                  ? "text-destructive"
                                  : p.verifiedAt
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              )}
                            >
                              {String(p.matchingStatus) === "rejected"
                                ? "Rejected"
                                : p.verifiedAt
                                ? "Verified"
                                : String(p.matchingStatus).replace(/_/g, " ")}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            </section>

            {/* Photographer */}
            <section className={cn(CARD, "p-5")}>
              <h2 className="text-sm font-heading font-semibold mb-3">Your photographer</h2>
              <div className="flex items-center gap-3">
                {photographer?.avatarUrl ? (
                  <img src={photographer.avatarUrl} alt={booking.photographerName} className="w-10 h-10 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary font-heading font-bold text-sm flex items-center justify-center shrink-0">
                    {getInitials(booking.photographerName)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{booking.photographerName}</p>
                  <Link to={`/photographers/${booking.photographerId}`} className="text-xs text-primary hover:underline">
                    View profile
                  </Link>
                </div>
              </div>

              {(photographer?.phone || photographer?.email) && (
                <div className="mt-4 space-y-2 text-xs">
                  {photographer?.phone && (
                    <a href={`tel:${photographer.phone}`} className="flex items-center gap-2 text-muted-foreground hover:text-primary">
                      <Phone className="w-3.5 h-3.5 shrink-0" /> {photographer.phone}
                    </a>
                  )}
                  {photographer?.email && (
                    <a href={`mailto:${photographer.email}`} className="flex items-center gap-2 text-muted-foreground hover:text-primary break-all">
                      <Mail className="w-3.5 h-3.5 shrink-0" /> {photographer.email}
                    </a>
                  )}
                </div>
              )}

              {socialLinks.length > 0 && (
                <div className="flex items-center gap-2 mt-4">
                  {socialLinks.map(({ url, Icon, label }) => (
                    <a
                      key={label}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      title={label}
                      aria-label={label}
                      className="w-8 h-8 rounded-full border border-border flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </a>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>

      </div>

      {requestModalOpen && requestFormType && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={cn("bg-card w-full rounded-2xl border border-border card-shadow relative animate-in fade-in zoom-in-95 duration-200", isConfirming ? "max-w-md" : showPicker ? "max-w-5xl" : "max-w-2xl")}>
            <button
              type="button"
              aria-label="Close"
              onClick={() => { setRequestModalOpen(false); setRequestFormType(null); setIsConfirming(false); }}
              className="absolute top-3 right-3 z-10 rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              disabled={isSubmittingRequest}
            >
              <X className="w-5 h-5" />
            </button>

            <div className="p-6 max-lg:max-h-[calc(100vh-2rem)] max-lg:overflow-y-auto">
            {isConfirming ? (
              <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                <h2 className="text-xl font-heading font-bold mb-2">Confirm Request</h2>
                <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
                  {requestFormType === "cancel" && cancelsImmediately
                    ? "Are you sure you want to cancel this booking? This cannot be undone."
                    : isDirectEdit
                    ? "Are you sure you want to save these changes? "
                    : `Are you sure you want to submit this ${requestFormType === "cancel" ? "cancellation" : requestFormType === "modify" ? "change" : requestFormType} request? `}
                  {requestFormType === "cancel" && cancelsImmediately
                    ? "No payment has been made yet, so it is cancelled right away and the photographer is notified."
                    : (requestFormType === "modify" && (booking.status === "pending" || booking.status === "waitlisted")) ? "Your details are updated right away and the photographer sees the latest version." : "The photographer will be notified. Nothing changes until they approve or decline your request."}
                </p>
                <div className="mt-6 pt-4 border-t border-border flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setIsConfirming(false)} disabled={isSubmittingRequest}>Back</Button>
                  <Button onClick={handleFinalSubmit} disabled={isSubmittingRequest}>
                    {isSubmittingRequest ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting</> : "Confirm Submit"}
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleInitialSubmit} className="animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="mb-4">
                  <h2 className="text-xl font-heading font-bold capitalize pr-8">{isDirectEdit ? "Edit details" : <>Request {requestFormType === "modify" ? "change" : requestFormType}</>}</h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    {isCustom ? "Customized Package" : "Standard Package"} &bull; Booking ID: {booking.id}
                  </p>
                </div>

                <div className={cn("grid gap-y-3", showPicker ? "grid-cols-1 gap-x-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" : "grid-cols-2 gap-x-4")}>
                  {requestFormType === "reschedule" && (
                    <div className="col-span-2 space-y-3">
                      <p className="text-[11px] text-muted-foreground bg-muted p-3 rounded-lg leading-relaxed">
                        Current schedule: <strong>{booking.date}</strong> at <strong>{formatTime(booking.startTime)}</strong>. Pick a new date, then one of the start times the photographer is actually free. The photographer must approve the change.
                      </p>
                      <div className="space-y-2">
                                              {rescheduleKind !== "standard" && (
                        <div className="space-y-2">
                          <label className="text-xs font-semibold">Reason for postponement</label>
                          <select
                            value={rescheduleKind}
                            onChange={(e) => setRescheduleKind(e.target.value as "weather" | "venue" | "agreed")}
                            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                          >
                            <option value="weather">Bad weather</option>
                            <option value="venue">Venue problem</option>
                            <option value="agreed">Other (agreed with the photographer)</option>
                          </select>
                        </div>
                      )}
                        <label className="text-xs font-semibold">New date</label>
                        <input
                          required type="date" min={new Date().toISOString().slice(0, 10)} value={rescheduleDate}
                          onChange={(e) => { setRescheduleDate(e.target.value); setRescheduleTime(""); }}
                          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        />
                      </div>
                      {rescheduleDate && (
                        <div className="space-y-2">
                          <label className="text-xs font-semibold">New start time</label>
                          {rescheduleSlotsQuery.isLoading ? (
                            <p className="text-xs text-muted-foreground">Checking availability…</p>
                          ) : (rescheduleSlotsQuery.data?.length ?? 0) === 0 ? (
                            <p className="text-xs text-destructive">No available start times on this date. Try another date.</p>
                          ) : (
                            <select
                              required value={rescheduleTime} onChange={(e) => setRescheduleTime(e.target.value)}
                              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                            >
                              <option value="">Select a start time</option>
                              {rescheduleSlotsQuery.data!.map((t) => (
                                <option key={t} value={t}>{formatTime(t)}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {requestFormType === "modify" && showPicker && (
                    <div className="min-w-0 space-y-3">
                      <ChangeSchedulePicker
                        bookingId={String(booking.id)}
                        photographerId={booking.photographerId ? String(booking.photographerId) : undefined}
                        packageId={isCustom ? undefined : ((booking as any).packageId ?? (booking as any).package_id ?? undefined)}
                        durationMinutes={bookedMinutes}
                        currentDate={booking.date}
                        currentTime={booking.startTime}
                        date={rescheduleDate}
                        time={rescheduleTime}
                        onDate={(ymd) => { setRescheduleDate(ymd); setRescheduleTime(""); }}
                        onTime={setRescheduleTime}
                      />
                      {reasonField}
                    </div>
                  )}

                  {requestFormType === "modify" && (
                    <div className={cn("grid grid-cols-2 gap-x-4 gap-y-3 content-start min-w-0", !showPicker && "col-span-2")}>
                      <p className="col-span-2 text-[11px] text-muted-foreground bg-muted px-3 py-2 rounded-lg leading-snug">
                        You can ask to update the <strong>venue</strong>{isCustom ? " or " : ", "}{!isCustom && <><strong>guest count</strong> or </>}<strong>special requests</strong>. Leave a field empty to keep it as it is.{" "}
                        {isDirectEdit
                          ? "Your changes are saved right away. To change the date or start time, cancel and book again."
                          : "You can also move the date and time to one of the photographer's open start times."}{" "}
                        For a different package, add-ons or location type, cancel and book again.
                      </p>
                      <ChangeLocationFields
                        coverage={(photographer as any)?.coverageArea}
                        locationType={bookingLocType === "studio" && booking.eventLocation ? "" : bookingLocType}
                        currentLocation={booking.eventLocation}
                        address={modAddress}
                        onAddress={setModAddress}
                        loc={modLoc}
                        onLoc={setModLoc}
                      />
                      <div className="col-span-2 space-y-1.5">
                        <label className="text-xs font-semibold">Guest count</label>
                        {isCustom && <p className="text-[11px] text-muted-foreground">Can't be changed on a customized package because it would change the price.</p>}
                        <input
                          type="number" min={1} value={modGuestCount} onChange={(e) => setModGuestCount(e.target.value)} placeholder={booking.guestCount || "New guest count"}
                          disabled={isCustom}
                          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      </div>
                      <div className="col-span-2 space-y-1.5">
                        <label className="text-xs font-semibold">Special requests / notes</label>
                        <textarea
                          value={modNotes} onChange={(e) => setModNotes(e.target.value)} placeholder="Anything the photographer should know"
                          className="flex min-h-[56px] resize-none w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
                        />
                      </div>
                    </div>
                  )}

                  {!(requestFormType === "modify" && showPicker) && reasonField}

                  {requestFormType === "cancel" && (
                    <p className="col-span-2 text-[10px] text-muted-foreground bg-muted p-3 rounded-lg leading-relaxed">
                      By submitting a cancellation request, you must provide a valid reason. You understand that your deposit may be non-refundable according to the studio's cancellation policy.
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-border flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => { setRequestModalOpen(false); setRequestFormType(null); }}>Close</Button>
                  <Button type="submit" variant={requestFormType === 'cancel' ? 'destructive' : 'default'}>{requestFormType === 'cancel' ? (cancelsImmediately ? 'Cancel Booking' : 'Request Cancellation') : isDirectEdit ? 'Save changes' : 'Submit Request'}</Button>
                </div>
              </form>
            )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Request Additional Coverage (Extension) */}
      {showExtensionModal && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-md rounded-2xl border border-border card-shadow p-6 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => { setShowExtensionModal(false); setExtensionHours(1); setExtensionScheduleId(undefined); }}
              className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-heading font-semibold text-lg mb-1">Request Additional Coverage</h3>

            {booking.schedules && booking.schedules.length > 1 ? (
              <div className="mb-4">
                <p className="text-sm text-muted-foreground mb-3">
                  This booking has more than one schedule. Which one would you like to extend?
                </p>
                <div className="space-y-2">
                  {booking.schedules.map((sch) => (
                    <button
                      key={sch.id ?? "primary"}
                      type="button"
                      onClick={() => setExtensionScheduleId(sch.id)}
                      className={cn(
                        "w-full text-left p-3 rounded-lg border text-sm transition-colors",
                        extensionScheduleId === sch.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/40"
                      )}
                    >
                      <p className="font-medium">{sch.label} — {sch.eventDate}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {formatTime(sch.startTime)} – {sch.endTime ? formatTime(sch.endTime) : "To be confirmed"}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground mb-4">
                Your booked coverage ends at {formatTime(booking.endTime || "")}. If you need additional photography
                time, you can request an extension. Additional hours are subject to photographer approval and will
                be charged at the configured hourly rate if accepted.
              </p>
            )}

            <div className="space-y-2 mb-5">
              <label className="text-xs font-semibold text-muted-foreground">Additional hours</label>
              <input
                type="number"
                min={1}
                max={12}
                value={extensionHours}
                onChange={(e) => setExtensionHours(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              />
              {customBuild.hourlyRate != null && (
                <p className="text-xs text-muted-foreground">
                  Estimated additional charge: {formatPrice(customBuild.hourlyRate * extensionHours)}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { setShowExtensionModal(false); setExtensionHours(1); setExtensionScheduleId(undefined); }}>Close</Button>
              <Button
                type="button"
                onClick={handleRequestExtension}
                disabled={extensionMutation.isPending || (booking.schedules && booking.schedules.length > 1 && extensionScheduleId === undefined)}
              >
                {extensionMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Send Request"}
              </Button>
            </div>
          </div>
        </div>
      )}
            {/* MODAL: Report photographer no-show */}
      {showNoShowModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-card w-full max-w-md rounded-xl shadow-2xl border border-border/60 p-6 space-y-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <AlertTriangle className="text-destructive w-5 h-5" /> Report photographer no-show
            </h3>
            <p className="text-sm text-muted-foreground">
              This sends a no-show report for Booking #{booking.id} to an admin for review. Your booking will <strong>not</strong> be cancelled automatically.
              {" "}{fallbackName} will be notified and has 16 hours to dispute the report. The admin decides after reviewing both sides.
            </p>

            <div className="space-y-2">
              <label className="text-sm font-medium">Your statement</label>
              <textarea
                value={noShowStatement}
                onChange={(e) => setNoShowStatement(e.target.value)}
                rows={5}
                maxLength={1000}
                placeholder="What happened? Include when you arrived, how long you waited, and any attempts to reach the photographer (messages, calls)."
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus:ring-1 focus:ring-ring resize-none"
              />
              <p className="text-[11px] text-muted-foreground flex justify-between">
                <span>{noShowStatement.trim().length < 20 ? "At least 20 characters required." : " "}</span>
                <span>{noShowStatement.length}/1000</span>
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={noShowConfirmed}
                onChange={(e) => setNoShowConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that this report is honest and accurate, and that the photographer did not attend the
                scheduled session. I understand that a false report can be reviewed by an admin and may lead to action on my account.
              </span>
            </label>

            <div className="flex gap-3 justify-end pt-2">
              <Button
                variant="outline"
                onClick={() => { setShowNoShowModal(false); setNoShowStatement(""); setNoShowConfirmed(false); }}
                disabled={reportNonCompletion.isPending}
              >
                Close
              </Button>
              <Button
                variant="destructive"
                onClick={handleSubmitNoShowReport}
                disabled={reportNonCompletion.isPending || !noShowConfirmed || noShowStatement.trim().length < 20}
              >
                {reportNonCompletion.isPending ? "Submitting…" : "Submit report"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Confirm booking completed */}
      {showConfirmComplete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-card w-full max-w-md rounded-xl shadow-2xl border border-border/60 p-6 space-y-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <CheckCircle2 className="text-emerald-600 w-5 h-5" /> Confirm booking as completed?
            </h3>
            <p className="text-sm text-muted-foreground">
              This completes Booking #{booking.id} right away. You will be able to leave a review afterwards.
              {noShowDeadline && noShowDeadline > new Date()
                ? ` If you don't confirm, it completes automatically after ${noShowDeadline.toLocaleString()}.`
                : ""}
            </p>
            <p className="text-sm text-muted-foreground">
              Once confirmed, you can <strong>no longer report a no-show</strong> for this booking.
            </p>

            <div className="flex gap-3 justify-end pt-2">
              <Button
                variant="outline"
                onClick={() => setShowConfirmComplete(false)}
                disabled={confirmCompletion.isPending}
              >
                Not yet
              </Button>
              <Button
                className="gap-1.5"
                onClick={handleConfirmCompletion}
                disabled={confirmCompletion.isPending}
              >
                {confirmCompletion.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {confirmCompletion.isPending ? "Completing…" : "Yes, complete booking"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Review & Rate */}
      {showReviewModal && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-card w-full max-w-md rounded-xl shadow-2xl border border-border/60 p-6 space-y-4">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Star className="text-primary w-5 h-5" /> Review {fallbackName}
              </h3>
              <p className="text-sm text-muted-foreground">
                Share how your {booking.eventType} session went. This will be visible to other clients.
              </p>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => setReviewRating(n)} className="p-0.5" aria-label={`${n} star${n > 1 ? "s" : ""}`}>
                    <Star className={cn("w-7 h-7 transition-colors", n <= reviewRating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30")} />
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Your review</label>
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  rows={4}
                  maxLength={1000}
                  placeholder="What stood out about your experience?"
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus:ring-1 focus:ring-ring resize-none"
                />
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <Button variant="outline" onClick={() => { setShowReviewModal(false); setReviewRating(0); setReviewComment(""); }} disabled={submitReviewMutation.isPending}>
                  Close
                </Button>
                <Button
                  onClick={async () => {
                    if (reviewRating < 1) {
                      toast({ title: "Rating required", description: "Please select a star rating.", variant: "destructive" as never });
                      return;
                    }
                    try {
                      await submitReviewMutation.mutateAsync({ booking_id: Number(booking.id), rating: reviewRating, comment: reviewComment });
                      toast({ title: "Review submitted", description: "Thanks for sharing your experience!" });
                      setShowReviewModal(false);
                      setReviewRating(0);
                      setReviewComment("");
                    } catch (error) {
                      toast({ title: "Something went wrong", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" as never });
                    }
                  }}
                  disabled={submitReviewMutation.isPending}
                >
                  {submitReviewMutation.isPending ? "Submitting…" : "Submit Review"}
                </Button>
              </div>
            </div>
          </div>
        )}
    </DashboardLayout>
  );
}