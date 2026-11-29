import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DashboardLayout } from "@/components/DashboardLayout";
import {
  Plus, Archive, Sparkles, Wand2, Package, Save,
  FileBox, Eye, EyeOff, AlertTriangle, X, Info, RotateCcw, Trash2, Loader2,
  Pencil, CheckCircle2, XCircle, ListChecks, PackageX,
  Tag, Clock, CalendarDays, CalendarPlus, Users, MapPin,
} from "lucide-react";
import hotToast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api";
import {
  usePhotographerPackages, useCreatePackage, useUpdatePackage, usePublishPackage,
  useRevertPackageToDraft, useArchivePackage, useRestorePackage, useDeletePackage,
} from "@/hooks/usePhotographerPackages";
import type { PackageRecord, PackageInput, PackageInclusion } from "@/services/photographerPackageService";
import {
  usePhotographerAddOns, useCreateAddOn, useUpdateAddOn, useArchiveAddOn,
  useRestoreAddOn, useDeleteAddOn,
} from "@/hooks/usePhotographerAddOns";
import type { AddOnRecord, AddOnInput } from "@/services/photographerAddOnService";
import {
  useCustomPackageConfig, useCustomPackageComponents, useUpdateCustomPackageConfig,
  useCreateCustomComponent, useUpdateCustomComponent, useArchiveCustomComponent,
  useRestoreCustomComponent,
} from "@/hooks/usePhotographerCustomPackage";
import type {
  CustomComponentRecord, CustomPackageConfigRecord, CustomPricingModel,
  CustomPackageConfigInput,
} from "@/services/photographerCustomPackageService";

// Sensible starting point for a brand-new fixed package's duration — the
// photographer edits this immediately in the create form, same as price.
// Clearing the field entirely is allowed: it means "duration not fixed".
const DEFAULT_DURATION_MINUTES = 60;

// Keep in sync with MULTI_SESSIONS_ENABLED in Booking.tsx. While it's off, clients can't
// add extra days/sessions, so the photographer-side toggles are hidden.
const MULTI_SESSIONS_ENABLED = false;
const OPEN_ENDED_ENABLED = true;

// One pricing method per photographer. Price never decides the schedule:
// per-day / per-person use "agreed coverage hours" for scheduling only.
const PRICING_MODELS: { id: CustomPricingModel; label: string; help: string; example: string; icon: typeof Tag }[] = [
  { id: "fixed", label: "fixed price", help: "One flat price per booking.", example: "e.g. ₱5,000", icon: Tag },
  { id: "hourly", label: "per hour", help: "Rate × hours the client picks.", example: "e.g. ₱1,000 × 3 hrs", icon: Clock },
  { id: "per_day", label: "per day", help: "Rate × number of event days.", example: "e.g. ₱8,000 × 2 days", icon: CalendarDays },
  { id: "per_person", label: "per person", help: "Rate × number of people.", example: "e.g. ₱500 × 10 people", icon: Users },
];

// Rest time (stored as `buffer_minutes`): time kept free after each booking.
// A dropdown of common choices is easier than typing a number of minutes.
const REST_TIME_OPTIONS = [
  { value: 0, label: "No break" },
  { value: 15, label: "15 minutes" },
  { value: 30, label: "30 minutes" },
  { value: 45, label: "45 minutes" },
  { value: 60, label: "1 hour" },
  { value: 90, label: "1 hour 30 minutes" },
  { value: 120, label: "2 hours" },
];

function RestTimeSelect({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const current = Number(value) || 0;
  // Keep any value saved earlier (e.g. 20 minutes) selectable instead of silently changing it.
  const options = REST_TIME_OPTIONS.some((o) => o.value === current)
    ? REST_TIME_OPTIONS
    : [...REST_TIME_OPTIONS, { value: current, label: `${current} minutes` }].sort((a, b) => a.value - b.value);

  return (
    <select
      value={current}
      onChange={(e) => onChange(Number(e.target.value))}
      className="flex h-9 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

// ---------- toast notifications ----------
// Same implementation as ClientProfile.tsx (plain react-hot-toast success/error),
// wrapped so the existing `toast({ title, variant })` call sites keep working.
type ToastVariant = "success" | "destructive";
function toast({ title, variant = "success" }: { title: string; variant?: ToastVariant }) {
  if (variant === "destructive") hotToast.error(title);
  else hotToast.success(title);
}

// ---------- shared modal shell ----------
function ModalShell({
  title, icon, onClose, children, maxWidth = "max-w-md", busy = false,
}: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
  busy?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className={`bg-card w-full ${maxWidth} p-6 rounded-xl shadow-2xl border border-border/50 flex flex-col space-y-4 relative max-h-[85vh] overflow-y-auto`}>
        {!busy && (
          <Button variant="ghost" size="icon" onClick={onClose} className="absolute right-4 top-4 h-6 w-6 rounded-full">
            <X className="w-4 h-4" />
          </Button>
        )}
        <div className="flex items-center gap-2 pr-8">
          {icon}
          <h3 className="font-bold text-lg">{title}</h3>
        </div>
        {children}
      </div>
    </div>
  );
}

const PACKAGE_EVENT_OPTIONS = [
  { value: "wedding", label: "Wedding" },
  { value: "birthday", label: "Birthday" },
  { value: "prenup", label: "Prenup" },
  { value: "graduation", label: "Graduation" },
  { value: "portrait", label: "Portrait" },
  { value: "corporate_event", label: "Corporate Event" },
  { value: "product_photography", label: "Product Photography" },
  { value: "family_event", label: "Family Event" },
  { value: "other", label: "Other" },
];

// ---------- package form (create / edit) ----------
interface PackageFormState {
  name: string;
  price: number;
  description: string;
  inclusions: PackageInclusion[];
  // 0 / blank = no fixed duration (sent to the API as null).
  durationMinutes: number;
  bufferMinutes: number;
  scheduleMode: "timed" | "open";
  allowsMultipleSessions: boolean;
  maxSessions: number | "";
  eventTypes: string[]; // empty = not chosen yet
}
function emptyPackageForm(): PackageFormState {
  return {
    name: "", price: 2500, description: "", inclusions: [],
    durationMinutes: DEFAULT_DURATION_MINUTES, bufferMinutes: 0, scheduleMode: "timed",
    allowsMultipleSessions: false, maxSessions: "", eventTypes: [],
  };
}
function packageFormFromRecord(p: PackageRecord): PackageFormState {
  return {
    name: p.name, price: p.price, description: p.description, inclusions: (p.includedItems as unknown as Array<string | { name?: string; detail?: string }>).map((i) =>
      typeof i === "string"
        ? { name: i, detail: "" }
        : { name: i.name ?? "", detail: i.detail ?? "" }
    ),
    durationMinutes: p.durationMinutes ?? 0, bufferMinutes: p.bufferMinutes, scheduleMode: OPEN_ENDED_ENABLED ? p.scheduleMode : "timed",
    allowsMultipleSessions: p.allowsMultipleSessions, maxSessions: p.maxSessions ?? "", eventTypes: p.eventTypes ?? [],
  };
}

function PackageFormModal({
  mode, initial, onClose, onSubmit, isSaving,
}: {
  mode: "create" | "edit";
  initial: PackageFormState;
  onClose: () => void;
  onSubmit: (input: PackageInput) => void;
  isSaving: boolean;
}) {
  const [form, setForm] = useState<PackageFormState>(initial);
  const set = (patch: Partial<PackageFormState>) => setForm((prev) => ({ ...prev, ...patch }));
  const [attempted, setAttempted] = useState(false);

  // Duration is optional: blank means "no fixed length", stored as null. The
  // only invalid value is a negative number. Buffer is likewise optional.
  const isOpen = form.scheduleMode === "open";
  const durationError =
    form.durationMinutes < 0 ? "Duration can't be negative."
    : form.durationMinutes > 1440 ? "Maximum is 1,440 minutes (24 hours)."
    : !isOpen && !(form.durationMinutes > 0) ? "Enter the session duration in minutes."
    : "";
  const bufferError = form.bufferMinutes < 0 ? "Buffer can't be negative." : "";
  const priceError = !(Number(form.price) > 0) ? "Price must be greater than ₱0."
    : Number(form.price) > 9999999.99 ? "Maximum is ₱9,999,999.99." : "";
  const nameError = !form.name.trim() ? "Enter a package name." : "";
  const sessionsError =
    form.allowsMultipleSessions && form.maxSessions !== "" && Number(form.maxSessions) > 15
      ? "Maximum sessions can't be more than 15."
      : "";

  const eventTypesError = form.eventTypes.length === 0 ? "Choose the events this package covers, or tap All events." : "";
  const canSubmit = !nameError && !priceError && !durationError && !bufferError && !sessionsError && !eventTypesError;

  // Red borders and messages appear after the first click, then update as the user fixes them.
  const showName = attempted ? nameError : "";
  const showPrice = attempted ? priceError : "";
  const showDuration = attempted ? durationError : "";
  const showBuffer = attempted ? bufferError : "";
  const showEventTypes = attempted ? eventTypesError : "";

  const handleSubmit = () => {
    setAttempted(true);
    if (!canSubmit) {
      toast({ title: "Please fix the fields marked in red.", variant: "destructive" });
      return;
    }
    onSubmit({
      name: form.name.trim(),
      description: form.description || null,
      included_items: form.inclusions
        .map((i) => ({ name: i.name.trim(), detail: i.detail.trim() }))
        .filter((i) => i.name),
      price: Number(form.price) || 0,

      duration_minutes: Number(form.durationMinutes) > 0 ? Number(form.durationMinutes) : null,
      buffer_minutes: isOpen ? 0 : Number(form.bufferMinutes) || 0,
      schedule_mode: form.scheduleMode,
      allows_multiple_sessions: form.allowsMultipleSessions,
      max_sessions: form.allowsMultipleSessions && form.maxSessions !== "" ? Number(form.maxSessions) : null,
      event_types: form.eventTypes,
    });
  };

  return (
    <ModalShell
      title={mode === "create" ? "Add Fixed Package" : "Edit Package"}
      icon={<Package className="w-5 h-5 text-primary" />}
      onClose={onClose}
      busy={isSaving}
    >
      <div className="space-y-1">
        <Label className="text-xs">Package Name</Label>
        <Input className={`h-9 text-sm font-semibold ${showName ? "border-destructive focus-visible:ring-destructive" : ""}`} placeholder="Package name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        {showName && <p className="text-[11px] text-destructive">{showName}</p>}
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Price (₱)</Label>
        <Input type="number" min={0} className={`h-9 text-sm font-semibold ${showPrice ? "border-destructive focus-visible:ring-destructive" : ""}`} value={form.price === 0 ? "" : form.price} onChange={(e) => set({ price: e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)) })} />
        {showPrice && <p className="text-[11px] text-destructive">{showPrice}</p>}
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">
          Events this package covers <span className="text-destructive">*</span>
        </Label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => set({ eventTypes: form.eventTypes.length === PACKAGE_EVENT_OPTIONS.length ? [] : PACKAGE_EVENT_OPTIONS.map((o) => o.value) })}
            className={cn(
              "px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors",
              form.eventTypes.length === PACKAGE_EVENT_OPTIONS.length ? "bg-primary text-primary-foreground border-primary" : "border-primary/40 text-primary hover:bg-primary/10",
            )}
          >
            All events
          </button>
          {PACKAGE_EVENT_OPTIONS.map((o) => {
            const active = form.eventTypes.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => set({ eventTypes: active ? form.eventTypes.filter((v) => v !== o.value) : [...form.eventTypes, o.value] })}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                  active ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        {showEventTypes && <p className="text-[11px] text-destructive">{showEventTypes}</p>}
      </div>

      <div className={cn("rounded-lg border border-border p-3 flex items-start justify-between gap-3", !OPEN_ENDED_ENABLED && "hidden")}>
        <div>
          <p className="text-xs font-semibold">Open-ended package</p>
          <p className="text-[11px] text-muted-foreground">
            Turn this on for events with no set length, like weddings or christenings. Instead of a fixed duration,
            the client picks a start time and an estimated end time. Turn it off for short shoots with a set length.
          </p>
        </div>
        <Switch checked={isOpen} onCheckedChange={(v) => set({ scheduleMode: v ? "open" : "timed" })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">{isOpen ? "Typical length (minutes)" : "Session Duration (minutes)"} <span className="text-muted-foreground font-normal">{isOpen ? "(optional, for client reference)" : "(required)"}</span></Label>
          <Input
            type="number" min={1} className={`h-9 text-sm ${showDuration ? "border-destructive focus-visible:ring-destructive" : ""}`}
            placeholder="No fixed duration"
            value={form.durationMinutes === 0 ? "" : form.durationMinutes}
            onChange={(e) => set({ durationMinutes: e.target.value === "" ? 0 : Number(e.target.value) })}
          />
          {showDuration && <p className="text-[11px] text-destructive">{showDuration}</p>}
        </div>
        <div className={`space-y-1 ${isOpen ? "hidden" : ""}`}>
          <Label className="text-xs">Rest time after this booking <span className="text-muted-foreground font-normal">(optional)</span></Label>
          <RestTimeSelect value={form.bufferMinutes} onChange={(minutes) => set({ bufferMinutes: minutes })} />
          {showBuffer && <p className="text-[11px] text-destructive">{showBuffer}</p>}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground -mt-2">
        {isOpen
          ? "This is only a guide shown to clients. They choose their own end time, and your calendar is blocked from the start to that end time. The event may run late, so you can adjust the schedule with the client."
          : "After each booking, this time stays blocked for packing up and travel, so clients can't book you back-to-back."}
      </p>

      <div className={cn("rounded-lg border border-border p-3 space-y-2", !MULTI_SESSIONS_ENABLED && "hidden")}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold">Allow multiple photography sessions</p>
            <p className="text-[11px] text-muted-foreground">
              Lets a client schedule several sessions (different dates, times or locations) under ONE booking of this
              package — e.g. a graduation package covering two shooting days. The price stays the same.
              Leave off for packages that should be booked separately.
            </p>
          </div>
          <Switch checked={form.allowsMultipleSessions} onCheckedChange={(v) => set({ allowsMultipleSessions: v })} />
        </div>
        {form.allowsMultipleSessions && (
          <div className="space-y-1">
            <Label className="text-xs">Maximum sessions per booking <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input
              type="number" min={2} max={15} className="h-9 text-sm" placeholder="No limit"
              value={form.maxSessions}
              onChange={(e) => set({ maxSessions: e.target.value === "" ? "" : Math.max(2, Number(e.target.value)) })}
            />
            {sessionsError && <p className="text-[11px] text-destructive">{sessionsError}</p>}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Short Description</Label>
        <Input className="h-9 text-sm" placeholder="Short description" maxLength={500} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-xs">What's Included</Label>
          <span className="text-[11px] text-muted-foreground">{form.inclusions.length}/15</span>
        </div>
        <div className="space-y-2">
          {form.inclusions.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <Input
                className="h-9 text-sm flex-1"
                placeholder="Inclusion (e.g. Edited photos)"
                value={item.name}
                onChange={(e) => {
                  const next = [...form.inclusions];
                  next[idx] = { ...next[idx], name: e.target.value };
                  set({ inclusions: next });
                }}
              />
              <Input
                className="h-9 text-sm flex-1"
                placeholder="Detail / quantity (optional)"
                value={item.detail}
                onChange={(e) => {
                  const next = [...form.inclusions];
                  next[idx] = { ...next[idx], detail: e.target.value };
                  set({ inclusions: next });
                }}
              />
              <Button
                type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => set({ inclusions: form.inclusions.filter((_, i) => i !== idx) })}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
        <Button
          type="button" variant="outline" size="sm" className="h-8 text-xs gap-1"
          disabled={form.inclusions.length >= 15}
          onClick={() => set({ inclusions: [...form.inclusions, { name: "", detail: "" }] })}
        >
          <Plus className="w-3.5 h-3.5" /> Add Inclusion
        </Button>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={onClose} disabled={isSaving}>Cancel</Button>
        <Button size="sm" onClick={handleSubmit} disabled={isSaving} className="gap-1.5">
          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {mode === "create" ? "Create Package" : "Save Changes"}
        </Button>
      </div>
    </ModalShell>
  );
}

// ---------- add-on form (create / edit) ----------
interface AddOnFormState {
  name: string;
  description: string;
  price: number;
}
function emptyAddOnForm(): AddOnFormState {
  return { name: "", description: "", price: 1000 };
}
function addOnFormFromRecord(a: AddOnRecord): AddOnFormState {
  return { name: a.name, description: a.description, price: a.price };
}

function AddOnFormModal({
  mode, initial, onClose, onSubmit, isSaving,
}: {
  mode: "create" | "edit";
  initial: AddOnFormState;
  onClose: () => void;
  onSubmit: (input: AddOnInput) => void;
  isSaving: boolean;
}) {
  const [form, setForm] = useState<AddOnFormState>(initial);
  const set = (patch: Partial<AddOnFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const handleSubmit = () => {
    if (!form.name.trim()) return;
    onSubmit({ name: form.name.trim(), description: form.description || null, price: Number(form.price) || 0 });
  };

  return (
    <ModalShell
      title={mode === "create" ? "Add Add-on" : "Edit Add-on"}
      icon={<Sparkles className="w-5 h-5 text-primary" />}
      onClose={onClose}
      busy={isSaving}
    >
      <div className="space-y-1">
        <Label className="text-xs">Add-on Name</Label>
        <Input className="h-9 text-sm font-medium" placeholder="Add-on name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Short Description</Label>
        <Input className="h-9 text-sm" placeholder="Short description" maxLength={500} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Price (₱)</Label>
        <Input type="number" className="h-9 text-sm font-semibold" value={form.price === 0 ? "" : form.price} onChange={(e) => set({ price: e.target.value === "" ? 0 : Number(e.target.value) })} />
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={onClose} disabled={isSaving}>Cancel</Button>
        <Button size="sm" onClick={handleSubmit} disabled={isSaving || !form.name.trim()} className="gap-1.5">
          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {mode === "create" ? "Create Add-on" : "Save Changes"}
        </Button>
      </div>
    </ModalShell>
  );
}

// Short human summary of the photographer's chosen pricing method, shown on
// the Custom Package Calculator card.
function pricingSummary(cfg: CustomPackageConfigRecord): string {
  const peso = (n: number | null | undefined) => `₱${Number(n ?? 0).toLocaleString()}`;
  switch (cfg.pricingModel) {
    case "hourly": return `${peso(cfg.hourlyRate)} per hour`;
    case "per_day": return `${peso(cfg.unitRate)} per day`;
    case "per_person": return `${peso(cfg.unitRate)} per person`;
    default: return `Fixed base fee ${peso(cfg.baseFee)}`;
  }
}

export default function StudioPackages() {
  // --- Packages ---
  const { data: packages = [], isLoading: packagesLoading } = usePhotographerPackages();
  const createPackage = useCreatePackage();
  const updatePackage = useUpdatePackage();
  const publishPackage = usePublishPackage();
  const revertPackage = useRevertPackageToDraft();
  const archivePackageMut = useArchivePackage();
  const restorePackageMut = useRestorePackage();
  const deletePackageMut = useDeletePackage();

  // --- Add-ons ---
  const { data: addons = [], isLoading: addonsLoading } = usePhotographerAddOns();
  const createAddOn = useCreateAddOn();
  const updateAddOn = useUpdateAddOn();
  const archiveAddOnMut = useArchiveAddOn();
  const restoreAddOnMut = useRestoreAddOn();
  const deleteAddOnMut = useDeleteAddOn();

  // --- Custom package config + components ---
  const { data: customConfig, isLoading: configLoading } = useCustomPackageConfig();
  const { data: components = [], isLoading: componentsLoading } = useCustomPackageComponents();
  const updateConfig = useUpdateCustomPackageConfig();
  const createComponent = useCreateCustomComponent();
  const updateComponentMut = useUpdateCustomComponent();
  const archiveComponentMut = useArchiveCustomComponent();
  const restoreComponentMut = useRestoreCustomComponent();

  // --- modal state ---
  const [packageModal, setPackageModal] = useState<{ mode: "create" | "edit"; source?: PackageRecord; initial: PackageFormState } | null>(null);
  const [addOnModal, setAddOnModal] = useState<{ mode: "create" | "edit"; source?: AddOnRecord; initial: AddOnFormState } | null>(null);
  const [activeTab, setActiveTab] = useState<"fixed" | "custom">("fixed");
  const [customDirty, setCustomDirty] = useState(false);
  const blockIfDirty = () => {
    if (!customDirty) return false;
    toast({ title: "Save or discard your changes first.", variant: "destructive" });
    return true;
  };
  const tab = customConfig?.enabled ? activeTab : "fixed"; // custom tab only exists while enabled

  const [packageToDraft, setPackageToDraft] = useState<PackageRecord | null>(null);
  const [addOnToArchive, setAddOnToArchive] = useState<AddOnRecord | null>(null);
  const [pendingCustomToggle, setPendingCustomToggle] = useState<boolean | null>(null);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [itemToDeletePermanently, setItemToDeletePermanently] = useState<{ id: string; type: "package" | "addon"; name: string } | null>(null);

  const visiblePackages = packages.filter((p) => p.status !== "archived");
  const archivedPackages = packages.filter((p) => p.status === "archived");
  const visibleAddons = addons.filter((a) => a.status !== "archived");
  const archivedAddons = addons.filter((a) => a.status === "archived");
  const archivedComponents = components.filter((c) => c.status === "archived");
  const activePackagesCount = packages.filter((p) => p.status === "published").length;

  const errToast = (err: unknown, fallback: string) =>
    toast({ title: getApiErrorMessage(err, fallback), variant: "destructive" });

  // --- package actions ---
  const submitPackageForm = async (input: PackageInput) => {
    if (!packageModal) return;
    try {
      if (packageModal.mode === "create") {
        await createPackage.mutateAsync(input);
        toast({ title: `"${input.name}" created as a Draft.` });
      } else if (packageModal.source) {
        await updatePackage.mutateAsync({ id: packageModal.source.id, input });
        toast({ title: `"${input.name}" updated.` });
      }
      setPackageModal(null);
    } catch (err) {
      errToast(err, "Couldn't save this package.");
    }
  };



  const handleStatusChangeClick = async (pkg: PackageRecord) => {
    if (publishPackage.isPending || revertPackage.isPending) return;
    try {
      if (pkg.status === "published") {
        setPackageToDraft(pkg);
      } else {
        await publishPackage.mutateAsync(pkg.id);
        toast({ title: `"${pkg.name}" is now Published & visible to clients!` });
      }
    } catch (err) {
      errToast(err, "Couldn't publish the package.");
    }
  };

  const confirmRevertToDraft = async () => {
    if (!packageToDraft) return;
    try {
      await revertPackage.mutateAsync(packageToDraft.id);
      toast({ title: `"${packageToDraft.name}" moved to Drafts and hidden from new clients.` });
    } catch (err) {
      errToast(err, "Couldn't revert the package to draft.");
    } finally {
      setPackageToDraft(null);
    }
  };

  const handleArchivePackage = async (pkg: PackageRecord) => {
    try {
      await archivePackageMut.mutateAsync(pkg.id);
      toast({ title: `"${pkg.name}" archived.` });
    } catch (err) {
      errToast(err, "Couldn't archive this package.");
    }
  };

  // --- add-on actions ---
  const submitAddOnForm = async (input: AddOnInput) => {
    if (!addOnModal) return;
    try {
      if (addOnModal.mode === "create") {
        await createAddOn.mutateAsync(input);
        toast({ title: `"${input.name}" created.` });
      } else if (addOnModal.source) {
        await updateAddOn.mutateAsync({ id: addOnModal.source.id, input });
        toast({ title: `"${input.name}" updated.` });
      }
      setAddOnModal(null);
    } catch (err) {
      errToast(err, "Couldn't save this add-on.");
    }
  };

  const handleArchiveAddOn = async (addon: AddOnRecord) => {
    try {
      await archiveAddOnMut.mutateAsync(addon.id);
      toast({ title: `"${addon.name}" archived.` });
    } catch (err) {
      errToast(err, "Couldn't archive this add-on.");
    }
  };

  // --- restore / permanent delete (packages & add-ons) ---
  const restoreItem = async (id: string, type: "package" | "addon") => {
    try {
      if (type === "package") {
        await restorePackageMut.mutateAsync(id);
        toast({ title: "Package restored as a Draft." });
      } else {
        await restoreAddOnMut.mutateAsync(id);
        toast({ title: "Add-on restored to active list." });
      }
    } catch (err) {
      errToast(err, "Couldn't restore the item.");
    }
  };

  const confirmPermanentDelete = async () => {
    if (!itemToDeletePermanently) return;
    try {
      if (itemToDeletePermanently.type === "package") {
        await deletePackageMut.mutateAsync(itemToDeletePermanently.id);
      } else {
        await deleteAddOnMut.mutateAsync(itemToDeletePermanently.id);
      }
      toast({ title: `Permanently deleted ${itemToDeletePermanently.name}.` });
    } catch (err) {
      errToast(err, "Couldn't permanently delete this item. It may have historical bookings attached.");
    } finally {
      setItemToDeletePermanently(null);
    }
  };

  // --- custom package config toggle ---
  // Only sends `enabled`: the backend keeps every stored pricing field.
  const confirmCustomToggle = async () => {
    if (pendingCustomToggle === null) return;
    setActiveTab(pendingCustomToggle ? "custom" : "fixed")
    try {
      await updateConfig.mutateAsync({
        enabled: pendingCustomToggle,
      });
      toast({
        title: pendingCustomToggle
          ? "Custom package calculator enabled for clients."
          : "Custom package calculator disabled. Clients can only select fixed packages.",
      });
    } catch (err) {
      errToast(err, "Couldn't update the custom package setting.");
    } finally {
      setPendingCustomToggle(null);
    }
  };

  const isLoading = packagesLoading || addonsLoading || configLoading || componentsLoading;

  return (
    <DashboardLayout>
      <div className="max-w-5xl mx-auto space-y-8 animate-fade-up pb-24">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-heading font-bold">Services & Packages</h1>
            <p className="text-sm text-muted-foreground mt-1">Configure your service catalogs, custom calculator rates, and optional add-ons.</p>
          </div>
          <Button variant="outline" className="gap-2 h-9 text-xs" onClick={() => setIsArchiveModalOpen(true)}>
            <FileBox className="w-4 h-4" />
            View Archive ({archivedPackages.length + archivedAddons.length + archivedComponents.length})
          </Button>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading your catalog...
          </div>
        )}

        {!isLoading && (
        <>
        {/* Bookability Status Banner */}
        {activePackagesCount < 1 && (
          <div className="p-4 rounded-xl border flex items-start gap-3 bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-300">
            <Info className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <strong>Bookability Requirement:</strong> To be bookable by clients online, your account must have an approved application, an active profile, at least 6–12 portfolio photos, and <strong>at least 1 Published package</strong>.
              <span className="block mt-1 font-semibold">
                Current Published Packages: {activePackagesCount} ⚠️ Needs at least 1 Published package
              </span>
            </div>
          </div>
        )}

        {/* CUSTOM PACKAGE SUMMARY */}
        <section className="bg-card rounded-xl border border-border/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 card-shadow transition-shadow hover:shadow-md">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Wand2 className="w-4 h-4 text-primary" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <h3 className="font-heading font-semibold text-base">Custom Package Calculator</h3>
                {customConfig?.enabled ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Enabled
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> Disabled
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground max-w-2xl">
                {customConfig?.enabled
                  ? `${pricingSummary(customConfig)} · ${components.filter((c) => c.status !== "archived").length} rate component${components.filter((c) => c.status !== "archived").length === 1 ? "" : "s"}.`
                  : "Clients can only select fixed packages."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-muted-foreground">{customConfig?.enabled ? "On" : "Off"}</span>
            <Switch checked={customConfig?.enabled ?? false} onCheckedChange={(checked) => { if (blockIfDirty()) return; setPendingCustomToggle(checked); }} />
          </div>
        </section>

        {/* TABS */}
        <div className="flex gap-1 border-b border-border">
          {([["fixed", "Fixed Packages"], ...(customConfig?.enabled ? [["custom", "Custom Package"]] : [])] as [string, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => { if (id !== tab && blockIfDirty()) return; setActiveTab(id as "fixed" | "custom"); }}
              className={cn(
                "px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors",
                tab === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "custom" && (
          <CustomPackageDrawer
            inline
            customConfig={customConfig}
            components={components}
            onClose={() => { if (blockIfDirty()) return; setActiveTab("fixed"); }}
            onToggleEnabled={(checked) => { if (blockIfDirty()) return; setPendingCustomToggle(checked); }}
            onDirtyChange={setCustomDirty}
            updateConfig={updateConfig}
            createComponent={createComponent}
            updateComponentMut={updateComponentMut}
            archiveComponentMut={archiveComponentMut}
            errToast={errToast}
          />
        )}

        {tab === "fixed" && (
        <>

        {/* SECTION 1: FIXED PACKAGES */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h3 className="font-heading font-semibold flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" /> Fixed Photographer Packages
              </h3>
              <p className="text-xs text-muted-foreground">Predefined photography packages that clients can select directly.</p>
            </div>
            <Button size="sm" className="gap-1.5 text-xs h-8" onClick={() => setPackageModal({ mode: "create", initial: emptyPackageForm() })}>
              <Plus className="w-3.5 h-3.5" /> Add Fixed Package
            </Button>
          </div>

          {visiblePackages.length === 0 ? (
            <div className="flex flex-col items-center gap-2 text-muted-foreground bg-muted/10 p-6 rounded-lg text-center">
              <PackageX className="w-6 h-6 opacity-60" />
              <p className="text-xs italic">No fixed packages yet. Click "Add Fixed Package" to create one.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {visiblePackages.map((pk) => (
                <div key={pk.id} className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 ${pk.status === "draft" ? "bg-card border-dashed border-border" : "bg-muted/10 border-border hover:border-primary/40"}`}>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      {pk.status === "published" ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                          <Eye className="w-3 h-3" /> Published
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                          <EyeOff className="w-3 h-3" /> Draft
                        </span>
                      )}
                      <span className="text-sm font-bold text-foreground">₱{pk.price.toLocaleString()}</span>
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-foreground">{pk.name}</p>
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{pk.description}</p>
                    </div>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <ListChecks className="w-3 h-3" /> {pk.includedItems.length} inclusion{pk.includedItems.length === 1 ? "" : "s"}
                      <span className="mx-1">·</span>
                      {pk.scheduleMode === "open" ? "Open-ended" : pk.durationMinutes ? `${pk.durationMinutes} min` : "—"}
                    </p>
                  </div>

                  <div className="border-t border-border/50 pt-3 space-y-2">
                    <div className="flex items-center gap-2">
                      {pk.status !== "published" && (
                      <Button size="sm" variant="outline" className="flex-1 text-xs h-8 gap-1.5" onClick={() => setPackageModal({ mode: "edit", source: pk, initial: packageFormFromRecord(pk) })}>
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </Button>
                      )}
                      <Button
                        variant={pk.status === "published" ? "secondary" : "default"}
                        className="flex-1 text-xs h-8 gap-1.5"
                        disabled={publishPackage.isPending || revertPackage.isPending}
                        onClick={() => handleStatusChangeClick(pk)}
                      >
                        {(publishPackage.isPending || revertPackage.isPending) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {pk.status === "published" ? "Revert to Draft" : "Publish"}
                      </Button>
                      {pk.status !== "published" && (
                        <Button variant="outline" size="icon" className="h-8 w-8 shrink-0 text-destructive hover:bg-destructive/10" onClick={() => handleArchivePackage(pk)} title="Archive">
                          <Archive className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>

                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* SECTION 2: ADD-ONS */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h3 className="font-heading font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" /> Optional Add-ons
              </h3>
              <p className="text-xs text-muted-foreground">Optional extras clients can append to fixed or custom package requests.</p>
            </div>
            <Button size="sm" className="h-8 text-xs gap-1.5" onClick={() => setAddOnModal({ mode: "create", initial: emptyAddOnForm() })}>
              <Plus className="w-3.5 h-3.5" /> Add Add-on
            </Button>
          </div>

          {visibleAddons.length === 0 ? (
            <div className="flex flex-col items-center gap-2 text-muted-foreground bg-muted/10 p-6 rounded-lg text-center">
              <Sparkles className="w-6 h-6 opacity-60" />
              <p className="text-xs italic">No add-ons yet. Click "Add Add-on" to create one.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleAddons.map((a) => (
                <div key={a.id} className="flex items-center gap-3 p-3.5 rounded-xl border border-border bg-muted/20 transition-all duration-200 hover:shadow-md hover:border-primary/30">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{a.name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{a.description}</p>
                  </div>
                  <span className="text-xs font-semibold shrink-0">₱{a.price.toLocaleString()}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => setAddOnModal({ mode: "edit", source: a, initial: addOnFormFromRecord(a) })} title="Edit">
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => setAddOnToArchive(a)} title="Archive">
                      <Archive className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        </>
        )}
        </>
        )}
      </div>

      {/* ADD / EDIT FIXED PACKAGE MODAL */}
      {packageModal && (
        <PackageFormModal
          mode={packageModal.mode}
          initial={packageModal.initial}
          onClose={() => setPackageModal(null)}
          onSubmit={submitPackageForm}
          isSaving={createPackage.isPending || updatePackage.isPending}
        />
      )}

      {/* ADD / EDIT ADD-ON MODAL */}
      {addOnModal && (
        <AddOnFormModal
          mode={addOnModal.mode}
          initial={addOnModal.initial}
          onClose={() => setAddOnModal(null)}
          onSubmit={submitAddOnForm}
          isSaving={createAddOn.isPending || updateAddOn.isPending}
        />
      )}



      {/* CONFIRM TOGGLE CUSTOM PACKAGE MODAL */}
      {pendingCustomToggle !== null && (
        <ModalShell title={pendingCustomToggle ? "Enable Calculator?" : "Disable Calculator?"}
          icon={pendingCustomToggle ? <Wand2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
          onClose={() => setPendingCustomToggle(null)}
          busy={updateConfig.isPending}
        >
          <p className="text-xs text-muted-foreground leading-relaxed">
            {pendingCustomToggle
              ? "Clients will be able to build their own tailored photography sessions using your custom calculator rates."
              : "Clients will be restricted to selecting from your fixed packages only. The custom calculator will be hidden from your booking page."}
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setPendingCustomToggle(null)}>Cancel</Button>
            <Button variant={pendingCustomToggle ? "default" : "destructive"} size="sm" onClick={confirmCustomToggle} disabled={updateConfig.isPending}>
              {pendingCustomToggle ? "Enable Custom Packages" : "Disable Custom Packages"}
            </Button>
          </div>
        </ModalShell>
      )}

      {/* ARCHIVE ADD-ON CONFIRMATION */}
      {addOnToArchive && (
        <ModalShell title="Archive this add-on?" icon={<Archive className="w-5 h-5 text-destructive" />} onClose={() => setAddOnToArchive(null)}>
          <p className="text-xs text-muted-foreground leading-relaxed">
            "{addOnToArchive.name}" will be hidden from clients and can't be chosen for new bookings. Existing bookings keep it. You can restore it later from View Archive.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setAddOnToArchive(null)}>Cancel</Button>
            <Button
              variant="destructive" size="sm" disabled={archiveAddOnMut.isPending}
              onClick={async () => { await handleArchiveAddOn(addOnToArchive); setAddOnToArchive(null); }}
            >
              Archive
            </Button>
          </div>
        </ModalShell>
      )}

      {/* REVERT TO DRAFT MODAL */}
      {packageToDraft && (
        <ModalShell title="Revert to Draft?" icon={<Info className="w-5 h-5 text-amber-500" />} onClose={() => setPackageToDraft(null)}>
          <p className="text-xs text-muted-foreground">Hide "{packageToDraft.name}" from new client catalog.</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            This package will no longer be visible for new client bookings. Existing bookings or submitted requests for this package will remain unaffected.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setPackageToDraft(null)}>Cancel</Button>
            <Button variant="default" size="sm" onClick={confirmRevertToDraft} disabled={revertPackage.isPending}>Confirm & Hide</Button>
          </div>
        </ModalShell>
      )}

      {/* ARCHIVE MANAGEMENT MODAL */}
      {isArchiveModalOpen && (
        <ModalShell title="Archived Items" icon={<FileBox className="w-5 h-5 text-primary" />} onClose={() => setIsArchiveModalOpen(false)} maxWidth="max-w-2xl">
          <p className="text-xs text-muted-foreground">
            Restore archived items back to active status, or permanently delete packages/add-ons that have no conflicting historical bookings. Archived calculator tiers can only be restored, not permanently deleted.
          </p>

          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Archived Packages</h4>
            {archivedPackages.length > 0 ? (
              archivedPackages.map((p) => (
                <div key={p.id} className="p-3 rounded-lg border bg-muted/20 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-xs text-foreground">{p.name}</p>
                    <p className="text-[11px] text-muted-foreground">₱{p.price.toLocaleString()} • {p.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => restoreItem(p.id, "package")}>
                      <RotateCcw className="w-3 h-3" /> Restore
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => setItemToDeletePermanently({ id: p.id, type: "package", name: p.name })}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground italic bg-muted/10 p-3 rounded-lg text-center">No archived packages.</p>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Archived Add-ons</h4>
            {archivedAddons.length > 0 ? (
              archivedAddons.map((a) => (
                <div key={a.id} className="p-3 rounded-lg border bg-muted/20 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-xs text-foreground">{a.name}</p>
                    <p className="text-[11px] text-muted-foreground">₱{a.price.toLocaleString()} • {a.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => restoreItem(a.id, "addon")}>
                      <RotateCcw className="w-3 h-3" /> Restore
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => setItemToDeletePermanently({ id: a.id, type: "addon", name: a.name })}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground italic bg-muted/10 p-3 rounded-lg text-center">No archived add-ons.</p>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Archived Calculator Tiers</h4>
            {archivedComponents.length > 0 ? (
              archivedComponents.map((c) => (
                <div key={c.id} className="p-3 rounded-lg border bg-muted/20 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-xs text-foreground">{c.label}</p>
                    <p className="text-[11px] text-muted-foreground">+₱{c.priceAddition.toLocaleString()} • {c.tierName ?? "Add-on"}</p>
                  </div>
                  <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={async () => {
                    try {
                      await restoreComponentMut.mutateAsync(c.id);
                      toast({ title: `"${c.label}" restored.` });
                    } catch (err) {
                      errToast(err, "Couldn't restore this tier.");
                    }
                  }}>
                    <RotateCcw className="w-3 h-3" /> Restore
                  </Button>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground italic bg-muted/10 p-3 rounded-lg text-center">No archived tiers.</p>
            )}
          </div>
        </ModalShell>
      )}

      {/* PERMANENT DELETE CONFIRMATION MODAL */}
      {itemToDeletePermanently && (
        <ModalShell title="Permanently Delete Item?" icon={<AlertTriangle className="w-5 h-5 text-destructive" />} onClose={() => setItemToDeletePermanently(null)} maxWidth="max-w-sm">
          <p className="text-xs text-muted-foreground leading-relaxed">
            Are you sure you want to permanently delete <strong className="text-foreground">"{itemToDeletePermanently.name}"</strong>? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setItemToDeletePermanently(null)}>Cancel</Button>
            <Button variant="destructive" size="sm" onClick={confirmPermanentDelete}>Permanently Delete</Button>
          </div>
        </ModalShell>
      )}
    </DashboardLayout>
  );
}

// ---------- Configure Custom Package drawer ----------
function CustomPackageDrawer({
  inline = false,
  customConfig, components, onClose, onToggleEnabled, onDirtyChange,
  updateConfig, createComponent, updateComponentMut, archiveComponentMut,
  errToast,
}: {
  inline?: boolean;
  customConfig: CustomPackageConfigRecord | undefined;
  components: CustomComponentRecord[];
  onClose: () => void;
  onToggleEnabled: (checked: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  updateConfig: ReturnType<typeof useUpdateCustomPackageConfig>;
  createComponent: ReturnType<typeof useCreateCustomComponent>;
  updateComponentMut: ReturnType<typeof useUpdateCustomComponent>;
  archiveComponentMut: ReturnType<typeof useArchiveCustomComponent>;
  errToast: (err: unknown, fallback: string) => void;
}) {
  const [baseFee, setBaseFee] = useState<number>(customConfig?.baseFee ?? 0);
  useEffect(() => setBaseFee(customConfig?.baseFee ?? 0), [customConfig?.baseFee]);

  // Extra time reserved after every custom-package booking (prep, travel,
  // equipment packing) — mirrors a fixed Package's buffer_minutes, but there's
  // only one value per photographer since custom bookings have no single
  // package row to attach it to. Applied server-side in CreateBookingAction::
  // resolveCustomPackage(): reserved time = coverage duration + this buffer.
  const [bufferMinutes, setBufferMinutes] = useState<number>(customConfig?.bufferMinutes ?? 0);
  useEffect(() => setBufferMinutes(customConfig?.bufferMinutes ?? 0), [customConfig?.bufferMinutes]);
  const bufferDirty = Number(bufferMinutes) !== Number(customConfig?.bufferMinutes ?? 0);

  // One pricing method per photographer. Price never decides the schedule:
  // per-day / per-person use "agreed coverage hours" for scheduling only.
  const storedModel: CustomPricingModel = customConfig?.pricingModel ?? (customConfig?.hourlyRate != null ? "hourly" : "fixed");
  const [pricingModel, setPricingModel] = useState<CustomPricingModel>(storedModel);
  useEffect(() => setPricingModel(storedModel), [storedModel]);

  const [hourlyRate, setHourlyRate] = useState<number>(customConfig?.hourlyRate ?? 0);
  useEffect(() => setHourlyRate(customConfig?.hourlyRate ?? 0), [customConfig?.hourlyRate]);

  const [minHours, setMinHours] = useState<number>(customConfig?.minHours ?? 1);
  useEffect(() => setMinHours(customConfig?.minHours ?? 1), [customConfig?.minHours]);
  const [maxHours, setMaxHours] = useState<number>(customConfig?.maxHours ?? 8);
  useEffect(() => setMaxHours(customConfig?.maxHours ?? 8), [customConfig?.maxHours]);

  const [unitRate, setUnitRate] = useState<number>(customConfig?.unitRate ?? 0);
  useEffect(() => setUnitRate(customConfig?.unitRate ?? 0), [customConfig?.unitRate]);
  const [coverageHours, setCoverageHours] = useState<number | "">(customConfig?.coverageHours ?? "");
  useEffect(() => setCoverageHours(customConfig?.coverageHours ?? ""), [customConfig?.coverageHours]);
  const [maxPeople, setMaxPeople] = useState<number | "">(customConfig?.maxPeople ?? "");
  useEffect(() => setMaxPeople(customConfig?.maxPeople ?? ""), [customConfig?.maxPeople]);

  // Multiple sessions under one custom booking (available with every pricing method).
  const [multiEnabled, setMultiEnabled] = useState<boolean>(customConfig?.allowsMultipleSessions ?? false);
  useEffect(() => setMultiEnabled(customConfig?.allowsMultipleSessions ?? false), [customConfig?.allowsMultipleSessions]);
  const [maxSessions, setMaxSessions] = useState<number | "">(customConfig?.maxSessions ?? "");
  useEffect(() => setMaxSessions(customConfig?.maxSessions ?? ""), [customConfig?.maxSessions]);

  const isUnitModel = pricingModel === "per_day" || pricingModel === "per_person";

  // Everything for the chosen pricing method saves together as one unit.
  const pricingDirty =
    pricingModel !== storedModel
    || (pricingModel === "fixed" && Number(baseFee) !== Number(customConfig?.baseFee ?? 0))
    || (pricingModel === "hourly" && (
      Number(hourlyRate) !== Number(customConfig?.hourlyRate ?? 0)

      || Number(minHours) !== Number(customConfig?.minHours ?? 1)
      || Number(maxHours) !== Number(customConfig?.maxHours ?? 8)))
    || (isUnitModel && (
      Number(unitRate) !== Number(customConfig?.unitRate ?? 0)
      || coverageHours !== (customConfig?.coverageHours ?? "")
      || (pricingModel === "per_person" && maxPeople !== (customConfig?.maxPeople ?? ""))))
    || (pricingModel === "per_day" && (
      multiEnabled !== (customConfig?.allowsMultipleSessions ?? false)
      || (multiEnabled && maxSessions !== (customConfig?.maxSessions ?? ""))));

  const pricingError = (() => {
    if (!customConfig?.enabled) return "";
    if (pricingModel === "fixed" && (!Number(baseFee) || Number(baseFee) <= 0)) return "Base session fee is required while fixed pricing is on.";
    if (pricingModel === "hourly") {
      if (!Number(hourlyRate) || Number(hourlyRate) <= 0) return "Rate per hour is required and must be greater than 0.";
      if (!Number(minHours) || Number(minHours) <= 0) return "Min. hours must be greater than 0.";
      if (Number(maxHours) < Number(minHours)) return "Max. hours can't be less than min. hours.";
    }
    if (isUnitModel && (!Number(unitRate) || Number(unitRate) <= 0)) return `Rate per ${pricingModel === "per_day" ? "day" : "person"} is required and must be greater than 0.`;
            if (pricingModel === "per_day" && multiEnabled && maxSessions !== "" && Number(maxSessions) < 2) return "Maximum sessions must be at least 2, or leave it blank for no limit.";
    return "";
  })();

  // ---- Staged (unsaved) changes: nothing below is sent until "Save Changes" ----
  type StagedEdit = { label: string; price: number; durationMinutes: number | null };
  type StagedCreate = {
    key: string; type: "tier_option" | "flat_option"; tierName: string | null;
    label: string; price: number; durationMinutes: number | null;
  };
  const [stagedEdits, setStagedEdits] = useState<Record<string, StagedEdit>>({});
  const [stagedCreates, setStagedCreates] = useState<StagedCreate[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const nextKey = () => `new-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingFields, setEditingFields] = useState<StagedEdit>({ label: "", price: 0, durationMinutes: null });

  const [addOptionTier, setAddOptionTier] = useState<string | null>(null);
  const [newOption, setNewOption] = useState<{ label: string; price: number; durationMinutes: number | null }>({ label: "", price: 0, durationMinutes: null });

  const [showNewTierForm, setShowNewTierForm] = useState(false);
  const [newTier, setNewTier] = useState<{ tierName: string; options: { label: string; price: number; durationMinutes: number | null }[] }>({
    tierName: "", options: [{ label: "", price: 0, durationMinutes: null }],
  });

  const [showFlatForm, setShowFlatForm] = useState(false);
  const [newFlat, setNewFlat] = useState({ label: "", price: 0 });

  const tierGroups: Record<string, CustomComponentRecord[]> = {};
  for (const c of components) {
    if (c.type === "tier_option" && c.status !== "archived" && c.tierName) (tierGroups[c.tierName] ??= []).push(c);
  }
  const flatOptions = components.filter((c) => c.type === "flat_option" && c.status !== "archived");

  // A brand-new tier is just a tier name that only has staged options.
  const stagedByTier: Record<string, StagedCreate[]> = {};
  for (const s of stagedCreates) {
    if (s.type === "tier_option" && s.tierName) (stagedByTier[s.tierName] ??= []).push(s);
  }
  const stagedFlat = stagedCreates.filter((s) => s.type === "flat_option");
  const allTierNames = Array.from(new Set([...Object.keys(tierGroups), ...Object.keys(stagedByTier)]));
  const tierCount = (name: string) => (tierGroups[name]?.length ?? 0) + (stagedByTier[name]?.length ?? 0);

  const isDirty = pricingDirty || bufferDirty || Object.keys(stagedEdits).length > 0 || stagedCreates.length > 0;
  // Tell the parent, so it can block tab switching / disabling while there are unsaved changes.
  useEffect(() => { onDirtyChange(isDirty); }, [isDirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirtyChange(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const viewOf = (c: CustomComponentRecord): StagedEdit =>
    stagedEdits[c.id] ?? { label: c.label, price: c.priceAddition, durationMinutes: c.durationMinutes };

  const startEdit = (c: CustomComponentRecord) => {
    setEditingId(c.id);
    setEditingFields(viewOf(c));
  };

  // "Done" on an edit row only stages the change locally.
  const stageEdit = (c: CustomComponentRecord) => {
    const label = editingFields.label.trim();
    if (!label) {
      toast({ title: "Label is required.", variant: "destructive" });
      return;
    }
    const price = Number(editingFields.price) || 0;
    const unchanged = label === c.label && price === c.priceAddition && editingFields.durationMinutes === c.durationMinutes;
    setStagedEdits((prev) => {
      const next = { ...prev };
      if (unchanged) delete next[c.id];
      else next[c.id] = { label, price, durationMinutes: editingFields.durationMinutes };
      return next;
    });
    setEditingId(null);
  };

  // Archive stays immediate, but never silently discards unsaved edits to that item.
  const archiveItem = async (c: CustomComponentRecord) => {
    if (stagedEdits[c.id]) {
      toast({ title: "Save or discard your changes first.", variant: "destructive" });
      return;
    }
    try {
      await archiveComponentMut.mutateAsync(c.id);
      toast({ title: `"${c.label}" archived.` });
    } catch (err) {
      errToast(err, "Couldn't archive this item.");
    }
  };

  const removeStaged = (key: string) => setStagedCreates((prev) => prev.filter((s) => s.key !== key));

  const submitAddOption = (tierName: string) => {
    if (!newOption.label.trim()) {
      toast({ title: "Please enter a label for this option.", variant: "destructive" });
      return;
    }
    if (tierCount(tierName) >= 4) {
      toast({ title: "Each tier can have at most 4 options.", variant: "destructive" });
      return;
    }
    setStagedCreates((prev) => [...prev, {
      key: nextKey(), type: "tier_option", tierName,
      label: newOption.label.trim(), price: Number(newOption.price) || 0, durationMinutes: newOption.durationMinutes,
    }]);
    setNewOption({ label: "", price: 0, durationMinutes: null });
    setAddOptionTier(null);
  };

  const updateNewTierOption = (index: number, patch: Partial<{ label: string; price: number; durationMinutes: number | null }>) => {
    setNewTier((prev) => ({ ...prev, options: prev.options.map((o, i) => (i === index ? { ...o, ...patch } : o)) }));
  };
  const addNewTierOptionRow = () => setNewTier((prev) => (prev.options.length >= 4 ? prev : { ...prev, options: [...prev.options, { label: "", price: 0, durationMinutes: null }] }));
  const removeNewTierOptionRow = (index: number) => setNewTier((prev) => ({ ...prev, options: prev.options.filter((_, i) => i !== index) }));

  const submitNewTier = () => {
    const name = newTier.tierName.trim();
    if (!name) {
      toast({ title: "Please name this tier.", variant: "destructive" });
      return;
    }
    if (allTierNames.includes(name)) {
      toast({ title: "A tier with this name already exists — add options to it instead.", variant: "destructive" });
      return;
    }
    const filled = newTier.options.filter((o) => o.label.trim());
    if (filled.length === 0) {
      toast({ title: "Please add at least one option.", variant: "destructive" });
      return;
    }
    setStagedCreates((prev) => [
      ...prev,
      ...filled.map((o) => ({
        key: nextKey(), type: "tier_option" as const, tierName: name,
        label: o.label.trim(), price: Number(o.price) || 0, durationMinutes: o.durationMinutes,
      })),
    ]);
    setNewTier({ tierName: "", options: [{ label: "", price: 0, durationMinutes: null }] });
    setShowNewTierForm(false);
  };

  const submitFlatOption = () => {
    if (!newFlat.label.trim()) {
      toast({ title: "Please enter a label for this extra.", variant: "destructive" });
      return;
    }
    setStagedCreates((prev) => [...prev, {
      key: nextKey(), type: "flat_option", tierName: null,
      label: newFlat.label.trim(), price: Number(newFlat.price) || 0, durationMinutes: null,
    }]);
    setNewFlat({ label: "", price: 0 });
    setShowFlatForm(false);
  };

  const handleDiscard = () => {
    setBaseFee(customConfig?.baseFee ?? 0);
    setBufferMinutes(customConfig?.bufferMinutes ?? 0);
    setPricingModel(storedModel);
    setHourlyRate(customConfig?.hourlyRate ?? 0);

    setMinHours(customConfig?.minHours ?? 1);
    setMaxHours(customConfig?.maxHours ?? 8);
    setUnitRate(customConfig?.unitRate ?? 0);
    setCoverageHours(customConfig?.coverageHours ?? "");
    setMaxPeople(customConfig?.maxPeople ?? "");
    setMultiEnabled(customConfig?.allowsMultipleSessions ?? false);
    setMaxSessions(customConfig?.maxSessions ?? "");
    setStagedEdits({});
    setStagedCreates([]);
    setEditingId(null);
    setAddOptionTier(null);
    setNewOption({ label: "", price: 0, durationMinutes: null });
    setShowNewTierForm(false);
    setNewTier({ tierName: "", options: [{ label: "", price: 0, durationMinutes: null }] });
    setShowFlatForm(false);
    setNewFlat({ label: "", price: 0 });
    setSaveError(null);
  };

  // Saves everything with the EXISTING endpoints, one request at a time.
  // Every operation that succeeds is removed from the staged state right away,
  // so a retry only repeats what failed (and never re-creates something that was saved).
  const handleSaveAll = async () => {
    if (editingId) {
      toast({ title: "Finish or cancel the item you're editing first.", variant: "destructive" });
      return;
    }
    if (pricingError) {
      setSaveError(pricingError);
      toast({ title: pricingError, variant: "destructive" });
      return;
    }
    setSaveError(null);
    setIsSaving(true);
    const failures: string[] = [];

    // 1. Pricing + buffer: ONE call to the config endpoint. Only changed sections are sent;
    //    keys left out keep their stored values on the backend.
    if (pricingDirty || bufferDirty) {
      const payload: CustomPackageConfigInput = {
        enabled: customConfig?.enabled ?? false,
        ...(bufferDirty ? { buffer_minutes: Number(bufferMinutes) || 0 } : {}),
        ...(pricingDirty ? {
          pricing_model: pricingModel,
          base_fee: pricingModel === "fixed" ? (Number(baseFee) || 0) : null,
          base_hours: null,
          hourly_rate: pricingModel === "hourly" ? (Number(hourlyRate) || 0) : null,
          outdoor_hourly_rate: null,
          min_hours: pricingModel === "hourly" ? (Number(minHours) || 1) : null,
          max_hours: pricingModel === "hourly" ? (Number(maxHours) || 8) : null,
          unit_rate: isUnitModel ? (Number(unitRate) || 0) : null,
          coverage_hours: isUnitModel && coverageHours !== "" ? Number(coverageHours) : null,
          max_people: pricingModel === "per_person" && maxPeople !== "" ? Number(maxPeople) : null,
          allows_multiple_sessions: pricingModel === "per_day" && multiEnabled,
          max_sessions: pricingModel === "per_day" && multiEnabled && maxSessions !== "" ? Number(maxSessions) : null,
          base_fee_mode: null,
        } : {}),
      };
      try {
        await updateConfig.mutateAsync(payload);
      } catch (err) {
        failures.push(getApiErrorMessage(err, "Couldn't save pricing or buffer time."));
      }
    }

    // 2. Edits to existing tier options / extras.
    for (const [id, edit] of Object.entries(stagedEdits)) {
      const c = components.find((x) => x.id === id);
      if (!c) {
        failures.push(`"${edit.label}" no longer exists. Discard to clear it.`);
        continue;
      }
      try {
        await updateComponentMut.mutateAsync({
          id,
          input: {
            type: c.type,
            tier_name: c.tierName,
            label: edit.label,
            price_addition: edit.price,
            duration_minutes: edit.durationMinutes,
          },
        });
        setStagedEdits((prev) => { const next = { ...prev }; delete next[id]; return next; });
      } catch (err) {
        failures.push(`"${edit.label}": ${getApiErrorMessage(err, "couldn't be updated.")}`);
      }
    }

    // 3. New options / new tiers / new extras.
    for (const s of stagedCreates) {
      try {
        await createComponent.mutateAsync({
          type: s.type,
          tier_name: s.tierName,
          label: s.label,
          price_addition: s.price,
          duration_minutes: s.durationMinutes,
        });
        removeStaged(s.key);
      } catch (err) {
        failures.push(`"${s.label}": ${getApiErrorMessage(err, "couldn't be added.")}`);
      }
    }

    setIsSaving(false);
    if (failures.length > 0) {
      setSaveError(failures.join(" "));
      toast({ title: "Some changes couldn't be saved. Your unsaved changes are still here, so you can fix them and try again.", variant: "destructive" });
    } else {
      toast({ title: "Changes saved." });
    }
  };

  const wrap = (children: React.ReactNode) => inline
    ? <section className="bg-card rounded-xl card-shadow border border-border/50 p-6 space-y-4">{children}</section>
    : <ModalShell title="Configure Custom Package" icon={<Wand2 className="w-5 h-5 text-primary" />} onClose={onClose} maxWidth="max-w-2xl">{children}</ModalShell>;

  return wrap(
    <>
      {/* Enable toggle (the top card owns this when shown as a tab) */}
      <div className={cn("flex items-center justify-between gap-4 p-4 rounded-lg border border-border/50 bg-muted/10", inline && "hidden")}>
        <div>
          <p className="text-sm font-semibold">Allow Custom Package Requests</p>
          <p className="text-xs text-muted-foreground mt-0.5">Clients can build a tailored session using the calculator below.</p>
        </div>
        <Switch checked={customConfig?.enabled ?? false} onCheckedChange={onToggleEnabled} />
      </div>

      {/* Pricing: ONE method. Price never decides the schedule. */}
      <div className="space-y-3 p-3 rounded-lg border border-border">
        <div>
          <p className="text-sm font-semibold">How do you charge for custom packages?</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Pick one. The client's total is calculated automatically.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {PRICING_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setPricingModel(m.id)}
              className={cn(
                "text-left p-3 rounded-lg border-2 transition-colors",
                pricingModel === m.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/30"
              )}
            >
              <div className="flex items-center gap-2">
                <m.icon className={cn("w-4 h-4", pricingModel === m.id ? "text-primary" : "text-muted-foreground")} />
                <p className="text-sm font-semibold">{m.label}</p>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">{m.help}</p>
              <p className="text-[11px] text-primary font-medium mt-1.5">{m.example}</p>
            </button>
          ))}
        </div>

        {pricingModel === "fixed" && (
          <div className="space-y-1.5">
            <Label className="text-xs">
              Base Session Fee (₱) {customConfig?.enabled && <span className="text-destructive">*</span>}
            </Label>
            <Input type="number" min={0} className="h-9 text-sm" value={baseFee === 0 ? "" : baseFee} onChange={(e) => setBaseFee(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))} />
            <p className="text-[11px] text-muted-foreground">One price per booking. Set how long you're booked using Rate Tiers below.</p>
          </div>
        )}

        {pricingModel === "hourly" && (
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label className="text-[11px]"><Clock className="inline w-3 h-3 mr-1 -mt-0.5" />Studio rate / hr (₱) <span className="text-destructive">*</span></Label>
              <Input type="number" min={0} className="h-9 text-sm" value={hourlyRate === 0 ? "" : hourlyRate} onChange={(e) => setHourlyRate(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Min. hours <span className="text-destructive">*</span></Label>
              <Input type="number" min={1} max={24} className="h-9 text-sm" value={minHours} onChange={(e) => setMinHours(Number(e.target.value) || 1)} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Max. hours <span className="text-destructive">*</span></Label>
              <Input type="number" min={1} max={24} className="h-9 text-sm" value={maxHours} onChange={(e) => setMaxHours(Number(e.target.value) || 1)} />
            </div>
          </div>
        )}



        {isUnitModel && (
          <div className={cn("grid gap-2", pricingModel === "per_person" ? "grid-cols-3" : "grid-cols-2")}>
            <div className="space-y-1">
              <Label className="text-[11px]">{pricingModel === "per_day" ? "Rate per day (₱)" : "Rate per person (₱)"} <span className="text-destructive">*</span></Label>
              <Input type="number" min={0} className="h-9 text-sm" value={unitRate === 0 ? "" : unitRate} onChange={(e) => setUnitRate(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Hours per session (optional)</Label>
              <Input type="number" min={1} max={24} className="h-9 text-sm" value={coverageHours} onChange={(e) => setCoverageHours(e.target.value === "" ? "" : Math.min(24, Math.max(1, Number(e.target.value))))} />
            </div>
            {pricingModel === "per_person" && (
              <div className="space-y-1">
                <Label className="text-[11px]">Max people (optional)</Label>
                <Input type="number" min={1} className="h-9 text-sm" value={maxPeople} onChange={(e) => setMaxPeople(e.target.value === "" ? "" : Math.max(1, Number(e.target.value)))} />
              </div>
            )}
            <p className="col-span-full text-[11px] text-muted-foreground">
              {pricingModel === "per_day"
                ? "Billed per event date. Two sessions on one date = 1 day."
                : "Price = rate × people. Extra sessions don't change it."}
              {" "}Hours per session only sets how long you're reserved. Leave blank to confirm per booking.
            </p>
          </div>
        )}

        {MULTI_SESSIONS_ENABLED && pricingModel === "per_day" && (
          <div className="space-y-2 pt-2 border-t border-border/50">
            <div className="flex items-center justify-between">
              <div className="pr-2">
                <p className="text-sm font-semibold flex items-center gap-1.5"><CalendarPlus className="w-4 h-4 text-primary" />Allow extra days / sessions</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Client can add more dates to one booking. Different dates count as extra days.
                </p>
              </div>
              <Switch checked={multiEnabled} onCheckedChange={setMultiEnabled} />
            </div>
            {multiEnabled && (
              <div className="space-y-1">
                <Label className="text-[11px]">Max sessions (optional)</Label>
                <Input
                  type="number" min={2} max={15} className="h-9 text-sm" value={maxSessions}
                  onChange={(e) => setMaxSessions(e.target.value === "" ? "" : Math.min(15, Number(e.target.value)))}
                />
              </div>
            )}
          </div>
        )}

        {pricingError && <p className="text-[11px] text-destructive">{pricingError}</p>}
      </div>

      {/* Buffer time */}
      <div className="space-y-1.5">
        <Label className="text-xs">Rest time between bookings</Label>
        <p className="text-[11px] text-muted-foreground -mt-0.5">
          Time kept free after each booking for packing up and travel. Clients can't book you during it.
        </p>
        <RestTimeSelect value={bufferMinutes} onChange={setBufferMinutes} />
      </div>

      {/* Tier groups — still configurable whichever pricing method is on;
          duration-tagged options just aren't required from clients outside
          fixed pricing (see Booking.tsx), so leaving this visible doesn't
          hurt and avoids photographers losing already-configured tiers. */}
      <div className="space-y-4 pt-2 border-t border-border/50">
        <div className="flex items-center justify-between gap-4 pt-2">
          <div className="min-w-0">
            <Label className="text-sm font-semibold">Price options</Label>
            <p className="text-[11px] text-muted-foreground mt-0.5">Choices that change the price, like how many hours or how many edited photos. Clients pick one from each group.</p>
          </div>
          <Button size="sm" className="h-9 px-4 text-xs gap-1.5 shrink-0" onClick={() => setShowNewTierForm(true)}>
            <Plus className="w-4 h-4" /> Add option group
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        {allTierNames.map((tierName) => {
          const options = tierGroups[tierName] ?? [];
          const staged = stagedByTier[tierName] ?? [];
          return (
            <div key={tierName} className="min-w-0 rounded-lg border border-border/60 p-3">
              <Label className="text-xs font-semibold">{tierName}</Label>
              <p className="text-[11px] text-muted-foreground mt-0.5 mb-1">Clients pick one option from this tier. {tierCount(tierName)}/4 options.</p>
              <div className="space-y-2">
                {options.map((c) => {
                  const v = viewOf(c);
                  const edited = !!stagedEdits[c.id];
                  return (
                    <div key={c.id} className={cn("flex items-center gap-2 p-2.5 rounded-lg border text-xs", edited ? "border-dashed border-primary/40 bg-primary/5" : "border-border bg-muted/10")}>
                      {editingId === c.id ? (
                        <>
                          <Input className="flex-1 h-7 text-xs" value={editingFields.label} onChange={(e) => setEditingFields((prev) => ({ ...prev, label: e.target.value }))} />
                          <span className="text-muted-foreground">+₱</span>
                          <Input type="number" className="w-24 h-7 text-xs font-semibold" value={editingFields.price === 0 ? "" : editingFields.price} onChange={(e) => setEditingFields((prev) => ({ ...prev, price: e.target.value === "" ? 0 : Number(e.target.value) }))} />
                          {pricingModel === "fixed" && (
                            <Input
                              type="number" min={0} className="w-24 h-7 text-xs" placeholder="Min."
                              title="Coverage duration in minutes — only set this on the option representing how long you'll be shooting, not the client's whole event."
                              value={editingFields.durationMinutes ?? ""}
                              onChange={(e) => setEditingFields((prev) => ({ ...prev, durationMinutes: e.target.value === "" ? null : Number(e.target.value) }))}
                            />
                          )}
                          <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setEditingId(null)}>Cancel</Button>
                          <Button size="sm" className="h-7 text-[11px]" onClick={() => stageEdit(c)}>Done</Button>
                        </>
                      ) : (
                        <>
                          <span className="flex-1 text-muted-foreground cursor-pointer" onClick={() => startEdit(c)}>
                            {v.label}
                            {v.durationMinutes != null && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-medium align-middle">
                                {v.durationMinutes} min coverage
                              </span>
                            )}
                            {edited && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 text-[10px] font-medium align-middle">Unsaved</span>
                            )}
                          </span>
                          <span className="font-semibold">+₱{v.price.toLocaleString()}</span>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground" onClick={() => startEdit(c)} title="Edit"><Pencil className="w-3.5 h-3.5" /></Button>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => archiveItem(c)} title="Archive"><Archive className="w-3.5 h-3.5" /></Button>
                        </>
                      )}
                    </div>
                  );
                })}

                {staged.map((s) => (
                  <div key={s.key} className="flex items-center gap-2 p-2.5 rounded-lg border border-dashed border-primary/40 bg-primary/5 text-xs">
                    <span className="flex-1 text-muted-foreground">
                      {s.label}
                      {s.durationMinutes != null && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-medium align-middle">
                          {s.durationMinutes} min coverage
                        </span>
                      )}
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 text-[10px] font-medium align-middle">Unsaved</span>
                    </span>
                    <span className="font-semibold">+₱{s.price.toLocaleString()}</span>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => removeStaged(s.key)} title="Remove"><X className="w-3.5 h-3.5" /></Button>
                  </div>
                ))}

                {addOptionTier === tierName ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg border border-dashed border-primary/40 text-xs">
                    <Input className="flex-1 h-7 text-xs" placeholder="e.g. 100+ photos, or 2 hours" value={newOption.label} onChange={(e) => setNewOption((prev) => ({ ...prev, label: e.target.value }))} />
                    <span className="text-muted-foreground">+₱</span>
                    <Input type="number" className="w-24 h-7 text-xs" value={newOption.price === 0 ? "" : newOption.price} onChange={(e) => setNewOption((prev) => ({ ...prev, price: e.target.value === "" ? 0 : Number(e.target.value) }))} />
                    {pricingModel === "fixed" && (
                      <Input
                        type="number" min={0} className="w-24 h-7 text-xs" placeholder="Min."
                        title="Coverage duration in minutes — only fill this in if this option represents how long you'll be shooting (e.g. a '2 hours' Coverage Duration tier), not the client's whole event."
                        value={newOption.durationMinutes ?? ""}
                        onChange={(e) => setNewOption((prev) => ({ ...prev, durationMinutes: e.target.value === "" ? null : Number(e.target.value) }))}
                      />
                    )}
                    <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setAddOptionTier(null)}>Cancel</Button>
                    <Button size="sm" className="h-7 text-[11px] gap-1" onClick={() => submitAddOption(tierName)}>
                      <Plus className="w-3 h-3" /> Add
                    </Button>
                  </div>
                ) : tierCount(tierName) < 4 && (
                  <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => { setAddOptionTier(tierName); setNewOption({ label: "", price: 0, durationMinutes: null }); }}>
                    <Plus className="w-3 h-3" /> Add Option
                  </Button>
                )}
              </div>
            </div>
          );
        })}
        </div>

        {showNewTierForm && createPortal(
          <ModalShell
            title="Add Price Option Group"
            icon={<Tag className="w-5 h-5 text-primary" />}
            onClose={() => setShowNewTierForm(false)}
            maxWidth="max-w-lg"
          >
            <div className="space-y-1">
              <Label className="text-xs">Group name</Label>
              <Input className="h-9 text-sm font-semibold" placeholder="Tier name (e.g. Edited Photos, or Coverage Duration)" value={newTier.tierName} onChange={(e) => setNewTier((prev) => ({ ...prev, tierName: e.target.value }))} />
            </div>
            {pricingModel === "fixed" && (
              <p className="text-[11px] text-muted-foreground">
                Only fill in "Min." for a tier where each option represents how long you'll actually be shooting (e.g. a "Coverage Duration" tier with "2 hours" / "4 hours" options) — this is the photography service time, not the length of the client's whole event. Leave it blank for every other tier (photo count, delivery speed, etc.).
              </p>
            )}
            <div className="space-y-2">
              {newTier.options.map((opt, i) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <Input className="flex-1 h-9 text-sm" placeholder="Option label" value={opt.label} onChange={(e) => updateNewTierOption(i, { label: e.target.value })} />
                  <span className="text-muted-foreground">+₱</span>
                  <Input type="number" className="w-24 h-9 text-sm" value={opt.price === 0 ? "" : opt.price} onChange={(e) => updateNewTierOption(i, { price: e.target.value === "" ? 0 : Number(e.target.value) })} />
                  {pricingModel === "fixed" && (
                    <Input
                      type="number" min={0} className="w-20 h-9 text-sm" placeholder="Min."
                      value={opt.durationMinutes ?? ""}
                      onChange={(e) => updateNewTierOption(i, { durationMinutes: e.target.value === "" ? null : Number(e.target.value) })}
                    />
                  )}
                  {newTier.options.length > 1 && (
                    <Button size="sm" variant="ghost" className="h-9 w-9 p-0 text-destructive hover:bg-destructive/10" onClick={() => removeNewTierOptionRow(i)}><X className="w-3.5 h-3.5" /></Button>
                  )}
                </div>
              ))}
            </div>
            {newTier.options.length < 4 && (
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1 self-start" onClick={addNewTierOptionRow}>
                <Plus className="w-3 h-3" /> Add Option ({newTier.options.length}/4)
              </Button>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => setShowNewTierForm(false)}>Cancel</Button>
              <Button size="sm" className="gap-1.5" onClick={submitNewTier}>
                <Plus className="w-3.5 h-3.5" /> Add Tier
              </Button>
            </div>
          </ModalShell>,
          document.body
        )}
      </div>

      {/* Flat options */}
      <div className="space-y-2 pt-2 border-t border-border/50">
        <div className="flex items-center justify-between pt-2">
          <div>
            <Label className="text-xs font-semibold">Extras</Label>
            <p className="text-[11px] text-muted-foreground mt-0.5">Optional extras clients can add to a custom booking, like a rush delivery or an extra album.</p>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => setShowFlatForm((v) => !v)}>
            <Plus className="w-3 h-3" /> Add Extra
          </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-start">
          {flatOptions.map((c) => {
            const v = viewOf(c);
            const edited = !!stagedEdits[c.id];
            return (
              <div key={c.id} className={cn("flex items-center gap-2 p-2.5 rounded-lg border text-xs", editingId === c.id && "col-span-full", edited ? "border-dashed border-primary/40 bg-primary/5" : "border-border bg-muted/10")}>
                {editingId === c.id ? (
                  <>
                    <Input className="flex-1 h-7 text-xs" value={editingFields.label} onChange={(e) => setEditingFields((prev) => ({ ...prev, label: e.target.value }))} />
                    <span className="text-muted-foreground">+₱</span>
                    <Input type="number" className="w-24 h-7 text-xs font-semibold" value={editingFields.price === 0 ? "" : editingFields.price} onChange={(e) => setEditingFields((prev) => ({ ...prev, price: e.target.value === "" ? 0 : Number(e.target.value) }))} />
                    <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setEditingId(null)}>Cancel</Button>
                    <Button size="sm" className="h-7 text-[11px]" onClick={() => stageEdit(c)}>Done</Button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-muted-foreground cursor-pointer" onClick={() => startEdit(c)}>
                      {v.label}
                      {edited && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 text-[10px] font-medium align-middle">Unsaved</span>
                      )}
                    </span>
                    <span className="font-semibold">+₱{v.price.toLocaleString()}</span>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground" onClick={() => startEdit(c)} title="Edit"><Pencil className="w-3.5 h-3.5" /></Button>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => archiveItem(c)} title="Archive"><Archive className="w-3.5 h-3.5" /></Button>
                  </>
                )}
              </div>
            );
          })}
          {stagedFlat.map((s) => (
            <div key={s.key} className="flex items-center gap-2 p-2.5 rounded-lg border border-dashed border-primary/40 bg-primary/5 text-xs">
              <span className="flex-1 text-muted-foreground">
                {s.label}
                <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 text-[10px] font-medium align-middle">Unsaved</span>
              </span>
              <span className="font-semibold">+₱{s.price.toLocaleString()}</span>
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => removeStaged(s.key)} title="Remove"><X className="w-3.5 h-3.5" /></Button>
            </div>
          ))}
          {flatOptions.length === 0 && stagedFlat.length === 0 && !showFlatForm && (
            <p className="col-span-full text-[11px] text-muted-foreground italic">No custom extras yet.</p>
          )}
          {showFlatForm && (
            <div className="col-span-full flex items-center gap-2 p-2.5 rounded-lg border border-dashed border-primary/40 text-xs">
              <Input className="flex-1 h-7 text-xs" placeholder="e.g. Include RAW Files" value={newFlat.label} onChange={(e) => setNewFlat((prev) => ({ ...prev, label: e.target.value }))} />
              <span className="text-muted-foreground">+₱</span>
              <Input type="number" className="w-24 h-7 text-xs" value={newFlat.price === 0 ? "" : newFlat.price} onChange={(e) => setNewFlat((prev) => ({ ...prev, price: e.target.value === "" ? 0 : Number(e.target.value) }))} />
              <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setShowFlatForm(false)}>Cancel</Button>
              <Button size="sm" className="h-7 text-[11px] gap-1" onClick={submitFlatOption}>
                <Plus className="w-3 h-3" /> Add
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* STICKY ACTION BAR — same pattern as StudioSettings.tsx (portaled so the page's fade-up animation can't affect `fixed`) */}
      {isDirty && createPortal(
        <div className="fixed bottom-0 left-0 right-0 bg-background/90 backdrop-blur-md border-t border-border p-4 z-40 animate-in slide-in-from-bottom-5 shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
          <div className="max-w-5xl mx-auto space-y-3">
            {saveError && (
              <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-md px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium hidden sm:block">You have unsaved custom package changes.</p>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <Button variant="outline" size="sm" onClick={handleDiscard} disabled={isSaving}>Discard</Button>
                <Button size="sm" onClick={handleSaveAll} disabled={isSaving}>
                  {isSaving ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {!inline && (
        <div className="flex justify-end pt-2">
          <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
        </div>
      )}
    </>
  );
}
