import { Camera, Eye, EyeOff, User, Aperture, ArrowLeft, ArrowRight, MapPin, Globe, Upload, Plus, X, Clock, CheckCircle2, ShieldCheck, Mail, Phone, FileText, Info, AlertCircle, Image as ImageIcon, Users, ChevronDown } from "lucide-react";
import Logo from "@/components/Logo";
import toast from "react-hot-toast";
import { useState, useEffect, useLayoutEffect, useRef, useId } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRole, type Role } from "@/contexts/RoleContext";
import { getAuthToken } from "@/lib/tokenStorage";
import { locationService, type Province, type CityMunicipality, type Barangay } from "@/services/locationService";
import { cn } from "@/lib/utils";
import { IMAGE_ACCEPT } from "@/lib/uploads";
import { prepareImageForUpload } from "@/lib/prepareImage";
import { sanitizeText, sanitizeEmail, sanitizePhone, sanitizeUrl, isValidEmail } from "@/lib/sanitize";

/* ============================================================
   Constants
============================================================ */
const SERVICE_OPTIONS = [
  "Wedding", "Debut", "Birthday", "Engagement", "Pre-Nuptial", "Graduation",
  "Family Portrait", "Couples Shoot", "Corporate Event", "Product Shoot",
  "Baptism", "Lifestyle", "Studio Portrait", "Outdoor Photoshoot",
];

const AREA_PRESETS = [
  "Bulan Only",
  "Bulan and Nearby Municipalities",
  "Anywhere in Sorsogon",
  "Travel Outside Sorsogon",
  "Travel Outside Bicol",
];

const SHOOTING_TYPES = ["Indoor", "Outdoor", "Event Coverage", "Drone / Aerial", "Hybrid (Indoor + Outdoor)"];
const HYBRID = "Hybrid (Indoor + Outdoor)";

const PHOTOGRAPHY_STYLES = [
  "Cinematic", "Moody", "Bright & Airy", "Classic/Traditional", 
  "Vintage/Retro", "Fine Art", "Documentary/Editorial", "Vibrant"
];

const MAX_STYLES = 6;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB per file, same as the backend
const MAX_UPLOAD_LABEL = "2 MB";

// Same file types the backend accepts (mimes:jpg,jpeg,png,pdf)
const DOC_ACCEPT = "image/jpeg,image/png,application/pdf";
const TYPE_LABELS: Record<string, string> = { "image/jpeg": "JPG", "image/png": "PNG", "application/pdf": "PDF" };
const typeListLabel = (accept: string) =>
  accept.split(",").map((t) => TYPE_LABELS[t.trim()] ?? t.trim()).join(", ");
const CLIENT_DRAFT_KEY = "bulan_client_registration_draft";
const REG_STATE_KEY = "bulan_registration_state";

type ClientDraft = {
  savedAt: string;
  name?: string; email?: string; phone?: string; birthday?: string; gender?: string;
  clientAddress?: string; region?: string;
  provinceId?: number | null; cityMunicipalityId?: number | null; barangayId?: number | null;
  manualProvince?: string; manualCity?: string; manualBarangay?: string;
};

const API_BASE = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000/api";
const Facebook = ({ className, size }: { className?: string; size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const Instagram = ({ className, size }: { className?: string; size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
  </svg>
);
// Only Region V (Bicol) has PSGC dropdown data in our location tables.
const BICOL_REGION = "Region V (Bicol Region)";
const REGIONS = [
  "NCR (National Capital Region)",
  "CAR (Cordillera Administrative Region)",
  "Region I (Ilocos Region)",
  "Region II (Cagayan Valley)",
  "Region III (Central Luzon)",
  "Region IV-A (CALABARZON)",
  "MIMAROPA Region",
  BICOL_REGION,
  "Region VI (Western Visayas)",
  "Region VII (Central Visayas)",
  "Region VIII (Eastern Visayas)",
  "Region IX (Zamboanga Peninsula)",
  "Region X (Northern Mindanao)",
  "Region XI (Davao Region)",
  "Region XII (SOCCSKSARGEN)",
  "Region XIII (Caraga)",
  "BARMM (Bangsamoro)",
];



// Frontend labels → backend enum values
const AREA_COVERAGE_MAP: Record<string, string> = {
  "Bulan Only": "bulan_only",
  "Bulan and Nearby Municipalities": "bulan_nearby",
  "Anywhere in Sorsogon": "anywhere_sorsogon",
  "Travel Outside Sorsogon": "travel_outside_sorsogon",
  "Travel Outside Bicol": "travel_outside_bicol",
};

const SHOOTING_TYPE_MAP: Record<string, string> = {
  "Indoor": "indoor",
  "Outdoor": "outdoor",
  "Event Coverage": "event_coverage",
  "Drone / Aerial": "drone_aerial",
  "Hybrid (Indoor + Outdoor)": "hybrid",
};

// Accepts common PH mobile formats (spaces, hyphens, parens, 09..., +63..., 63..., bare 9XX...)
// and normalizes to a single canonical form: +639XXXXXXXXX
function normalizePhilippinePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  if (cleaned.startsWith("+63")) {
    return "+63" + cleaned.slice(3).replace(/\D/g, "");
  }
  if (cleaned.startsWith("63")) {
    return "+63" + cleaned.slice(2).replace(/\D/g, "");
  }
  if (cleaned.startsWith("0")) {
    return "+63" + cleaned.slice(1).replace(/\D/g, "");
  }
  if (cleaned.startsWith("9")) {
    // bare 10-digit mobile number, missing the leading 0 or country code
    return "+63" + cleaned.replace(/\D/g, "");
  }
  // doesn't match any recognized PH mobile pattern — return as-is so
  // validation rejects it instead of fabricating a fake +63 match
  return cleaned;
}

function isValidPhilippinePhone(canonical: string): boolean {
  // PH mobile numbers are always +63 9XX XXX XXXX — the 9 right after
  // +63 is mandatory, not just "any 10 digits"
  return /^\+639\d{9}$/.test(canonical);
}

// Mirrors the backend rule (Password::min(8)->letters()->numbers()) so the
// red messages here always match what the server will accept.
const PASSWORD_RULES = [
  { key: "len", label: "8+ characters", test: (v: string) => v.length >= 8 },
  { key: "letter", label: "A letter", test: (v: string) => /\p{L}/u.test(v) },
  { key: "number", label: "A number", test: (v: string) => /\d/.test(v) },
];
const passwordMeetsRules = (v: string) => PASSWORD_RULES.every((r) => r.test(v));

// Whole number between min and max (inclusive). Empty string is not valid.
const isIntInRange = (v: string, min: number, max: number) =>
  v.trim() !== "" && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;

// Applied to a Field wrapper when it has an error: every input / select /
// textarea / combobox inside gets a red border.
const FIELD_INVALID_CLASSES =
  "[&_input]:border-red-500 [&_select]:border-red-500 [&_textarea]:border-red-500 [&_[role=combobox]]:border-red-500";

function authHeaders(json = true): HeadersInit {
  const token = getAuthToken();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (json) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

async function parseApiResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 422 && data.errors) {
      const messages = Object.values(data.errors as Record<string, string[]>).flat().join(" ");
      throw new Error(messages || data.message || "Validation failed. Please check your inputs.");
    }
    throw new Error(data.message || `Request failed (${response.status}). Please try again.`);
  }
  return data;
}

type AccountType = "client" | "freelancer" | "studio";

const accountTypes: { type: AccountType; role: Role; label: string; desc: string; icon: typeof User }[] = [
  { type: "client", role: "client", label: "Client", desc: "Find & book photographers for your events", icon: User },
  { type: "freelancer", role: "studio", label: "Freelance Photographer", desc: "Offer your photography services independently", icon: Camera },
  { type: "studio", role: "studio", label: "Studio Owner", desc: "Manage your studio, team, and bookings", icon: Aperture },
];
const GENDER_OPTIONS = ["Male", "Female", "Non-binary", "Prefer not to say"] as const;

const STEP_TITLES: Record<AccountType, string[]> = {
  client: ["Account basics", "About you"],
  freelancer: [
    "Account basics", 
    "Photographer info", 
    "About your service", 
    "Verification", 
    "Portfolio upload", 
    "Public Profile & Preview"
  ],
  studio: [
    "Account basics", 
    "Studio info", 
    "About your service", 
    "Verification", 
    "Portfolio upload", 
    "Public Profile & Preview"
  ],
};

/* ============================================================
   Component
============================================================ */
export default function Register() {
  const [step, setStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  // Photographer business classification (checkboxes; a person can be both).
  // accountType stays "client" | "freelancer" | "studio" for the rest of the form:
  // "studio" means studio owner (with or without freelance work), so studio fields show.
  const [photographerSelected, setPhotographerSelected] = useState(false);
  const [isFreelancer, setIsFreelancer] = useState(false);
  const [isStudioOwner, setIsStudioOwner] = useState(false);
  const applyClassification = (free: boolean, studio: boolean) => {
    setIsFreelancer(free);
    setIsStudioOwner(studio);
    setAccountType(studio ? "studio" : free ? "freelancer" : null);
  };
  const [submitted, setSubmitted] = useState(false);
  const [clientCreated, setClientCreated] = useState(false);
  
  // API loading & error state
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const [isResuming, setIsResuming] = useState(
    () =>
      !!getAuthToken() &&
      (searchParams.get("continue") === "true" ||
        searchParams.get("edit") === "true" ||
        searchParams.get("retry") === "true")
  );
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [existingDocs, setExistingDocs] = useState({
    governmentId: false,
    selfieWithId: false,
    businessPermit: false,
    additionalDocuments: 0,
  });
  // Preview of a document already on file (government ID, selfie, permit, additional proof).
  const [docPreview, setDocPreview] = useState<{ title: string; url: string; isImage: boolean } | null>(null);
  const [loadingDocKey, setLoadingDocKey] = useState<string | null>(null);

  const viewExistingDocument = async (key: string, path: string, title: string) => {
    if (loadingDocKey) return;
    setLoadingDocKey(key);
    try {
      const response = await fetch(`${API_BASE}/photographer/application/${path}`, {
        method: "GET",
        headers: authHeaders(false),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "Could not load that document.");
      }
      const blob = await response.blob();
      setDocPreview({ title, url: URL.createObjectURL(blob), isImage: blob.type.startsWith("image/") });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not load that document.");
    } finally {
      setLoadingDocKey(null);
    }
  };

  const closeDocPreview = () => {
    if (docPreview) URL.revokeObjectURL(docPreview.url);
    setDocPreview(null);
  };

  // Active portfolio images already saved for this application (resume / revision).
  const [existingPortfolio, setExistingPortfolio] = useState<{ id: number | string; url: string | null }[]>([]);
  const existingPortfolioCount = existingPortfolio.length;
  const [archivingPortfolioId, setArchivingPortfolioId] = useState<number | string | null>(null);
  const [isResumingApplication, setIsResumingApplication] = useState(false);
  const [hasExistingProfile, setHasExistingProfile] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState<ClientDraft | null>(null);
  const [pendingGeo, setPendingGeo] = useState<{ provinceId: number | null; cityId: number | null; barangayId: number | null } | null>(null);
  const [pendingBarangayName, setPendingBarangayName] = useState("");

  const { refreshApplication, user } = useRole();
  const navigate = useNavigate();
  // No token = a brand-new photographer: nothing exists on the server until the last step.
  const isNewRegistration = !getAuthToken();

  // Field-level validation display. "Missing" errors only appear once the field
  // was left (touched) or the user pressed Continue (showErrors).
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showErrors, setShowErrors] = useState(false);
  const touch = (key: string) => setTouched((t) => (t[key] ? t : { ...t, [key]: true }));
  const revealErrors = () => {
    setShowErrors(true);
    // First problem, in field order, so the user also sees it if the field is off-screen.
    const all = Object.values(raw);
    if (all.length === 1 && typeof all[0].msg === "string") {
      toast.error(all[0].msg, { id: "form-error" });
    } else if (all.length > 0) {
      toast.error(`Please fix the ${all.length} highlighted fields.`, { id: "form-error" });
    }
    setTimeout(() => {
      document
        .querySelector<HTMLElement>('[data-field-error="true"]')
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  };

  // Smooth scroll helper for step transitions
  const handleStepChange = (newStep: number) => {
    setStep(newStep);
    setShowErrors(false);
    setTouched({});
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const wantsResume =
      searchParams.get("continue") === "true" ||
      searchParams.get("edit") === "true" ||
      searchParams.get("retry") === "true";
    if (!wantsResume) return;

    const token = getAuthToken();
    if (!token) return; // not logged in — fall through to normal Step 1

    const resume = async () => {
      setIsResuming(true);
      setResumeError(null);

      try {
        if (searchParams.get("retry") === "true") {
          const reapplyResponse = await fetch(`${API_BASE}/photographer/application/reapply`, {
            method: "POST",
            headers: authHeaders(),
          });
          await parseApiResponse(reapplyResponse);
        }

        // Account basics (Step 2) — name/email/phone come from the authenticated
        // account itself, never re-typed. Password is intentionally never fetched.
        const meResponse = await fetch(`${API_BASE}/auth/me`, {
          method: "GET",
          headers: authHeaders(),
        });
        const mePayload = await parseApiResponse(meResponse);
        const me = mePayload.data ?? mePayload;
        setName(me.name ?? "");
        setEmail(me.email ?? "");
        setPhone(me.phone_number ?? "");

        const appResponse = await fetch(`${API_BASE}/photographer/application`, {
          method: "GET",
          headers: authHeaders(),
        });
        const appPayload = await parseApiResponse(appResponse);
        const application = appPayload.data ?? appPayload;

        if (application.status === "pending_review" || application.status === "approved" || application.status === "rejected") {
          navigate("/photographer/status");
          return;
        }

        // draft or revision_requested — safe to resume editing
        setIsResumingApplication(true);
        const savedStudio = application.is_studio_owner ?? application.photographer_type === "studio";
        const savedFreelancer = application.is_freelancer ?? application.photographer_type !== "studio";
        setPhotographerSelected(true);
        applyClassification(savedFreelancer, savedStudio);
        setBusinessName(application.business_name ?? "");
        const rawLocation: string = application.location ?? "";
        const locParts = rawLocation.split(",").map((p) => p.trim()).filter(Boolean);
        const n = locParts.length;
        if (n >= 3 && /^sorsogon$/i.test(locParts[n - 1]) && /^bulan$/i.test(locParts[n - 2])) {
          setPendingBarangayName(locParts[n - 3]);
          setAddress(locParts.slice(0, n - 3).join(", "));
        } else {
          setAddress(rawLocation);
        }
        setTeamSize(application.team_size != null ? String(application.team_size) : "");
        setFreelanceYears(application.freelance_years_experience != null ? String(application.freelance_years_experience) : "");
        if (savedStudio) {
          setYearsOperating(application.years_active != null ? String(application.years_active) : "");
        } else {
          setYearsExp(application.years_active != null ? String(application.years_active) : "");
        }
        setServices(application.services ?? []);
        setOtherService(application.other_services ?? "");

        const areaLabel = Object.entries(AREA_COVERAGE_MAP).find(([, v]) => v === application.coverage_area)?.[0];
        setAreaCoverage(areaLabel ?? "");

        const shootingLabels = (application.shooting_types ?? [])
          .map((v: string) => Object.entries(SHOOTING_TYPE_MAP).find(([, mv]) => mv === v)?.[0])
          .filter(Boolean) as string[];
        setShootingTypes(shootingLabels);



        setExistingDocs({
          governmentId: !!application.documents_submitted?.government_id,
          selfieWithId: !!application.documents_submitted?.selfie_with_id,
          businessPermit: !!application.documents_submitted?.business_permit,
          additionalDocuments: application.documents_submitted?.additional_documents ?? 0,
        });

        try {
          const portfolioResponse = await fetch(`${API_BASE}/photographer/portfolio`, {
            method: "GET",
            headers: authHeaders(),
          });
          const portfolioPayload = await parseApiResponse(portfolioResponse);
          const activeImages = Array.isArray(portfolioPayload.data)
            ? portfolioPayload.data
                .filter((img: any) => img.status !== "archived")
                .map((img: any) => ({ id: img.id, url: (img.url ?? img.image_url ?? null) as string | null }))
            : [];
          setExistingPortfolio(activeImages);
        } catch {
          // non-fatal — Step 6 will just ask for fresh uploads
        }

        // Step 7 profile — only exists once the applicant reached Step 7 before.
        // A revision-requested user who got that far already has one; a draft
        // interrupted earlier won't. 404 here is expected and non-fatal.
        try {
          const profileResponse = await fetch(`${API_BASE}/photographer/profile`, {
            method: "GET",
            headers: authHeaders(),
          });
          if (profileResponse.ok) {
            const profilePayload = await profileResponse.json();
            const profile = profilePayload.data ?? profilePayload;
            setBio(profile.bio ?? "");
            setPhotographyStyles((profile.style ?? []).slice(0, MAX_STYLES));
            setFacebook(profile.facebook ?? "");
            setInstagram(profile.instagram ?? "");
            setWebsite(profile.website ?? "");
            if (profile.profile_photo_url) setProfilePreview(profile.profile_photo_url);
            if (profile.cover_photo_url) setCoverPreview(profile.cover_photo_url);
            setHasExistingProfile(true);
          }
        } catch {
          // no profile yet — Step 7 stays blank, handled by create (POST) as before
        }

        handleStepChange(2);
      } catch (err) {
        setResumeError(err instanceof Error ? err.message : "Could not load your existing application.");
      } finally {
        setIsResuming(false);
      }
    };

    resume();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Basics
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Photographers prove their email with a 6-digit code BEFORE the account exists.
  const [emailProof, setEmailProof] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeCooldown, setCodeCooldown] = useState(0);
  const [verifyNeededMsg, setVerifyNeededMsg] = useState(false);

  useEffect(() => {
    if (codeCooldown <= 0) return;
    const t = setTimeout(() => setCodeCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [codeCooldown]);

  // A different email needs its own code.
  useEffect(() => {
    setEmailProof(null);
    setCodeSent(false);
    setEmailCode("");
  }, [email]);

  const sendEmailCode = async () => {
    if (sendingCode || codeCooldown > 0) return;
    setSendingCode(true);
    try {
      const response = await fetch(`${API_BASE}/auth/register-photographer/send-code`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 429) {
        setCodeCooldown(Math.min(Number(data.retry_after) || 60, 3600));
        throw new Error(data.message || "Please wait before requesting another code.");
      }
      if (!response.ok) throw new Error(data.message || "Could not send the code. Please try again.");
      setCodeSent(true);
      setCodeCooldown(60);
      toast.success(`If this email can be used, we sent a 6-digit code to ${email.trim()}.`, { id: "email-code" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the code.", { id: "email-code" });
    } finally {
      setSendingCode(false);
    }
  };

  const verifyEmailCode = async () => {
    if (verifyingCode || emailCode.length !== 6) return;
    setVerifyingCode(true);
    try {
      const response = await fetch(`${API_BASE}/auth/register-photographer/verify-code`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ email: email.trim(), code: emailCode }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "That code is invalid or has expired.");
      setEmailProof(data.data?.email_proof ?? data.email_proof ?? null);
      setVerifyNeededMsg(false);
      toast.success("Email verified.", { id: "email-code" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not verify the code.", { id: "email-code" });
    } finally {
      setVerifyingCode(false);
    }
  };

  // Client — about you
  const [profilePicture, setProfilePicture] = useState<File | null>(null);
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [birthday, setBirthday] = useState("");
  const [gender, setGender] = useState("");
  const [clientAddress, setClientAddress] = useState(""); // street / house no.
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [citiesMunicipalities, setCitiesMunicipalities] = useState<CityMunicipality[]>([]);
  const [barangays, setBarangays] = useState<Barangay[]>([]);
  const [provinceId, setProvinceId] = useState<number | null>(null);
  const [cityMunicipalityId, setCityMunicipalityId] = useState<number | null>(null);
  const [barangayId, setBarangayId] = useState<number | null>(null);

  useEffect(() => {
    locationService.getProvinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);
  useEffect(() => {
    setCityMunicipalityId(null); setBarangayId(null); setCitiesMunicipalities([]);
    if (provinceId == null) return;
    locationService.getCitiesMunicipalities(provinceId).then(setCitiesMunicipalities).catch(() => setCitiesMunicipalities([]));
  }, [provinceId]);
  useEffect(() => {
    setBarangayId(null); setBarangays([]);
    if (cityMunicipalityId == null) return;
    locationService.getBarangays(cityMunicipalityId).then(setBarangays).catch(() => setBarangays([]));
  }, [cityMunicipalityId]);

  const [region, setRegion] = useState("");
  const isBicol = region === BICOL_REGION;
  // Outside Region V there is no dropdown data, so these are typed instead.
  const [manualProvince, setManualProvince] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualBarangay, setManualBarangay] = useState("");

  const province = isBicol ? (provinces.find((p) => p.id === provinceId)?.name ?? "") : manualProvince.trim();
  const city = isBicol ? (citiesMunicipalities.find((c) => c.id === cityMunicipalityId)?.name ?? "") : manualCity.trim();
  const barangayName = isBicol ? (barangays.find((b) => b.id === barangayId)?.name ?? "") : manualBarangay.trim();

  // Studio / photographer info
  const [businessName, setBusinessName] = useState("");
  const [address, setAddress] = useState("");
  const [yearsExp, setYearsExp] = useState("");
  const [yearsOperating, setYearsOperating] = useState("");
  const [freelanceYears, setFreelanceYears] = useState("");
  const [teamSize, setTeamSize] = useState("");

  // Service
  const [services, setServices] = useState<string[]>([]);
  const [otherService, setOtherService] = useState("");
  const [areaCoverage, setAreaCoverage] = useState<string>("");
  const [shootingTypes, setShootingTypes] = useState<string[]>([]);

  const handleStep4Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!canStep4) { revealErrors(); return; }
    if (isNewRegistration) { handleStepChange(5); return; }

    setIsLoading(true);
    setApiError(null);

    try {
      const response = await fetch(`${API_BASE}/photographer/application`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          services,
          other_services: otherService.trim() || null,
          coverage_area: AREA_COVERAGE_MAP[areaCoverage] ?? null,
          shooting_types: shootingTypes.map((s) => SHOOTING_TYPE_MAP[s]).filter(Boolean),
        }),
      });
      await parseApiResponse(response);

      setIsLoading(false);
      handleStepChange(5);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : "Unable to save. Please try again.");
      setIsLoading(false);
    }
  };

  // Verification docs
  const [govId, setGovId] = useState<File | null>(null);
  const [selfieId, setSelfieId] = useState<File | null>(null);
  const [businessPermit, setBusinessPermit] = useState<File | null>(null);
  const [additionalProof, setAdditionalProof] = useState<File[]>([]);
  
  // Portfolio Step 6
  const [portfolioFiles, setPortfolioFiles] = useState<File[]>([]);
  const [portfolioPreviews, setPortfolioPreviews] = useState<string[]>([]);

  const handleStep6Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!canStep6Portfolio) { revealErrors(); return; }
    if (isNewRegistration) { handleStepChange(7); return; }

    setIsLoading(true);
    setApiError(null);

    const failed: string[] = [];

    for (const file of portfolioFiles) {
      try {
        const formData = new FormData();
        formData.append("image", file);
        const response = await fetch(`${API_BASE}/photographer/portfolio`, {
          method: "POST",
          headers: authHeaders(false),
          body: formData,
        });
        await parseApiResponse(response);
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : "Unknown error";
        failed.push(`${file.name} (${reason})`);
      }
    }

    setIsLoading(false);

    if (failed.length > 0) {
      setApiError(`${failed.length} image(s) failed to upload — ${failed.join("; ")}. Remove and re-add them, then try again.`);
      return;
    }

    handleStepChange(7);
  };

  // Step 7: Public profile preview & assets
  const [bio, setBio] = useState("");
  const [photographyStyles, setPhotographyStyles] = useState<string[]>([]);
  const [customStyleInput, setCustomStyleInput] = useState(""); 
  const [coverPhoto, setCoverPhoto] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [website, setWebsite] = useState("");

    // --- Client draft: detect on load ---
  useEffect(() => {
    const wantsResume =
      searchParams.get("continue") === "true" ||
      searchParams.get("edit") === "true" ||
      searchParams.get("retry") === "true";
    if (wantsResume) return;
    if (getAuthToken()) return; // logged in: a client draft doesn't apply
    try { if (sessionStorage.getItem(REG_STATE_KEY)) return; } catch { /* ignore */ }
    try {
      const raw = localStorage.getItem(CLIENT_DRAFT_KEY);
      if (raw) setDraftPrompt(JSON.parse(raw));
    } catch {
      localStorage.removeItem(CLIENT_DRAFT_KEY);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Client draft: autosave (password is never saved) ---
  useEffect(() => {
    if (accountType !== "client" || step < 2 || clientCreated) return;
    const hasData = name.trim() || email.trim() || phone.trim() || birthday || gender || clientAddress.trim() || region;
    if (!hasData) return;
    try {
      localStorage.setItem(CLIENT_DRAFT_KEY, JSON.stringify({
        savedAt: new Date().toISOString(),
        name, email, phone, birthday, gender, clientAddress, region,
        provinceId, cityMunicipalityId, barangayId,
        manualProvince, manualCity, manualBarangay,
      }));
    } catch { /* storage unavailable */ }
  }, [accountType, step, clientCreated, name, email, phone, birthday, gender, clientAddress, region,
      provinceId, cityMunicipalityId, barangayId, manualProvince, manualCity, manualBarangay]);

  // --- Restoring a draft's province -> city -> barangay one level at a time ---
  useEffect(() => {
    if (!pendingGeo) return;
    if (pendingGeo.provinceId && provinceId !== pendingGeo.provinceId) {
      if (provinces.some((p) => p.id === pendingGeo.provinceId)) setProvinceId(pendingGeo.provinceId);
      return;
    }
    if (pendingGeo.cityId && cityMunicipalityId !== pendingGeo.cityId) {
      if (citiesMunicipalities.some((c) => c.id === pendingGeo.cityId)) setCityMunicipalityId(pendingGeo.cityId);
      return;
    }
    if (pendingGeo.barangayId && barangayId !== pendingGeo.barangayId) {
      if (barangays.some((b) => b.id === pendingGeo.barangayId)) setBarangayId(pendingGeo.barangayId);
      return;
    }
    setPendingGeo(null);
  }, [pendingGeo, provinces, citiesMunicipalities, barangays, provinceId, cityMunicipalityId, barangayId]);

  // --- Keep the form across a page refresh (sessionStorage: cleared when the tab closes) ---
  const [hydrated, setHydrated] = useState(false);

  // Layout effect so the saved step is applied before the first paint (no flash of step 1).
  useLayoutEffect(() => {
    const wantsResume = ["continue", "edit", "retry"].some((k) => searchParams.get(k) === "true");
    if (!wantsResume && !getAuthToken()) {
      try {
        const rawSnap = sessionStorage.getItem(REG_STATE_KEY);
        if (rawSnap) {
          const s = JSON.parse(rawSnap);
          setPhotographerSelected(!!s.photographerSelected);
          setIsFreelancer(!!s.isFreelancer);
          setIsStudioOwner(!!s.isStudioOwner);
          setAccountType(s.accountType ?? null);
          setName(s.name ?? "");
          setEmail(s.email ?? "");
          setPhone(s.phone ?? "");
          setTermsAccepted(!!s.termsAccepted);
          setBirthday(s.birthday ?? "");
          setGender(s.gender ?? "");
          setClientAddress(s.clientAddress ?? "");
          setRegion(s.region ?? "");
          setManualProvince(s.manualProvince ?? "");
          setManualCity(s.manualCity ?? "");
          setManualBarangay(s.manualBarangay ?? "");
          setBusinessName(s.businessName ?? "");
          setAddress(s.address ?? "");
          setYearsExp(s.yearsExp ?? "");
          setYearsOperating(s.yearsOperating ?? "");
          setFreelanceYears(s.freelanceYears ?? "");
          setTeamSize(s.teamSize ?? "");
          setServices(s.services ?? []);
          setOtherService(s.otherService ?? "");
          setAreaCoverage(s.areaCoverage ?? "");
          setShootingTypes(s.shootingTypes ?? []);
          setBio(s.bio ?? "");
          setPhotographyStyles(s.photographyStyles ?? []);
          setFacebook(s.facebook ?? "");
          setInstagram(s.instagram ?? "");
          setWebsite(s.website ?? "");
          // Province -> city -> barangay are restored one level at a time (same as the client draft).
          if (s.provinceId) {
            setPendingGeo({
              provinceId: s.provinceId ?? null,
              cityId: s.cityMunicipalityId ?? null,
              barangayId: s.barangayId ?? null,
            });
            setTimeout(() => setPendingGeo(null), 5000);
          }
          setStep(s.step ?? 1);
          if ((s.step ?? 1) >= 2) {
            toast("Your progress was restored. For security, your password and selected files are not saved.", { id: "reg-restored" });
          }
        }
      } catch {
        try { sessionStorage.removeItem(REG_STATE_KEY); } catch { /* ignore */ }
      }
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated || isResuming) return;
    // Finished: nothing left to restore.
    if (submitted || clientCreated) {
      try { sessionStorage.removeItem(REG_STATE_KEY); } catch { /* ignore */ }
      return;
    }
    if (!accountType) return;
    try {
      sessionStorage.setItem(REG_STATE_KEY, JSON.stringify({
        step, accountType, photographerSelected, isFreelancer, isStudioOwner,
        name, email, phone, termsAccepted, birthday, gender, clientAddress, region,
        provinceId, cityMunicipalityId, barangayId, manualProvince, manualCity, manualBarangay,
        businessName, address, yearsExp, yearsOperating, freelanceYears, teamSize,
        services, otherService, areaCoverage, shootingTypes,
        bio, photographyStyles, facebook, instagram, website,
      }));
    } catch { /* storage unavailable */ }
  }, [hydrated, isResuming, submitted, clientCreated, step, accountType, photographerSelected, isFreelancer, isStudioOwner,
      name, email, phone, termsAccepted, birthday, gender, clientAddress, region,
      provinceId, cityMunicipalityId, barangayId, manualProvince, manualCity, manualBarangay,
      businessName, address, yearsExp, yearsOperating, freelanceYears, teamSize,
      services, otherService, areaCoverage, shootingTypes,
      bio, photographyStyles, facebook, instagram, website]);

  // --- Photographers: default to Sorsogon > Bulan ---
  const isProAccount = accountType === "freelancer" || accountType === "studio";
  useEffect(() => {
    if (!isProAccount) return;
    const sorsogon = provinces.find((p) => /sorsogon/i.test(p.name));
    if (sorsogon && provinceId !== sorsogon.id) setProvinceId(sorsogon.id);
  }, [isProAccount, provinces, provinceId]);
  useEffect(() => {
    if (!isProAccount) return;
    const bulan = citiesMunicipalities.find((c) => /^bulan\b/i.test(c.name.trim()));
    if (bulan && cityMunicipalityId !== bulan.id) setCityMunicipalityId(bulan.id);
  }, [isProAccount, citiesMunicipalities, cityMunicipalityId]);

  // Re-select a saved barangay when resuming an application
  useEffect(() => {
    if (!pendingBarangayName || barangays.length === 0) return;
    const match = barangays.find((b) => b.name.trim().toLowerCase() === pendingBarangayName.toLowerCase());
    if (match) setBarangayId(match.id);
    setPendingBarangayName("");
  }, [barangays, pendingBarangayName]);

  const restoreClientDraft = () => {
    const d = draftPrompt;
    if (!d) return;
    setAccountType("client");
    setName(d.name ?? "");
    setEmail(d.email ?? "");
    setPhone(d.phone ?? "");
    setBirthday(d.birthday ?? "");
    setGender(d.gender ?? "");
    setClientAddress(d.clientAddress ?? "");
    setRegion(d.region ?? "");
    setManualProvince(d.manualProvince ?? "");
    setManualCity(d.manualCity ?? "");
    setManualBarangay(d.manualBarangay ?? "");
    if (d.region === BICOL_REGION && d.provinceId) {
      setPendingGeo({ provinceId: d.provinceId, cityId: d.cityMunicipalityId ?? null, barangayId: d.barangayId ?? null });
      setTimeout(() => setPendingGeo(null), 5000);
    }
    setDraftPrompt(null);
    handleStepChange(2);
    toast("Draft restored. Please re-enter your password to continue.");
  };

  const discardClientDraft = () => {
    try { localStorage.removeItem(CLIENT_DRAFT_KEY); } catch { /* ignore */ }
    setDraftPrompt(null);
  };

  const totalSteps = accountType ? STEP_TITLES[accountType].length : 3;

  const handleStep3Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!canProStep3) { revealErrors(); return; }
    if (isNewRegistration) { handleStepChange(4); return; }

    setIsLoading(true);
    setApiError(null);

    try {
      const payload: Record<string, unknown> = {
        business_name: businessName.trim(),
                location: [
          address.trim(),
          barangays.find((b) => b.id === barangayId)?.name,
          citiesMunicipalities.find((c) => c.id === cityMunicipalityId)?.name,
          provinces.find((p) => p.id === provinceId)?.name,
        ].filter(Boolean).join(", "),
      };
      if (accountType === "studio") {
        payload.years_active = Number(yearsOperating);
        payload.team_size = Number(teamSize);
        if (isFreelancer) payload.freelance_years_experience = Number(freelanceYears);
      } else {
        payload.years_active = Number(yearsExp);
      }

      const response = await fetch(`${API_BASE}/photographer/application`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      await parseApiResponse(response);

      setIsLoading(false);
      handleStepChange(4);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : "Unable to save. Please try again.");
      setIsLoading(false);
    }
  };

  const handleStep5Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!canStep5Verify) { revealErrors(); return; }
    if (isNewRegistration) { handleStepChange(6); return; }
    if (user?.emailVerified === false) {
      toast.error("Verify your email first. Open the link we sent you, then try again.", { id: "form-error" });
      return;
    }

    setIsLoading(true);
    setApiError(null);

    try {
      const formData = new FormData();
      formData.append("_method", "PATCH");
      if (govId) formData.append("government_id", govId);
      if (selfieId) formData.append("selfie_with_id", selfieId);
      if (accountType === "studio" && businessPermit) {
        formData.append("business_permit", businessPermit);
      }
      additionalProof.forEach((file) => {
        formData.append("additional_documents[]", file);
      });

      const response = await fetch(`${API_BASE}/photographer/application`, {
        method: "POST",
        headers: authHeaders(false),
        body: formData,
      });
      await parseApiResponse(response);

      setIsLoading(false);
      handleStepChange(6);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : "Unable to upload documents. Please try again.");
      setIsLoading(false);
    }
  };

  /* ---------- Helpers ---------- */
  const toggleServices = (v: string) =>
    setServices((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  const toggleShooting = (v: string) => {
    if (v === HYBRID) {
      if (shootingTypes.includes(HYBRID)) {
        setShootingTypes((prev) => prev.filter((x) => x !== HYBRID && x !== "Indoor" && x !== "Outdoor"));
      } else {
        setShootingTypes((prev) => Array.from(new Set([...prev, HYBRID, "Indoor", "Outdoor"])));
      }
      return;
    }
    if ((v === "Indoor" || v === "Outdoor") && shootingTypes.includes(HYBRID)) return;
    setShootingTypes((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  };

  const toggleStyle = (style: string) => {
    if (!photographyStyles.includes(style) && photographyStyles.length >= MAX_STYLES) {
      toast.error(`You can select up to ${MAX_STYLES} style tags.`);
      return;
    }
    setPhotographyStyles((prev) =>
      prev.includes(style) ? prev.filter((s) => s !== style) : [...prev, style]
    );
  };

  const handleAddCustomStyle = () => {
    const trimmed = customStyleInput.trim();
    if (!trimmed || photographyStyles.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return;
    if (photographyStyles.length >= MAX_STYLES) {
      toast.error(`You can select up to ${MAX_STYLES} style tags.`);
      return;
    }
    setPhotographyStyles((prev) => [...prev, trimmed]);
    setCustomStyleInput("");
  };

  const handleAdditionalProofChange = (allFiles: File[]) => {
    const MAX_SIZE = MAX_UPLOAD_BYTES;
    const MAX_FILES = 5;

    const allowedTypes = DOC_ACCEPT.split(",");
    const wrongType = allFiles.filter((f) => !allowedTypes.includes(f.type));
    if (wrongType.length > 0) {
      toast.error(
        wrongType.length === 1
          ? `"${wrongType[0].name}" was not added. Only ${typeListLabel(DOC_ACCEPT)} files are allowed.`
          : `${wrongType.length} files were not added. Only ${typeListLabel(DOC_ACCEPT)} files are allowed.`
      );
    }
    const files = allFiles.filter((f) => allowedTypes.includes(f.type));

    const oversized = files.filter((f) => f.size > MAX_SIZE);
    const validFiles = files.filter((f) => f.size <= MAX_SIZE);

    if (oversized.length > 0) {
      toast.error(
        oversized.length === 1
          ? `"${oversized[0].name}" was not added. File size must not exceed ${MAX_UPLOAD_LABEL}.`
          : `${oversized.length} files were not added. File size must not exceed ${MAX_UPLOAD_LABEL} per file.`
      );
    }

    const availableSlots = Math.max(0, MAX_FILES - additionalProof.length);
    const filesToAdd = validFiles.slice(0, availableSlots);
    const overflow = validFiles.length - filesToAdd.length;

    if (overflow > 0) {
      toast.error(
        overflow === 1
          ? `1 file was removed — you can only upload up to ${MAX_FILES} files.`
          : `${overflow} files were removed — you can only upload up to ${MAX_FILES} files.`
      );
    }

    setAdditionalProof((prev) => [...prev, ...filesToAdd].slice(0, MAX_FILES));
  };

  const removeAdditionalProof = (idx: number) => {
    setAdditionalProof((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePortfolioChange = (files: File[]) => {
    const tooBig = files.filter((f) => f.size > MAX_UPLOAD_BYTES);
    if (tooBig.length > 0) {
      toast.error(
        tooBig.length === 1
          ? `"${tooBig[0].name}" was not added. File size must not exceed ${MAX_UPLOAD_LABEL}.`
          : `${tooBig.length} images were not added. File size must not exceed ${MAX_UPLOAD_LABEL} per file.`
      );
    }
    const accepted = files.filter((f) => f.size <= MAX_UPLOAD_BYTES);
    // Images already on file (resumed/revision application) count toward the 12-image cap.
    const room = Math.max(0, 12 - existingPortfolioCount);
    const combined = [...portfolioFiles, ...accepted];
    if (combined.length > room) {
      toast.error(
        room === 0
          ? "You already have the maximum of 12 portfolio images. Continue without adding more."
          : `You can add only ${room} more image${room === 1 ? "" : "s"} (${existingPortfolioCount} already on file, 12 maximum).`
      );
    }
    const totalSelected = combined.slice(0, room);
    setPortfolioFiles(totalSelected);

    portfolioPreviews.forEach((url) => URL.revokeObjectURL(url));
    const newPreviews = totalSelected.map((f) => URL.createObjectURL(f));
    setPortfolioPreviews(newPreviews);
  };

  // Moves a saved image to the Archive so it stops counting toward the 12 active.
  const archiveExistingPortfolioImage = async (id: number | string) => {
    if (archivingPortfolioId !== null) return;
    setArchivingPortfolioId(id);
    try {
      const response = await fetch(`${API_BASE}/photographer/portfolio/${id}/archive`, {
        method: "POST",
        headers: authHeaders(),
      });
      await parseApiResponse(response);
      setExistingPortfolio((prev) => prev.filter((img) => img.id !== id));
      toast.success("Image removed from your active portfolio.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not remove this image.");
    } finally {
      setArchivingPortfolioId(null);
    }
  };

  const removePortfolioImage = (idx: number) => {
    const updatedFiles = portfolioFiles.filter((_, i) => i !== idx);
    setPortfolioFiles(updatedFiles);

    URL.revokeObjectURL(portfolioPreviews[idx]);
    const updatedPreviews = portfolioPreviews.filter((_, i) => i !== idx);
    setPortfolioPreviews(updatedPreviews);
  };

  const handleCoverPhotoChange = async (file: File | null) => {
    if (!file) return;
    try {
      // Any size/shape is accepted. Only shrink if over 2 MB; the server crops it to the banner.
      const { file: prepared } = await prepareImageForUpload(file, { maxBytes: MAX_UPLOAD_BYTES });
      setCoverPhoto(prepared);
      if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
      setCoverPreview(URL.createObjectURL(prepared));
    } catch {
      toast.error("Couldn't process that image. Please try a different JPG, PNG or WebP.");
    }
  };

  /* ---------- Gating ---------- */
  const canStep1 = accountType !== null;
  const canStep2 =
    !!name.trim() &&
    isValidEmail(email) &&
    isValidPhilippinePhone(normalizePhilippinePhone(phone)) &&
    (isResumingApplication || (passwordMeetsRules(password) && password === confirmPassword)) &&
    (isResumingApplication || termsAccepted);

  const canClientStep3 =
    !!region &&
    (isBicol
      ? !!provinceId && !!cityMunicipalityId && !!barangayId
      : !!manualProvince.trim() && !!manualCity.trim() && !!manualBarangay.trim());

  const canProStep3 =
    accountType === "studio"
            ? !!(businessName.trim() && provinceId && cityMunicipalityId && barangayId && isIntInRange(yearsOperating, 0, 80) && isIntInRange(teamSize, 1, 500) && (!isFreelancer || isIntInRange(freelanceYears, 0, 80)))
            : !!(businessName.trim() && provinceId && cityMunicipalityId && barangayId && isIntInRange(yearsExp, 0, 80));

  const canStep4 =
    services.length > 0 &&
    !!areaCoverage &&
    shootingTypes.length > 0;

  const additionalProofValid = additionalProof.length >= 2 && additionalProof.length <= 5;
  // New files REPLACE the ones already on file, so once any are selected they must be 2 to 5 by themselves.
  const hasAdequateAdditionalProof =
    additionalProof.length > 0 ? additionalProofValid : existingDocs.additionalDocuments >= 2;
  const canStep5Verify =
    accountType === "studio"
      ? !!((govId || existingDocs.governmentId) && (selfieId || existingDocs.selfieWithId) && hasAdequateAdditionalProof) // business permit / DTI is optional
      : !!((govId || existingDocs.governmentId) && (selfieId || existingDocs.selfieWithId) && hasAdequateAdditionalProof);

  const portfolioTotalCount = existingPortfolioCount + portfolioFiles.length;
  const portfolioFilesWithinLimits = portfolioTotalCount >= 6 && portfolioTotalCount <= 12;
  const portfolioFilesValidSizes = portfolioFiles.every((f) => f.size <= MAX_UPLOAD_BYTES);
  const canStep6Portfolio = portfolioFilesWithinLimits && portfolioFilesValidSizes;

  const canStep7Profile = bio.trim().length >= 20 && photographyStyles.length > 0 && photographyStyles.length <= MAX_STYLES && !!(facebook.trim() || instagram.trim() || website.trim());

  // After a refresh the password and chosen files are gone (never saved). Send the user back to the step that needs them.
  const redirectIfEarlierStepIncomplete = (): boolean => {
    if (!isNewRegistration) return false;
    let target = 0;
    if (!password || password !== confirmPassword) target = 2;
    else if (!govId || !selfieId || !additionalProofValid) target = 5;
    else if (!portfolioFilesWithinLimits) target = 6;
    if (!target) return false;
    toast.error(
      target === 2 ? "Please re-enter your password to continue."
        : target === 5 ? "Please re-select your verification documents."
        : "Please re-add your portfolio images.",
      { id: "form-error" }
    );
    handleStepChange(target);
    return true;
  };

  /* ---------- Field errors (red message + red border, same rules as the gates above) ---------- */
  type FieldErr = { msg: React.ReactNode; gated?: boolean };
  const raw: Record<string, FieldErr> = {};
  // req: a missing value. Only shown after the field was left or Continue was pressed.
  const req = (key: string, msg: string) => { raw[key] = { msg, gated: true }; };
  // bad: a value that is present but wrong. Shown immediately.
  const bad = (key: string, msg: React.ReactNode) => { raw[key] = { msg }; };

  if (step === 2) {
    if (!name.trim()) req("name", "Full name is required.");

    if (!email.trim()) req("email", "Email address is required.");
    else if (!isValidEmail(email)) bad("email", "Enter a valid email address.");
    if (!phone.trim()) req("phone", "Phone number is required.");
    else if (!isValidPhilippinePhone(normalizePhilippinePhone(phone))) bad("phone", "Enter a valid Philippine mobile number (e.g. 0917 123 4567).");


    if (!isResumingApplication) {
      if (!password) req("password", "Password is required.");
      else if (!passwordMeetsRules(password)) {
        const missing = PASSWORD_RULES.filter((r) => !r.test(password)).map((r) => r.label.toLowerCase());
        const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}` : missing[0];
        bad("password", `Password must have ${list}.`);
      }

      if (!confirmPassword) req("confirmPassword", "Please confirm your password.");
      else if (password !== confirmPassword) bad("confirmPassword", "Passwords do not match.");

      if (!termsAccepted) req("terms", "You must accept the Terms & Conditions to continue.");
    }
  } else if (step === 3 && accountType === "client") {
    if (!region) req("region", "Please select your region from the list.");
    if (isBicol) {
      if (!provinceId) req("province", "Please select your province from the list.");
      if (!cityMunicipalityId) req("city", "Please select your city / municipality from the list.");
      if (!barangayId) req("barangay", "Please select your barangay from the list.");
    } else if (region) {
      if (!manualProvince.trim()) req("manualProvince", "Province is required.");
      if (!manualCity.trim()) req("manualCity", "City / municipality is required.");
      if (!manualBarangay.trim()) req("manualBarangay", "Barangay is required.");
    }
  } else if (step === 3 && accountType !== "client") {
    if (!businessName.trim()) req("businessName", accountType === "studio" ? "Studio / business name is required." : "Photography brand name is required.");
    if (!provinceId) req("province", "Province could not be loaded. Please refresh the page.");
    if (!cityMunicipalityId) req("city", "City / municipality could not be loaded. Please refresh the page.");
    if (!barangayId) req("barangay", "Please select your barangay from the list.");
    if (accountType === "studio") {
      if (yearsOperating.trim() === "") req("years", "Years operating is required.");
      else if (!isIntInRange(yearsOperating, 0, 80)) bad("years", "Enter a whole number between 0 and 80.");
      if (accountType === "studio" && teamSize.trim() === "") req("team", "Number of team members is required.");
      else if (accountType === "studio" && !isIntInRange(teamSize, 1, 500)) bad("team", "Enter a whole number between 1 and 500.");
      if (isFreelancer) {
        if (freelanceYears.trim() === "") req("freelanceYears", "Years of freelance experience is required.");
        else if (!isIntInRange(freelanceYears, 0, 80)) bad("freelanceYears", "Enter a whole number between 0 and 80.");
      }
    } else {
      if (yearsExp.trim() === "") req("years", "Years of experience is required.");
      else if (!isIntInRange(yearsExp, 0, 80)) bad("years", "Enter a whole number between 0 and 80.");
    }
  } else if (step === 4 && accountType !== "client") {
    if (services.length === 0) req("services", "Select at least one service.");
    if (!areaCoverage) req("area", "Select the area you cover.");
    if (shootingTypes.length === 0) req("shooting", "Select at least one shooting type.");

  } else if (step === 5 && accountType !== "client") {
    if (!(govId || existingDocs.governmentId)) req("govId", "Upload your government ID (front).");
    if (!(selfieId || existingDocs.selfieWithId)) req("selfie", "Upload a selfie of you holding your ID.");
    if (!hasAdequateAdditionalProof) req("additional", `Upload at least 2 additional proof files (${additionalProof.length} selected).`);
  } else if (step === 6 && accountType !== "client") {
    if (!portfolioFilesValidSizes) bad("portfolio", "One or more images exceed 2 MB. Remove them to continue.");
    else if (!portfolioFilesWithinLimits) req("portfolio", existingPortfolioCount > 0
      ? `You need 6 to 12 portfolio images in total (${existingPortfolioCount} already on file, ${portfolioFiles.length} selected).`
      : `Upload at least 6 portfolio images (${portfolioFiles.length} selected).`);
  } else if (step === 7 && accountType !== "client") {
    if (!bio.trim()) req("bio", "Brand bio is required.");
    else if (bio.trim().length < 20) req("bio", `Bio must be at least 20 characters (${bio.trim().length}/20).`);
    if (photographyStyles.length === 0) req("styles", "Select at least one photography style.");
    else if (photographyStyles.length > MAX_STYLES) bad("styles", `You can select up to ${MAX_STYLES} style tags.`);
    if (!(facebook.trim() || instagram.trim() || website.trim())) req("social", "Add at least one social profile or website link.");
  }

  const errs: Record<string, React.ReactNode> = {};
  Object.entries(raw).forEach(([key, e]) => {
    if (!e.gated || showErrors || touched[key]) errs[key] = e.msg;
  });


  /* ---------- Submit Handlers ---------- */
  const handleFinalSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setShowSubmitConfirm(false);
    if (!canStep7Profile || isLoading) return;

    // New photographers have no account yet. Send everything in ONE request, with the proof
    // that the email was verified. The server creates the account, application, profile and
    // portfolio, then submits it for admin review.
    if (isNewRegistration) {
      if (!emailProof) {
        setVerifyNeededMsg(true);
        toast.error("Verify your email first. Send the code, then enter it below.", { id: "form-error" });
        return;
      }

      setIsLoading(true);
      setApiError(null);

      try {
        const fd = new FormData();
        const flag = (v: boolean) => (v ? "1" : "0");
        fd.append("name", name.trim());
        fd.append("email", email.trim());
        fd.append("phone_number", normalizePhilippinePhone(phone));
        fd.append("password", password);
        fd.append("password_confirmation", confirmPassword);
        fd.append("terms_accepted", "1");
        fd.append("email_proof", emailProof);
        fd.append("is_freelancer", flag(isFreelancer));
        fd.append("is_studio_owner", flag(isStudioOwner));

        fd.append("business_name", businessName.trim());
        fd.append("location", [
          address.trim(),
          barangays.find((b) => b.id === barangayId)?.name,
          citiesMunicipalities.find((c) => c.id === cityMunicipalityId)?.name,
          provinces.find((p) => p.id === provinceId)?.name,
        ].filter(Boolean).join(", "));
        if (accountType === "studio") {
          fd.append("years_active", String(Number(yearsOperating)));
          fd.append("team_size", String(Number(teamSize)));
          if (isFreelancer) fd.append("freelance_years_experience", String(Number(freelanceYears)));
        } else {
          fd.append("years_active", String(Number(yearsExp)));
        }
        services.forEach((s) => fd.append("services[]", s));
        if (otherService.trim()) fd.append("other_services", otherService.trim());
        fd.append("coverage_area", AREA_COVERAGE_MAP[areaCoverage] ?? "");
        shootingTypes
          .map((s) => SHOOTING_TYPE_MAP[s])
          .filter(Boolean)
          .forEach((s) => fd.append("shooting_types[]", s as string));

        if (govId) fd.append("government_id", govId);
        if (selfieId) fd.append("selfie_with_id", selfieId);
        if (accountType === "studio" && businessPermit) fd.append("business_permit", businessPermit);
        additionalProof.forEach((f) => fd.append("additional_documents[]", f));
        portfolioFiles.forEach((f) => fd.append("portfolio_images[]", f));

        fd.append("bio", bio.trim());
        photographyStyles.forEach((s) => fd.append("style[]", s));
        if (facebook.trim()) fd.append("facebook", facebook.trim());
        if (instagram.trim()) fd.append("instagram", instagram.trim());
        if (website.trim()) fd.append("website", website.trim());
        if (profilePicture) fd.append("profile_photo", profilePicture);
        if (coverPhoto) fd.append("cover_photo", coverPhoto);

        const response = await fetch(`${API_BASE}/auth/register-photographer`, {
          method: "POST",
          headers: authHeaders(false),
          body: fd,
        });
        await parseApiResponse(response);

        setIsLoading(false);
        setSubmitted(true);
        window.scrollTo({ top: 0 });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unable to submit your application. Please try again.";
        if (/verification has expired/i.test(message)) {
          setEmailProof(null);
          setCodeSent(false);
          setEmailCode("");
        }
        setApiError(message);
        setIsLoading(false);
      }
      return;
    }

    setIsLoading(true);
    setApiError(null);

    try {
      const profileFormData = new FormData();
      profileFormData.append("bio", bio.trim());
      photographyStyles.forEach((style) => profileFormData.append("style[]", style));
      if (facebook.trim()) profileFormData.append("facebook", facebook.trim());
      if (instagram.trim()) profileFormData.append("instagram", instagram.trim());
      if (website.trim()) profileFormData.append("website", website.trim());
      if (profilePicture) profileFormData.append("profile_photo", profilePicture);
      if (coverPhoto) profileFormData.append("cover_photo", coverPhoto);

      if (hasExistingProfile) {
        profileFormData.append("_method", "PATCH");
      }
      const profileResponse = await fetch(`${API_BASE}/photographer/profile`, {
        method: "POST", // same _method-spoofing pattern already used in handleStep5Submit for file uploads
        headers: authHeaders(false),
        body: profileFormData,
      });
      await parseApiResponse(profileResponse);

      const submitResponse = await fetch(`${API_BASE}/photographer/application/submit`, {
        method: "POST",
        headers: authHeaders(),
      });
      await parseApiResponse(submitResponse);

      await refreshApplication();
      setIsLoading(false);
      navigate("/photographer/status");
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : "Unable to submit your application. Please try again.");
      setIsLoading(false);
    }
  };

  const handleProfilePictureChange = (file: File | null) => {
    if (file && file.size > MAX_UPLOAD_BYTES) {
      toast.error(`"${file.name}" was not added. File size must not exceed ${MAX_UPLOAD_LABEL}.`);
      return;
    }
    setProfilePicture(file);
    if (profilePreview) URL.revokeObjectURL(profilePreview);
    setProfilePreview(file ? URL.createObjectURL(file) : null);
  };

  const handleClientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!canClientStep3) { revealErrors(); return; }
    if (!password || password !== confirmPassword) {
      toast.error("Please re-enter your password to continue.", { id: "form-error" });
      handleStepChange(2);
      return;
    }

    setIsLoading(true);
    setApiError(null);

    let response: Response;
    let data: any;

    try {
      response = await fetch(`${API_BASE}/auth/register-client`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone_number: normalizePhilippinePhone(phone),
          password: password,
          password_confirmation: confirmPassword,
          address: [clientAddress.trim(), barangayName].filter(Boolean).join(", "),
          city,
          province,
          terms_accepted: termsAccepted,
        }),
      });
      data = await response.json().catch(() => ({}));
    } catch (err: unknown) {
      // Only genuine network-level failures land here now
      setApiError("Unable to connect to the server. Please check your connection and try again.");
      setIsLoading(false);
      return;
    }

    if (!response.ok) {
      if (response.status === 422 && data.errors) {

        const messages = Object.values(data.errors as Record<string, string[]>).flat().join(" ");
        setApiError(messages || data.message || "Validation failed. Please check your inputs.");
      } else {
        setApiError(data.message || `Registration failed (${response.status}). Please try again.`);
      }
      setIsLoading(false);
      return;
    }

    // Registration succeeded — this is now OUTSIDE the fetch try/catch,
    // so a bug here won't be mislabeled as a connection error
    try { localStorage.removeItem(CLIENT_DRAFT_KEY); } catch { /* ignore */ }
    // Same neutral result whether or not the account was created. No auto-login.
    setIsLoading(false);
    setClientCreated(true);
  };

    const handlePhotographerAccountSubmit = async () => {
    if (isLoading || !accountType || accountType === "client") return;

    // Account already created (they pressed Back from step 3): don't register twice
    if (getAuthToken()) { handleStepChange(3); return; }

    if (!canStep2) { revealErrors(); return; }

    setIsLoading(true);
    setApiError(null);

    try {
      const response = await fetch(`${API_BASE}/auth/register-photographer`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone_number: normalizePhilippinePhone(phone),
          password: password,
          password_confirmation: confirmPassword,
          is_freelancer: isFreelancer,
          is_studio_owner: isStudioOwner,
          terms_accepted: termsAccepted,
        }),
      });
      await parseApiResponse(response);
      // Same neutral result whether or not the account was created. No auto-login.
      setIsLoading(false);
      setClientCreated(true);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to connect to the server. Please check your connection and try again.";
      setApiError(message);
      setIsLoading(false);
    }
  };

  if (isResuming) {
    return <div className="flex h-screen items-center justify-center">Loading your application…</div>;
  }

  if (resumeError) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-destructive max-w-sm">{resumeError}</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

  if (clientCreated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-6 relative">
        <BackLink />
        <div className="max-w-md w-full text-center bg-card border border-border rounded-2xl p-8 card-shadow animate-fade-up">
          <div className="w-16 h-16 mx-auto rounded-full bg-primary/10 flex items-center justify-center mb-5">
            <CheckCircle2 className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-2xl font-heading font-bold mb-2">Check your email</h1>
          <p className="text-muted-foreground text-sm leading-relaxed mb-3">
            {accountType && accountType !== "client"
              ? "Thank you for registering! Check your email for a link to verify your account. Your application is not submitted yet. After verifying, sign in to finish and submit it."
              : "Thank you for registering! Check your email for a link to verify your account. You can sign in anytime, but you need to verify your email before you can book."}
          </p>
          <p className="text-muted-foreground/80 text-xs leading-relaxed mb-8">
            Didn't get it? Check your spam folder, or try signing in if you already have an account.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button asChild variant="outline" className="flex-1"><Link to="/">Back to home</Link></Button>
            <Button asChild className="flex-1"><Link to="/login">Go to sign in</Link></Button>
          </div>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-6 relative">
        <BackLink />
        <div className="max-w-md w-full text-center bg-card border border-border rounded-2xl p-8 card-shadow animate-fade-up">
          <div className="w-16 h-16 mx-auto rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center mb-5">
            <Clock className="w-8 h-8 text-amber-600 dark:text-amber-400" />
          </div>
          <h1 className="text-2xl font-heading font-bold mb-2">Application received</h1>
          <p className="text-muted-foreground text-sm leading-relaxed mb-6">
            Thanks for applying, <span className="font-medium text-foreground">{name}</span>!
            If your application can proceed, it is now under review. Sign in with{" "}
            <span className="font-medium text-foreground">{email}</span> to track its status.
          </p>
          <div className="grid gap-3 mb-6 text-left">
            {[
              "Admin reviews your uploaded ID & documents",
              "Portfolio and social links are verified",
              "You'll get full dashboard access once approved",
            ].map((t) => (
              <div key={t} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <span className="text-muted-foreground">{t}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button asChild variant="outline" className="flex-1"><Link to="/">Back to home</Link></Button>
            <Button asChild className="flex-1"><Link to="/login">Go to sign in</Link></Button>
          </div>
        </div>
      </div>
    );
  }

  const stepLabel = step > 1 && accountType ? STEP_TITLES[accountType][step - 2] : "Connect with photography talent in Bulan";
  const isProfileBuilderStep = step === 7 && accountType !== "client";

  return (
    <div className="min-h-screen flex bg-white relative text-foreground">
      <BackLink
        onDark
        onClick={(e) => {
          if ((accountType === "client" || (accountType && isNewRegistration)) && step > 1 && !submitted) {
            e.preventDefault();
            setShowExitConfirm(true);
          }
        }}
      />

      {showExitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-base text-foreground">Leave registration?</h3>
              <p className="text-xs text-muted-foreground mt-1">
                {accountType === "client"
                  ? "Your progress is saved as a draft (your password is not saved). You can continue it next time."
                  : "Your application is not saved until you submit it. If you leave now, you'll need to start again."}
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setShowExitConfirm(false)}>Stay</Button>
              <Button className="flex-1" onClick={() => { try { sessionStorage.removeItem(REG_STATE_KEY); } catch { /* ignore */ } navigate("/"); }}>Leave</Button>
            </div>
          </div>
        </div>
      )}

      {draftPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-base text-foreground">Continue your earlier registration?</h3>
              <p className="text-xs text-muted-foreground mt-1">
                We found a saved draft{draftPrompt.name ? ` for ${draftPrompt.name}` : ""}
                {draftPrompt.savedAt ? `, last saved ${new Date(draftPrompt.savedAt).toLocaleString()}` : ""}.
                Continue it, or start a new one?
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={discardClientDraft}>Start new</Button>
              <Button className="flex-1" onClick={restoreClientDraft}>Continue draft</Button>
            </div>
          </div>
        </div>
      )}

      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-base text-foreground">Submit your application?</h3>
              <p className="text-xs text-muted-foreground mt-1">
                It will be sent for admin review. Please make sure your details, documents and portfolio are correct.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setShowSubmitConfirm(false)} disabled={isLoading}>
                Review again
              </Button>
              <Button className="flex-1" onClick={() => handleFinalSubmit()} disabled={isLoading}>
                {isLoading ? "Submitting…" : "Yes, submit"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {!isProfileBuilderStep && (
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden items-center justify-center bg-gradient-to-br from-[#1a1006] via-[#2a1810] to-[#4a2c1e] text-white">
        <div className="relative z-10 px-16 max-w-lg animate-fade-up">
          <Logo onDark className="mb-8" />
          <h1 className="text-4xl font-heading font-bold leading-tight mb-4">{stepLabel}</h1>
          <p className="text-white/60 text-lg leading-relaxed">
            {step === 1 && "Discover photographers, manage bookings, and grow your photography business — all in one place."}
            {step === 2 && "We'll use these details to secure your Bulan account."}
            {step === 3 && (accountType === "client" ? "Tell us a bit about yourself." : accountType === "studio" ? "Tell us about your studio." : "Tell us about your photography practice.")}
            {step === 4 && "Define what services you offer and the areas you cover."}
            {step === 5 && "Upload documents so we can verify you're a real professional."}
            {step === 6 && "Upload 6 to 12 showcase items from your stunning portfolio."}
            {step === 7 && "Review and build your public profile live before submission."}
          </p>
        </div>
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-white/5" />
        <div className="absolute -top-16 -left-16 w-64 h-64 rounded-full bg-white/5" />
      </div>
      )}

      <div className={cn("flex-1 flex items-start justify-center px-6 py-12 bg-white text-foreground overflow-y-auto overflow-x-visible", !isProfileBuilderStep && "items-center")}>
        <div className={cn("w-full max-h-full overflow-y-visible animate-fade-up", isProfileBuilderStep ? "max-w-5xl" : "max-w-md")}>
          <div className="lg:hidden mb-8">
            <Logo />
          </div>

          <div className={cn("min-h-[76px] mb-8", step === 1 ? "invisible" : "visible")}>
            <StepIndicator step={step - 1} total={totalSteps} labels={accountType ? STEP_TITLES[accountType] : undefined} />
          </div>

          {/* ===== Step 1 ===== */}
          {step === 1 && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1">Create your account</h2>
              <p className="text-muted-foreground mb-6">Choose how you'll use Bulan</p>

                            <div className="space-y-3 mb-8">
                <button
                  type="button"
                  onClick={() => { setPhotographerSelected(false); setAccountType("client"); }}
                  className={cn(
                    "w-full flex items-center gap-4 p-4 rounded-xl border-2 transition-all duration-200 text-left",
                    accountType === "client" ? "border-primary bg-primary/5" : "border-border hover:border-primary/30",
                  )}
                >
                  <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center shrink-0",
                    accountType === "client" ? "bg-primary/10" : "bg-muted")}>
                    <User className={cn("w-6 h-6", accountType === "client" ? "text-primary" : "text-muted-foreground")} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-sm block">Client</span>
                    <span className="text-xs text-muted-foreground">Find &amp; book photographers for your events</span>
                  </div>
                  {accountType === "client" && <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />}
                </button>

                <div className={cn(
                  "rounded-xl border-2 transition-all duration-200",
                  photographerSelected ? "border-primary bg-primary/5" : "border-border hover:border-primary/30",
                )}>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotographerSelected(true);
                      setAccountType(isStudioOwner ? "studio" : isFreelancer ? "freelancer" : null);
                    }}
                    className="w-full flex items-center gap-4 p-4 text-left"
                  >
                    <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center shrink-0",
                      photographerSelected ? "bg-primary/10" : "bg-muted")}>
                      <Camera className={cn("w-6 h-6", photographerSelected ? "text-primary" : "text-muted-foreground")} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="font-semibold text-sm block">Photographer</span>
                      <span className="text-xs text-muted-foreground">Offer your photography services and manage your bookings</span>
                    </div>
                    {photographerSelected && <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />}
                  </button>

                  {photographerSelected && (
                    <div className="px-4 pb-4 space-y-2">
                      <p className="text-xs font-medium text-foreground/80">
                        What best describes your photography business? Select all that apply.
                      </p>
                      <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-card cursor-pointer hover:bg-muted/50">
                        <Checkbox
                          className="mt-0.5"
                          checked={isFreelancer}
                          onCheckedChange={(v) => applyClassification(v === true, isStudioOwner)}
                        />
                        <span>
                          <span className="font-semibold text-sm block">Freelance Photographer</span>
                          <span className="text-xs text-muted-foreground">I independently offer photography services.</span>
                        </span>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-card cursor-pointer hover:bg-muted/50">
                        <Checkbox
                          className="mt-0.5"
                          checked={isStudioOwner}
                          onCheckedChange={(v) => applyClassification(isFreelancer, v === true)}
                        />
                        <span>
                          <span className="font-semibold text-sm block">Studio Owner</span>
                          <span className="text-xs text-muted-foreground">I own or manage a photography studio.</span>
                        </span>
                      </label>
                      {!isFreelancer && !isStudioOwner && (
                        <p className="text-xs text-destructive">Select at least one to continue.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <Button className="w-full" size="lg" disabled={!canStep1} onClick={() => handleStepChange(2)}>
                Continue <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          )}

          {/* ===== Step 2 ===== */}
          {step === 2 && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1">Account basics</h2>
              <p className="text-foreground/80 font-medium mb-1">Create your login details.</p>
              <p className="text-muted-foreground mb-6">We'll use these details to secure your Bulan account.</p>

              <form className="space-y-4" onSubmit={(e) => {
                e.preventDefault();
                if (isLoading) return;
                if (!canStep2) { revealErrors(); return; }
                // Photographers: nothing is sent yet. The account is created at the last step, after the email is verified.
                handleStepChange(3);
              }}>
                <Field label={accountType === "studio" ? "Full name (owner)" : "Full name"} required error={errs.name}>
                  <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => touch("name")} placeholder="Your name" maxLength={100} />
                </Field>
                <Field label="Email address" required error={errs.email}>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => { setEmailTouched(true); touch("email"); }}
                    placeholder="you@example.com"
                    maxLength={254}
                  />
                  {email.trim() && !errs.email && <ValidationHint text="Valid email format" valid />}
                </Field>
                <Field label="Phone number" required error={errs.phone}>
                  <Input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onBlur={() => { setPhoneTouched(true); touch("phone"); }}
                    placeholder="0917 123 4567"
                    maxLength={20}
                  />
                  {phone.trim() && !errs.phone && <ValidationHint text="Valid phone number format" valid />}
                </Field>

                <Field label="Password" required error={errs.password}>
                  <PasswordInput value={password} onChange={setPassword} onBlur={() => touch("password")} show={showPassword} setShow={setShowPassword} placeholder="Min. 8 characters" />
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {PASSWORD_RULES.map((r) => (
                      <ValidationHint
                        key={r.key}
                        text={r.label}
                        valid={r.test(password)}
                        invalid={!r.test(password) && (password.length > 0 || !!errs.password)}
                      />
                    ))}
                  </div>
                </Field>
                <Field label="Confirm password" required error={errs.confirmPassword}>
                  <PasswordInput value={confirmPassword} onChange={setConfirmPassword} onBlur={() => touch("confirmPassword")} show={showConfirm} setShow={setShowConfirm} placeholder="Re-enter password" />
                  {confirmPassword && !errs.confirmPassword && <ValidationHint text="Passwords match" valid />}
                </Field>

                {!isResumingApplication && (
                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                      <Checkbox
                        checked={termsAccepted}
                        onCheckedChange={(v) => { setTermsAccepted(v === true); touch("terms"); }}
                        className={cn("mt-0.5", errs.terms && "border-red-500")}
                      />
                      <span className="text-muted-foreground leading-relaxed">
                        I agree to Bulan's{" "}
                        <Link to="/terms" target="_blank" className="text-primary font-medium hover:underline">
                          Terms &amp; Conditions
                        </Link>
                        . <span className="text-red-600" aria-hidden="true">*</span>
                      </span>
                    </label>
                    {errs.terms && (
                      <p role="alert" data-field-error="true" className="text-xs font-medium text-red-600">{errs.terms}</p>
                    )}
                  </div>
                )}

                {apiError && accountType !== "client" && (
                  <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Registration Failed</p>
                      <p className="text-xs leading-relaxed">{apiError}</p>
                    </div>
                  </div>
                )}

                <StepNav onBack={() => handleStepChange(1)} nextLabel="Continue" disabled={isLoading} isLoading={isLoading} />
              </form>
            </div>
          )}

          {/* ===== Step 3: Client — About you ===== */}
          {step === 3 && accountType === "client" && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1">About you</h2>
              <p className="text-muted-foreground mb-6">Help photographers know who they're working with.</p>

              <form className="space-y-4" onSubmit={handleClientSubmit}>
                <Field label="Profile picture" hint="Optional — add a photo so photographers can recognize you">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-full bg-muted border border-border overflow-hidden flex items-center justify-center shrink-0">
                      {profilePreview ? (
                        <img src={profilePreview} alt="Profile preview" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-7 h-7 text-muted-foreground/50" />
                      )}
                    </div>
                    <label className="cursor-pointer">
                      <span className="text-sm text-primary font-medium hover:underline">Upload photo</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handleProfilePictureChange(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {profilePicture && (
                      <button type="button" onClick={() => handleProfilePictureChange(null)} className="text-xs text-muted-foreground hover:text-foreground">
                        Remove
                      </button>
                    )}
                  </div>
                </Field>

                <Field label="Birthday" hint="Optional">
                  <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} max={new Date().toISOString().split("T")[0]} />
                </Field>

                <Field label="Gender" hint="Optional">
                  <Select value={gender} onValueChange={setGender}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      {GENDER_OPTIONS.map((g) => (
                        <SelectItem key={g} value={g}>{g}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field label="Region" required error={errs.region}>
                  <SearchCombobox
                    options={REGIONS.map((r) => ({ id: r, name: r }))}
                    value={region || null}
                    onBlur={() => touch("region")}
                    placeholder="Type to search region…"
                    onChange={(id) => {
                      setRegion(id ?? "");
                      // Switching regions clears the other region's answers.
                      setProvinceId(null);
                      setManualProvince(""); setManualCity(""); setManualBarangay("");
                    }}
                  />
                  {region && !isBicol && (
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Dropdown options are only available for Region V (Bicol). Please type your address below.
                    </p>
                  )}
                </Field>

                {isBicol ? (
                  <>
                    <Field label="Province" required error={errs.province}>
                      <SearchCombobox
                        options={provinces}
                        value={provinceId}
                        onChange={(id) => setProvinceId(id)}
                        onBlur={() => touch("province")}
                        disabled={provinces.length === 0}
                        placeholder={provinces.length === 0 ? "Loading provinces…" : "Type to search province…"}
                      />
                    </Field>

                    <div className="grid grid-cols-2 gap-3">
                      <Field label="City / Municipality" required error={errs.city}>
                        <SearchCombobox
                          options={citiesMunicipalities}
                          value={cityMunicipalityId}
                          onChange={(id) => setCityMunicipalityId(id)}
                          onBlur={() => touch("city")}
                          disabled={!provinceId || citiesMunicipalities.length === 0}
                          placeholder={!provinceId ? "Select province first" : citiesMunicipalities.length === 0 ? "Loading cities…" : "Type to search city…"}
                        />
                      </Field>
                      <Field label="Barangay" required error={errs.barangay}>
                        <SearchCombobox
                          options={barangays}
                          value={barangayId}
                          onChange={(id) => setBarangayId(id)}
                          onBlur={() => touch("barangay")}
                          disabled={!cityMunicipalityId || barangays.length === 0}
                          placeholder={!cityMunicipalityId ? "Select city first" : barangays.length === 0 ? "Loading barangays…" : "Type to search barangay…"}
                        />
                      </Field>
                    </div>
                  </>
                ) : region ? (
                  <>
                    <Field label="Province" required error={errs.manualProvince}>
                      <Input value={manualProvince} onChange={(e) => setManualProvince(e.target.value)} onBlur={() => touch("manualProvince")} placeholder="e.g. Cebu" maxLength={100} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="City / Municipality" required error={errs.manualCity}>
                        <Input value={manualCity} onChange={(e) => setManualCity(e.target.value)} onBlur={() => touch("manualCity")} placeholder="e.g. Cebu City" maxLength={100} />
                      </Field>
                      <Field label="Barangay" required error={errs.manualBarangay}>
                        <Input value={manualBarangay} onChange={(e) => setManualBarangay(e.target.value)} onBlur={() => touch("manualBarangay")} placeholder="e.g. Lahug" maxLength={100} />
                      </Field>
                    </div>
                  </>
                ) : null}

                <Field label="Street / House No. (optional)">
                  <Input value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} placeholder="e.g. Purok 3, 123 Rizal St." maxLength={150} />
                </Field>

                {apiError && (
                  <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Registration Failed</p>
                      <p className="text-xs leading-relaxed">{apiError}</p>
                    </div>
                  </div>
                )}

                <StepNav
                  onBack={() => handleStepChange(2)}
                  nextLabel="Create account"
                  disabled={isLoading}
                  isLoading={isLoading}
                />
              </form>
            </div>
          )}

          {/* ===== Step 3: Pro — Studio / Photographer info ===== */}
          {step === 3 && accountType !== "client" && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1">
                {isStudioOwner && isFreelancer ? "Freelancer & studio information" : accountType === "studio" ? "Studio information" : "Photographer information"}
              </h2>
              <p className="text-muted-foreground mb-6">
                {isStudioOwner && isFreelancer ? "Details about your photography practice and your studio." : accountType === "studio" ? "Details about your studio business." : "Details about your photography practice."}
              </p>

              <form className="space-y-4" onSubmit={handleStep3Submit}>
                <Field label={accountType === "studio" ? "Studio / Business name" : "Photography brand name"} required error={errs.businessName}>
                  <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} onBlur={() => touch("businessName")}
                    placeholder={accountType === "studio" ? "e.g. Rivera Studio" : "e.g. Juan dela Cruz Photography"} maxLength={120} />
                </Field>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Province" required error={errs.province}>
                    <Input value={provinces.find((p) => p.id === provinceId)?.name ?? "Sorsogon"} readOnly disabled />
                  </Field>
                  <Field label="City / Municipality" required error={errs.city}>
                    <Input value={citiesMunicipalities.find((c) => c.id === cityMunicipalityId)?.name ?? "Bulan"} readOnly disabled />
                  </Field>
                </div>

                <p className="text-xs text-muted-foreground -mt-2">
                  Default: Bulan, Sorsogon — this is for Bulan photographers only.
                </p>

                <Field label="Barangay" required error={errs.barangay} hint="Type to search, then pick your barangay from the list.">
                  <SearchCombobox
                    options={barangays}
                    value={barangayId}
                    onChange={(id) => setBarangayId(id)}
                    onBlur={() => touch("barangay")}
                    disabled={!cityMunicipalityId || barangays.length === 0}
                    placeholder={barangays.length === 0 ? "Loading barangays…" : "Type to search barangay…"}
                  />
                </Field>

                <Field label={accountType === "studio" ? "Street / building (optional)" : "Street / purok (optional)"}>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. Purok 3, Rizal St." className="pl-9" maxLength={150} />
                  </div>
                </Field>

                {accountType === "studio" ? (
                  <>
                    <Field label="Years operating" required error={errs.years}>
                      <Input type="number" min={0} max={80} value={yearsOperating} onChange={(e) => setYearsOperating(e.target.value)} onBlur={() => touch("years")} placeholder="e.g. 4" />
                    </Field>
                    <Field label="Number of team members" required error={errs.team}>
                      <Input type="number" min={1} max={500} value={teamSize} onChange={(e) => setTeamSize(e.target.value)} onBlur={() => touch("team")} placeholder="e.g. 5" />
                    </Field>
                    {isFreelancer && (
                      <Field label="Years of freelance experience" required error={errs.freelanceYears}>
                        <Input type="number" min={0} max={80} value={freelanceYears} onChange={(e) => setFreelanceYears(e.target.value)} onBlur={() => touch("freelanceYears")} placeholder="e.g. 3" />
                      </Field>
                    )}
                  </>
                ) : (
                  <>
                    <Field label="Years of experience" required error={errs.years}>
                      <Input type="number" min={0} max={80} value={yearsExp} onChange={(e) => setYearsExp(e.target.value)} onBlur={() => touch("years")} placeholder="e.g. 3" />
                    </Field>
                  </>
                )}

                {apiError && (
                  <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Couldn't save</p>
                      <p className="text-xs leading-relaxed">{apiError}</p>
                    </div>
                  </div>
                )}

                <StepNav onBack={() => handleStepChange(2)} nextLabel="Continue" disabled={isLoading} isLoading={isLoading} />
              </form>
            </div>
          )}

          {/* ===== Step 4: Pro — Services ===== */}
          {step === 4 && accountType !== "client" && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1">About your service</h2>
              <p className="text-muted-foreground mb-6">What you offer, where you cover, and pricing options.</p>

              <form className="space-y-5" onSubmit={handleStep4Submit}>
                <Field label="Services you offer" required error={errs.services}>
                  <div className={cn("grid grid-cols-2 gap-2 p-3 rounded-xl border bg-card", errs.services ? "border-red-500" : "border-border")}>
                    {SERVICE_OPTIONS.map((s) => (
                      <label key={s} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/60 rounded-md p-1.5 transition-colors">
                        <Checkbox checked={services.includes(s)} onCheckedChange={() => toggleServices(s)} />
                        {s}
                      </label>
                    ))}
                  </div>
                  <Input value={otherService} onChange={(e) => setOtherService(e.target.value)} placeholder="Others (comma-separated)" className="mt-2" maxLength={200} />
                </Field>

                <Field label="Areas you cover" required error={errs.area}>
                  <div className="grid gap-2">
                    {AREA_PRESETS.map((a) => (
                      <label key={a} className={cn(
                        "flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm cursor-pointer transition-colors",
                        areaCoverage === a ? "border-primary bg-primary/5" : errs.area ? "border-red-500 hover:bg-muted/50" : "border-border hover:bg-muted/50",
                      )}>
                        <input type="radio" name="area" className="accent-primary" checked={areaCoverage === a} onChange={() => setAreaCoverage(a)} />
                        {a}
                      </label>
                    ))}
                  </div>
                </Field>

                <Field label="Shooting type" required error={errs.shooting} hint="Choosing Hybrid auto-selects Indoor + Outdoor">
                  <div className="flex flex-wrap gap-2">
                    {SHOOTING_TYPES.map((s) => {
                      const active = shootingTypes.includes(s);
                      const isLocked = (s === "Indoor" || s === "Outdoor") && shootingTypes.includes(HYBRID);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => toggleShooting(s)}
                          disabled={isLocked}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                            active ? "bg-primary text-primary-foreground border-primary" : errs.shooting ? "border-red-500 text-muted-foreground hover:bg-muted" : "border-border text-muted-foreground hover:bg-muted",
                            isLocked && "opacity-70 cursor-not-allowed",
                          )}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <div className="text-xs bg-muted/40 p-3 rounded-lg flex items-start gap-2 text-muted-foreground border">
                  <Info className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                  <p>Your listed price range is calculated automatically from the fixed packages you publish in your dashboard.</p>
                </div>

                {apiError && (
                  <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Couldn't save</p>
                      <p className="text-xs leading-relaxed">{apiError}</p>
                    </div>
                  </div>
                )}

                <StepNav onBack={() => handleStepChange(3)} nextLabel="Continue" disabled={isLoading} isLoading={isLoading} />
              </form>
            </div>
          )}

          {/* ===== Step 5: Verification ===== */}
          {step === 5 && accountType !== "client" && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1 flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-primary" /> Verification
              </h2>
              <p className="text-muted-foreground mb-6">
                Help our admins confirm you're a real professional. Documents are private and reviewed by admin only.
              </p>

              {docPreview && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-md p-4">
                  <div className="bg-card w-full max-w-2xl rounded-xl shadow-2xl border border-border/50 flex flex-col overflow-hidden max-h-[85vh]">
                    <div className="px-5 py-3 border-b border-border/50 flex items-center justify-between bg-muted/30">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-primary" />
                        <h3 className="text-sm font-heading font-bold">{docPreview.title}</h3>
                      </div>
                      <button type="button" onClick={closeDocPreview} className="text-muted-foreground hover:text-foreground">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="p-4 flex-1 bg-muted/10 flex items-center justify-center overflow-auto min-h-[300px]">
                      {docPreview.isImage ? (
                        <img src={docPreview.url} alt={docPreview.title} className="max-w-full max-h-[65vh] object-contain" />
                      ) : (
                        <iframe src={docPreview.url} title={docPreview.title} className="w-full h-[65vh] rounded-md border border-border" />
                      )}
                    </div>
                    <div className="px-5 py-3 border-t border-border/50 flex justify-end">
                      <Button type="button" size="sm" onClick={closeDocPreview}>Close</Button>
                    </div>
                  </div>
                </div>
              )}

              <form className="space-y-5" onSubmit={handleStep5Submit}>
                <FileField
                  label="Government ID (front)"
                  required
                  hint="Any valid gov-issued ID (Passport, Driver's License, National ID, PhilSys, UMID…)"
                  error={errs.govId}
                  file={govId}
                  onChange={setGovId}
                  accept={DOC_ACCEPT}
                  alreadyUploaded={existingDocs.governmentId}
                  onViewExisting={() => viewExistingDocument("government_id", "documents/government_id", "Government ID")}
                  viewingExisting={loadingDocKey === "government_id"}
                />

                <FileField
                  label="Selfie holding your ID"
                  required
                  hint="A clear photo of you holding the same ID next to your face"
                  error={errs.selfie}
                  file={selfieId}
                  onChange={setSelfieId}
                  accept={IMAGE_ACCEPT}
                  alreadyUploaded={existingDocs.selfieWithId}
                  onViewExisting={() => viewExistingDocument("selfie_with_id", "documents/selfie_with_id", "Selfie holding ID")}
                  viewingExisting={loadingDocKey === "selfie_with_id"}
                />

                {accountType === "studio" && (
                  <FileField
                    label="Business permit / DTI registration (optional)"
                    hint="Optional — upload your registered business permit, DTI, or barangay business clearance if you have one"
                    file={businessPermit}
                    onChange={setBusinessPermit}
                    accept={DOC_ACCEPT}
                    alreadyUploaded={existingDocs.businessPermit}
                    onViewExisting={() => viewExistingDocument("business_permit", "documents/business_permit", "Business permit / DTI registration")}
                    viewingExisting={loadingDocKey === "business_permit"}
                  />
                )}

                <Field label="Additional Proof / Documents" required error={errs.additional} hint="Upload 2 to 5 files. Max 2 MB per file. Accepts JPG, PNG or PDF only. If you already have files on file, uploading new ones replaces them.">
                  <div className="flex items-center justify-center w-full">
                    <label className={cn("flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xl cursor-pointer bg-card hover:bg-muted/50 transition-colors", errs.additional ? "border-red-500" : "border-border")}>
                      <div className="flex flex-col items-center justify-center pt-5 pb-6">
                        <Upload className="w-8 h-8 mb-2 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">
                          <span className="font-semibold text-primary">Click to upload</span> or drag and drop
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">JPG, PNG or PDF (max 2 MB per file, up to 5 files)</p>
                      </div>
                      <Input 
                        type="file" 
                        multiple 
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files) {
                            handleAdditionalProofChange(Array.from(e.target.files));
                          }
                          e.target.value = '';
                        }}
                        accept={DOC_ACCEPT} 
                      />
                    </label>
                  </div>

                  <div className="flex justify-between items-center text-xs mt-3 mb-1">
                    <span className={cn("font-medium", hasAdequateAdditionalProof ? "text-emerald-600" : "text-muted-foreground")}>
                      {additionalProof.length > 0
                        ? `${additionalProof.length} / 5 files selected (minimum 2)`
                        : existingDocs.additionalDocuments >= 2
                        ? `${existingDocs.additionalDocuments} file(s) already on file. Uploading new files replaces them.`
                        : `${additionalProof.length} / 5 files selected (minimum 2)`}
                    </span>
                  </div>

                  {existingDocs.additionalDocuments > 0 && (
                    <div className="space-y-2 mb-3">
                      <p className="text-xs font-medium text-muted-foreground">
                        Currently on file ({existingDocs.additionalDocuments})
                        {additionalProof.length > 0 ? " — these will be replaced by your new upload" : ""}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Array.from({ length: existingDocs.additionalDocuments }).map((_, i) => (
                          <div key={i} className="flex items-center gap-3 p-3 border border-border rounded-xl bg-card shadow-sm">
                            <div className="w-10 h-10 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                              <FileText className="w-5 h-5" />
                            </div>
                            <p className="text-sm font-medium flex-1 truncate">Additional document {i + 1}</p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="gap-1.5 shrink-0"
                              disabled={loadingDocKey !== null}
                              onClick={() => viewExistingDocument(`additional_${i}`, `additional-documents/${i}`, `Additional document ${i + 1}`)}
                            >
                              <Eye className="w-3.5 h-3.5" /> {loadingDocKey === `additional_${i}` ? "Loading…" : "View"}
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {additionalProof.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {additionalProof.map((file, idx) => {
                        const isImage = file.type.startsWith("image/");
                        const previewUrl = isImage ? URL.createObjectURL(file) : null;

                        return (
                          <div key={idx} className="flex items-center gap-3 p-3 border border-border rounded-xl bg-card relative group shadow-sm">
                            {isImage ? (
                              <div className="w-10 h-10 shrink-0 rounded-md overflow-hidden bg-muted">
                                <img src={previewUrl!} alt="preview" className="w-full h-full object-cover" />
                              </div>
                            ) : (
                              <div className="w-10 h-10 shrink-0 rounded-md bg-primary/10 flex items-center justify-center text-primary">
                                <FileText className="w-5 h-5" />
                              </div>
                            )}
                            
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate text-foreground">{file.name}</p>
                              <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                            </div>
                            
                            <button 
                              type="button" 
                              onClick={() => removeAdditionalProof(idx)}
                              className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                              title="Remove file"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Field>

                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground flex gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                  <p>
                    Admins cross-check your ID, business documents, and public social/website links before approval to prevent fake accounts.
                  </p>
                </div>

                {apiError && (
                  <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Upload failed</p>
                      <p className="text-xs leading-relaxed">{apiError}</p>
                    </div>
                  </div>
                )}

                {user?.emailVerified === false && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      Verify your email to upload your documents. Open the link we sent you, or use
                      Resend in the box at the bottom. You can't continue until you've verified.
                    </p>
                  </div>
                )}

                <StepNav onBack={() => handleStepChange(4)} nextLabel="Continue" disabled={isLoading} isLoading={isLoading} />
              </form>
            </div>
          )}

          {/* ===== Step 6: Portfolio upload ===== */}
          {step === 6 && accountType !== "client" && (
            <div>
              <h2 className="text-2xl font-heading font-bold mb-1 flex items-center gap-2">
                <ImageIcon className="w-6 h-6 text-primary" /> Portfolio upload
              </h2>
              <p className="text-muted-foreground mb-6">
                Upload between 6 to 12 showcase items from your stunning portfolio. Each image must be 2 MB or smaller.
              </p>

              <form className="space-y-5" onSubmit={handleStep6Submit}>
                {existingPortfolioCount > 0 && (
                  <p className="text-sm rounded-lg border border-border bg-muted/30 px-3 py-2">
                    You already have <strong>{existingPortfolioCount}</strong> portfolio image{existingPortfolioCount === 1 ? "" : "s"} on file
                    {existingPortfolioCount >= 12
                      ? ". That is the maximum, so you can continue without uploading more."
                      : existingPortfolioCount >= 6
                        ? `. You can add up to ${12 - existingPortfolioCount} more, or continue as is.`
                        : `. Add at least ${6 - existingPortfolioCount} more to reach the 6 minimum.`}
                  </p>
                )}
                {existingPortfolio.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">Already uploaded ({existingPortfolio.length})</p>
                    <div className="grid grid-cols-3 gap-2 border border-border p-3 rounded-xl bg-card shadow-sm">
                      {existingPortfolio.map((img, idx) => (
                        <div key={String(img.id)} className="relative aspect-square rounded-lg border border-border overflow-hidden bg-muted">
                          {img.url ? (
                            <img src={img.url} alt={`Saved portfolio image ${idx + 1}`} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                              <ImageIcon className="w-6 h-6" />
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={archivingPortfolioId !== null}
                            onClick={() => archiveExistingPortfolioImage(img.id)}
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center transition-colors disabled:opacity-50"
                            title="Remove image"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <Field 
                  label="Sample works gallery" 
                  required 
                  error={errs.portfolio}
                  hint="Please upload at least 6 but no more than 12 images. Choose photos one by one or select multiple."
                >
                  <label className={cn("border-2 border-dashed rounded-xl p-8 text-center hover:border-primary/30 transition-colors cursor-pointer block bg-muted/20", errs.portfolio ? "border-red-500" : "border-border")}>
                    <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-2 animate-bounce" />
                    <p className="text-sm font-semibold">Click to browse and add files</p>
                    <p className="text-xs text-muted-foreground mt-1">Accepts JPG, PNG, WEBP (6 to 12 images, max 2 MB per file)</p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files) {
                          handlePortfolioChange(Array.from(e.target.files));
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </Field>

                {portfolioFiles.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className={cn("font-medium", portfolioFilesWithinLimits ? "text-emerald-600" : "text-destructive")}>
                        {portfolioTotalCount} / 12 total ({portfolioFiles.length} new, minimum 6 overall)
                      </span>
                      {!portfolioFilesValidSizes && (
                        <span className="text-destructive font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" /> File size must not exceed 2 MB.
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 border border-border p-3 rounded-xl bg-card shadow-sm">
                      {portfolioFiles.map((f, idx) => {
                        const isSizeWarn = f.size > MAX_UPLOAD_BYTES;
                        return (
                          <div key={idx} className={cn("relative aspect-square rounded-lg border overflow-hidden bg-muted group", isSizeWarn ? "border-destructive" : "border-border")}>
                            {portfolioPreviews[idx] && (
                              <img src={portfolioPreviews[idx]} alt="portfolio preview" className="w-full h-full object-cover" />
                            )}
                            <button
                              type="button"
                              onClick={() => removePortfolioImage(idx)}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center transition-colors"
                              title="Remove image"
                            >
                              <X className="w-3 h-3" />
                            </button>
                            {isSizeWarn && (
                              <div className="absolute inset-x-0 bottom-0 bg-destructive/90 text-white text-[9px] py-0.5 text-center font-medium flex items-center justify-center gap-0.5">
                                <AlertCircle className="w-2.5 h-2.5" /> Over 2 MB
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {apiError && (
                  <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Upload failed</p>
                      <p className="text-xs leading-relaxed">{apiError}</p>
                    </div>
                  </div>
                )}

                <StepNav onBack={() => handleStepChange(5)} nextLabel="Continue to Profile Builder" disabled={isLoading} isLoading={isLoading} />
              </form>
            </div>
          )}

          {/* ===== Step 7: Public Profile Redesign ===== */}
          {step === 7 && accountType !== "client" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-heading font-bold mb-1">Public Profile Builder</h2>
                <p className="text-muted-foreground">This is exactly how prospective clients in Sorsogon will see your public profile card.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <form className="lg:col-span-6 space-y-5" onSubmit={(e) => { e.preventDefault(); if (isLoading) return; if (!canStep7Profile) { revealErrors(); return; } if (redirectIfEarlierStepIncomplete()) return; if (isNewRegistration && !emailProof) { setVerifyNeededMsg(true); toast.error("Verify your email first. Send the code, then enter it below.", { id: "form-error" }); document.getElementById("email-verify-card")?.scrollIntoView({ behavior: "smooth", block: "center" }); return; } setShowSubmitConfirm(true); }}>
                  
                  <Field label="Brand bio/description" required error={errs.bio} hint="Tell clients who you are. Min 20 characters">
                    <Textarea 
                      value={bio} 
                      onChange={(e) => setBio(e.target.value)} 
                      onBlur={() => touch("bio")} 
                      placeholder="e.g. Capturing timeless moments across Sorsogon with cinematic flair and natural lightning..." 
                      rows={3} 
                      maxLength={800} 
                    />
                  </Field>

                  <Field label="Your Photography Style" required error={errs.styles} hint={`Select up to ${MAX_STYLES} tags or create custom ones (${photographyStyles.length}/${MAX_STYLES} selected)`}>
                    <div className={cn("flex flex-wrap gap-1.5 p-3 rounded-xl border bg-card mb-2", errs.styles ? "border-red-500" : "border-border")}>
                      {PHOTOGRAPHY_STYLES.map((style) => {
                        const active = photographyStyles.includes(style);
                        return (
                          <button
                            key={style}
                            type="button"
                            onClick={() => toggleStyle(style)}
                            className={cn(
                              "px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all duration-200",
                              active 
                                ? "bg-primary/10 text-primary border-primary" 
                                : "border-border text-muted-foreground hover:bg-muted"
                            )}
                          >
                            {style}
                          </button>
                        );
                      })}

                      {photographyStyles.filter(s => !PHOTOGRAPHY_STYLES.includes(s)).map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => toggleStyle(style)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-primary/10 text-primary border-primary flex items-center gap-1"
                        >
                          {style} <X className="w-3 h-3" />
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <Input
                        value={customStyleInput}
                        onChange={(e) => setCustomStyleInput(e.target.value)}
                        placeholder="Add your own custom style (e.g., Neon Noir, High-Contrast)"
                        maxLength={30}
                        className="h-9 text-xs flex-1"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomStyle();
                          }
                        }}
                      />
                      <Button 
                        type="button" 
                        variant="outline" 
                        onClick={handleAddCustomStyle}
                        className="h-9 px-3 text-xs flex shrink-0 items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </Button>
                    </div>
                  </Field>

                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Profile avatar" hint="PNG or JPG, max 2MB">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-muted border border-border overflow-hidden flex items-center justify-center shrink-0">
                          {profilePreview ? (
                            <img src={profilePreview} alt="Avatar" className="w-full h-full object-cover" />
                          ) : (
                            <User className="w-5 h-5 text-muted-foreground/50" />
                          )}
                        </div>
                        <label className="cursor-pointer">
                          <span className="text-xs text-primary font-semibold hover:underline">Upload photo</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => handleProfilePictureChange(e.target.files?.[0] ?? null)}
                          />
                        </label>
                      </div>
                    </Field>

                    <Field label="Cover Banner" hint="Any photo, max 2MB. We resize and crop it to a wide banner.">
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-10 rounded-md bg-muted border border-border overflow-hidden flex items-center justify-center shrink-0">
                          {coverPreview ? (
                            <img src={coverPreview} alt="Cover" className="w-full h-full object-cover" />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-muted-foreground/50" />
                          )}
                        </div>
                        <label className="cursor-pointer">
                          <span className="text-xs text-primary font-semibold hover:underline">Upload cover</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => { handleCoverPhotoChange(e.target.files?.[0] ?? null); e.target.value = ""; }}
                          />
                        </label>
                      </div>
                    </Field>
                  </div>

                  <Field label="Social profiles & website" required error={errs.social} hint="At least one profile url required for live verification">
                    <div className="space-y-2">
                      <IconInput icon={Facebook} value={facebook} onChange={setFacebook} placeholder="Facebook Page URL" />
                      <IconInput icon={Instagram} value={instagram} onChange={setInstagram} placeholder="Instagram handle or URL" />
                      <IconInput icon={Globe} value={website} onChange={setWebsite} placeholder="Business Website link" />
                    </div>
                  </Field>

{isNewRegistration && (
  <div
    id="email-verify-card"
    className={cn(
      "rounded-2xl border p-4 sm:p-5 transition-colors",
      emailProof
        ? "border-emerald-300 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/5"
        : verifyNeededMsg
        ? "border-destructive/40 bg-destructive/5"
        : "border-border bg-card"
    )}
  >
    <div className="flex items-start gap-3">
      <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", emailProof ? "bg-emerald-500 text-white" : "bg-primary/10 text-primary")}>
        {emailProof ? <ShieldCheck className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-tight">{emailProof ? "Email verified" : "Verify your email to submit"}</p>
        <p className="text-xs text-muted-foreground mt-0.5 break-words">
          {emailProof ? (
            <>You can now submit your application. <span className="font-medium text-foreground">{email.trim()}</span></>
          ) : codeSent ? (
            <>We sent a 6-digit code to <span className="font-medium text-foreground">{email.trim()}</span>. It expires in 10 minutes.</>
          ) : (
            <>Admins only review applications from verified emails. We'll send a 6-digit code to <span className="font-medium text-foreground">{email.trim()}</span>.</>
          )}
        </p>
      </div>
      {emailProof && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
    </div>

    {!emailProof && (
      <div className="mt-4 space-y-3">
        {verifyNeededMsg && (
          <div className="flex items-start gap-2 text-xs text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>Verify your email before submitting your application.</p>
          </div>
        )}

        {!codeSent ? (
          <Button type="button" className="w-full h-11" onClick={sendEmailCode} disabled={sendingCode}>
            {sendingCode ? "Sending code…" : "Send verification code"}
          </Button>
        ) : (
          <>
            <div className="flex items-stretch gap-2">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={emailCode}
                onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); verifyEmailCode(); } }}
                className="flex-1 min-w-0 h-12 text-center text-xl font-mono tracking-[0.5em] placeholder:tracking-[0.5em] placeholder:text-muted-foreground/40"
              />
              <Button type="button" className="h-12 px-5" onClick={verifyEmailCode} disabled={verifyingCode || emailCode.length !== 6}>
                {verifyingCode ? "Checking…" : "Verify"}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Didn't get it? Check spam.</span>
              <button
                type="button"
                onClick={sendEmailCode}
                disabled={sendingCode || codeCooldown > 0}
                className="font-semibold text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                {sendingCode
                  ? "Sending…"
                  : codeCooldown > 0
                  ? `Resend in ${codeCooldown >= 120 ? `${Math.ceil(codeCooldown / 60)} min` : `${codeCooldown}s`}`
                  : "Resend code"}
              </button>
            </div>
          </>
        )}
        <p className="text-[11px] text-muted-foreground">Wrong email? Go back to Step 2 and change it.</p>
      </div>
    )}
  </div>
)}

                  <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-500/5 dark:border-amber-500/20 p-3 text-xs text-amber-800 dark:text-amber-300 flex gap-2">
                    <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>Submitting launches your <strong>pending admin verification review</strong>. Admins cross-verify links in Sorsogon before system publication.</p>
                  </div>

                  {apiError && (
                    <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="font-semibold text-xs uppercase tracking-wider mb-0.5">Submission failed</p>
                        <p className="text-xs leading-relaxed">{apiError}</p>
                      </div>
                    </div>
                  )}

                  <StepNav onBack={() => handleStepChange(6)} nextLabel="Submit application" disabled={isLoading} isLoading={isLoading} />
                </form>

                <div className="lg:col-span-6 sticky top-6 self-start">
  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-3 text-center">
    Preview · how clients will see your profile
  </span>

  {(() => {
    const chip = "px-2.5 py-1 rounded-full bg-secondary/10 text-secondary text-[11px] font-medium border border-secondary/20";
    const typeTags = accountType === "studio" ? (isFreelancer ? ["Freelancer", "Studio"] : ["Studio"]) : ["Freelancer"];
    const displayName = businessName || name || "Your name or studio";
    const location = address || "Bulan, Sorsogon";
    const gallery = [
      ...existingPortfolio.map((img) => img.url).filter((u): u is string => !!u),
      ...portfolioPreviews,
    ].slice(0, 12);
    const years = accountType === "studio" ? yearsOperating : (yearsExp || freelanceYears);

    return (
      <div className="space-y-3 animate-fade-up">
        {/* Header card */}
        <div className="bg-card/95 rounded-2xl border border-border overflow-hidden shadow-sm">
          <div className="relative aspect-[5/2] bg-gradient-to-br from-amber-950 to-orange-900">
            {coverPreview ? (
              <img src={coverPreview} alt="Cover" className="absolute inset-0 w-full h-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <ImageIcon className="w-6 h-6 text-white/25" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent" />
          </div>

          <div className="px-4 pb-4">
            <div className="-mt-10 w-20 h-20 rounded-2xl ring-4 ring-card bg-muted overflow-hidden shadow-md relative">
              {profilePreview ? (
                <img src={profilePreview} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-primary/10">
                  <User className="w-8 h-8 text-primary/60" />
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <h3 className="font-heading font-bold text-xl leading-tight break-words">{displayName}</h3>
              {typeTags.map((t) => <span key={t} className={chip}>{t}</span>)}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{location}</span>
              {areaCoverage && <span className="inline-flex items-center gap-1"><Globe className="w-3.5 h-3.5" />Covers: {areaCoverage}</span>}
              <span className="inline-flex items-center gap-1"><Camera className="w-3.5 h-3.5" />{services[0] || "Photography"}</span>
              <span>No reviews yet</span>
            </div>

            <div className="mt-3 rounded-xl bg-muted/40 border border-border px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] text-muted-foreground">Starting at</span>
              <span className="text-xs font-semibold text-muted-foreground">Set after approval</span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {phone && (
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border border-border bg-background">
                  <Phone className="w-3 h-3" />{phone}
                </span>
              )}
              {email && (
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border border-border bg-background max-w-full">
                  <Mail className="w-3 h-3 shrink-0" /><span className="truncate">{email}</span>
                </span>
              )}
              {facebook && (
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border border-border bg-background">
                  <Facebook className="w-3 h-3 text-[#1877f2]" />Facebook
                </span>
              )}
              {instagram && (
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border border-border bg-background">
                  <Instagram className="w-3 h-3 text-[#e1306c]" />Instagram
                </span>
              )}
              {website && (
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border border-border bg-background">
                  <Globe className="w-3 h-3" />Website
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Specializes in + facts */}
        <div className="bg-card/95 rounded-2xl border border-border p-4 space-y-3">
          <div>
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Specializes in</p>
            <div className="flex flex-wrap gap-1.5">
              {services.length > 0
                ? services.map((s) => <span key={s} className={chip}>{s}</span>)
                : <span className="text-[11px] italic text-muted-foreground">No services selected yet</span>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-muted/40 border border-border p-2.5">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Experience</p>
              <p className="text-sm font-semibold">{years ? `${years} yrs` : "—"}</p>
            </div>
            <div className="rounded-xl bg-muted/40 border border-border p-2.5">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Team size</p>
              <p className="text-sm font-semibold">{teamSize || "—"}</p>
            </div>
            <div className="rounded-xl bg-muted/40 border border-border p-2.5">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Areas covered</p>
              <p className="text-sm font-semibold truncate">{areaCoverage || "—"}</p>
            </div>
            <div className="rounded-xl bg-muted/40 border border-border p-2.5">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Shooting types</p>
              <p className="text-sm font-semibold truncate">{shootingTypes.length ? shootingTypes.join(", ") : "—"}</p>
            </div>
          </div>
        </div>

        {/* About + style */}
        <div className="bg-card/95 rounded-2xl border border-border p-4 space-y-3">
          <div>
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5">About</p>
            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line line-clamp-5">
              {bio || "Your bio will appear here."}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Photography style</p>
            <div className="flex flex-wrap gap-1.5">
              {photographyStyles.length > 0
                ? photographyStyles.map((s) => <span key={s} className={chip}>{s}</span>)
                : <span className="text-[11px] italic text-muted-foreground">No style selected yet</span>}
            </div>
          </div>
        </div>

        {/* Tabs + portfolio */}
        <div className="bg-card/95 rounded-2xl border border-border p-4">
          <div className="inline-flex rounded-full bg-muted p-1 text-[11px] font-medium mb-3">
            <span className="px-3 py-1 rounded-full bg-background shadow-sm">Portfolio ({gallery.length})</span>
            <span className="px-3 py-1 text-muted-foreground">Packages (0)</span>
            <span className="px-3 py-1 text-muted-foreground">Reviews (0)</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {gallery.map((u, i) => (
              <div key={i} className="aspect-[4/3] rounded-xl overflow-hidden bg-muted">
                <img src={u} alt="Portfolio" className="w-full h-full object-cover" />
              </div>
            ))}
            {Array.from({ length: Math.max(0, 6 - gallery.length) }).map((_, i) => (
              <div key={`e${i}`} className="aspect-[4/3] rounded-xl border border-dashed border-border bg-muted/20 flex items-center justify-center">
                <ImageIcon className="w-4 h-4 text-muted-foreground/30" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  })()}
</div>

              </div>
            </div>
          )}

          {step !== 7 && (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link to="/login" className="text-primary font-medium hover:underline">Sign in</Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Small building blocks
============================================================ */
function BackLink({ onDark = false, onClick }: { onDark?: boolean; onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void }) {
  return (
    <Link
      to="/"
      onClick={onClick}
      className={`absolute top-5 left-5 z-20 inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-full border border-transparent text-foreground/80 transition-colors hover:bg-card hover:border-border hover:text-foreground hover:shadow-sm hover:backdrop-blur ${
        onDark ? "lg:text-white/80" : ""
      }`}
    >
      <ArrowLeft className="w-4 h-4" /> Back to website
    </Link>
  );
}

function StepIndicator({ step, total, labels }: { step: number; total: number; labels?: string[] }) {
  const currentLabel = labels?.[step - 1];
  return (
    <div>
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {Array.from({ length: total }).map((_, idx) => {
          const s = idx + 1;
          return (
            <div key={s} className="flex items-center gap-2 shrink-0">
              <div className={cn(
                "w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold transition-colors",
                step >= s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}>
                {s}
              </div>
              {s < total && <div className={cn("w-4 h-0.5 rounded-full transition-colors", step > s ? "bg-primary" : "bg-border")} />}
            </div>
          );
        })}
      </div>
      <p className="text-sm font-medium text-foreground mt-2">
        {currentLabel}
        <span className="text-xs font-normal text-muted-foreground ml-2">Step {step} of {total}</span>
      </p>
    </div>
  );
}

function Field({ label, required, hint, error, children }: { label: string; required?: boolean; hint?: string; error?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2" data-field-error={error ? "true" : undefined}>
      <Label className="flex items-center gap-1">
        {label}
        {required && <span className="text-red-600" aria-hidden="true">*</span>}
      </Label>
      <div className={cn("space-y-2", error && FIELD_INVALID_CLASSES)}>{children}</div>
      {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ValidationHint({ text, valid, invalid }: { text: string; valid: boolean; invalid?: boolean }) {
  return (
    <p className={cn("text-xs flex items-center gap-1", valid ? "text-green-600" : invalid ? "font-medium text-red-600" : "text-muted-foreground")}>
      {valid && <CheckCircle2 className="w-3.5 h-3.5" />}
      {text}
    </p>
  );
}
function StepNav({ onBack, nextLabel, disabled, isLoading }: { onBack: () => void; nextLabel: string; disabled?: boolean; isLoading?: boolean }) {
  return (
    <div className="flex gap-3 pt-2">
      <Button type="button" variant="outline" onClick={onBack} className="gap-1" disabled={isLoading}>
        <ArrowLeft className="w-4 h-4" /> Back
      </Button>
      <Button type="submit" className="flex-1" size="lg" disabled={disabled || isLoading}>
        {isLoading ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            Processing...
          </span>
        ) : (
          <>
            {nextLabel} <ArrowRight className="w-4 h-4 ml-2" />
          </>
        )}
      </Button>
    </div>
  );
}

function PasswordInput({ value, onChange, onBlur, show, setShow, placeholder }: {
  value: string; onChange: (v: string) => void; onBlur?: () => void; show: boolean; setShow: (b: boolean) => void; placeholder?: string;
}) {
  return (
    <div className="relative">
      <Input
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className="pr-10 [&::-ms-reveal]:hidden [&::-ms-clear]:hidden"
        maxLength={72}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-5 h-5 shrink-0 text-muted-foreground hover:text-foreground transition-colors"
      >
        {show ? <EyeOff className="w-4 h-4 shrink-0" strokeWidth={2} /> : <Eye className="w-4 h-4 shrink-0" strokeWidth={2} />}
      </button>
    </div>
  );
}

function IconInput({ icon: Icon, value, onChange, placeholder }: {
  icon: React.ComponentType<{ className?: string }>;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <Icon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9" maxLength={300} />
    </div>
  );
}

function FileField({ label, required, hint, error, file, onChange, accept, alreadyUploaded, onViewExisting, viewingExisting }: {
  label: string; required?: boolean; hint?: string; error?: React.ReactNode; file: File | null; onChange: (f: File | null) => void; accept?: string; alreadyUploaded?: boolean;
  onViewExisting?: () => void; viewingExisting?: boolean;
}) {
  const showsExisting = !file && alreadyUploaded;
  const [sizeError, setSizeError] = useState<string | null>(null);
  // The View button lives inside the label, and a button counts as the label's
  // target. Point the label at the file input explicitly so clicking the box
  // opens the file picker instead of triggering View.
  const inputId = useId();
  return (
    <Field
      label={label}
      required={required}
      hint={hint ? `${hint}. Maximum file size: ${MAX_UPLOAD_LABEL}.` : `Maximum file size: ${MAX_UPLOAD_LABEL}.`}
      error={sizeError ?? error}
    >
      <label htmlFor={inputId} className={cn("border-2 border-dashed rounded-xl p-4 hover:border-primary/30 transition-colors cursor-pointer flex items-center gap-3", error ? "border-red-500" : "border-border")}>
        <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", (file || showsExisting) ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
          <CheckCircle2 className="w-5 h-5" style={{ display: file || showsExisting ? undefined : "none" }} />
          <FileText className="w-5 h-5" style={{ display: file || showsExisting ? "none" : undefined }} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">
            {file?.name || (showsExisting ? "Already uploaded — click to replace" : "Click to upload")}
          </p>
          <p className="text-xs text-muted-foreground">
            {file ? `${(file.size / 1024).toFixed(0)} KB` : showsExisting ? "On file from your previous submission" : "JPG, PNG, or PDF"}
          </p>
        </div>
        {showsExisting && onViewExisting && (
          <button
            type="button"
            disabled={viewingExisting}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onViewExisting(); }}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card text-xs font-medium hover:bg-muted transition-colors disabled:opacity-50"
          >
            <Eye className="w-3.5 h-3.5" /> {viewingExisting ? "Loading…" : "View"}
          </button>
        )}
        <input id={inputId} type="file" accept={accept} className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0] || null;
            e.target.value = "";
            if (picked && accept && !accept.split(",").map((t) => t.trim()).includes(picked.type)) {
              setSizeError(`Only ${typeListLabel(accept)} files are allowed.`);
              return;
            }
            if (picked && picked.size > MAX_UPLOAD_BYTES) {
              setSizeError("File size must not exceed 2 MB.");
              return;
            }
            setSizeError(null);
            onChange(picked);
          }} />
      </label>
    </Field>
  );
}
// Type-to-search dropdown used for region, province, city/municipality and barangay.
// Only a listed option counts as a valid value; free text that matches nothing is dropped.
type ComboOption<T extends string | number> = { id: T; name: string };

function SearchCombobox<T extends string | number>({ options, value, onChange, onBlur, disabled, placeholder = "Type to search…" }: {
  options: ComboOption<T>[];
  value: T | null;
  onChange: (id: T | null) => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const selected = options.find((o) => o.id === value) ?? null;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  // The text always mirrors the barangay that was actually picked. Anything typed
  // that never got picked from the list is dropped as soon as the field closes.
  useEffect(() => {
    if (open) return;
    setQuery(selected ? selected.name : "");
  }, [selected?.id, selected?.name, open]);

  useEffect(() => {
    (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);

  const q = query.trim().toLowerCase();
  const showAll = !q || (selected !== null && query === selected.name);
  const matches = showAll
    ? options
    : options
        .filter((o) => o.name.toLowerCase().includes(q))
        .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)));

  const choose = (o: ComboOption<T>) => {
    onChange(o.id);
    setQuery(o.name);
    setOpen(false);
  };

  const handleInput = (text: string) => {
    setQuery(text);
    setOpen(true);
    setActive(0);
    if (value != null) onChange(null); // editing the text invalidates the previous pick
  };

  const handleBlur = () => {
    // Typed the full name without clicking it? Accept it. Otherwise the text is reverted.
    const exact = options.find((o) => o.name.trim().toLowerCase() === query.trim().toLowerCase());
    if (exact && exact.id !== value) onChange(exact.id);
    setOpen(false);
    onBlur?.();
  };

  return (
    <div className="relative">
      <Input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={query}
        disabled={disabled}
        placeholder={placeholder}
        className="pr-9"
        onChange={(e) => handleInput(e.target.value)}
        onFocus={(e) => { setOpen(true); e.target.select(); }}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, Math.max(matches.length - 1, 0)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && open) {
            e.preventDefault(); // never submit the form from inside the list
            if (matches[active]) choose(matches[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />

      {open && !disabled && (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">No matching result</li>
          ) : (
            matches.map((o, i) => (
              <li
                key={o.id}
                role="option"
                aria-selected={o.id === value}
                onMouseDown={(e) => { e.preventDefault(); choose(o); }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "cursor-pointer rounded-sm px-3 py-1.5 text-sm",
                  i === active && "bg-accent text-accent-foreground",
                  o.id === value && "font-medium",
                )}
              >
                {o.name}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}