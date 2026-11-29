import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRole } from "@/contexts/RoleContext";
import EmailVerifiedBadge from "@/components/EmailVerifiedBadge";
import api, { getApiErrorMessage } from "@/lib/api";
import {
  photographerProfileService,
  type PhotographerProfile,
} from "@/services/photographerProfileService";
import {
  photographerApplicationService,
  type PhotographerApplication,
} from "@/services/photographerApplicationService";
import toast from "react-hot-toast";
import TravelFeesCard, { zonesForCoverage, feeError } from "@/components/TravelFeesCard";
import { prepareImageForUpload } from "@/lib/prepareImage";

import {
  Camera, Image as ImageIcon, Briefcase,
  Link2, ShieldCheck, CreditCard, Lock, AlertTriangle,
  FileText, Check, X, Upload, Key, QrCode, MapPin, Layers, Plus
} from "lucide-react";

const MAX_STYLES = 6; // photography style tags (also enforced by the API)
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB per image, same as the backend
const COVER_MAX_BYTES = MAX_UPLOAD_BYTES; // Any dimensions are accepted; the server crops to a 4:1 banner.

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

const AREA_COVERAGE_MAP: Record<string, string> = {
  "Bulan Only": "bulan_only",
  "Bulan and Nearby Municipalities": "bulan_nearby",
  "Anywhere in Sorsogon": "anywhere_sorsogon",
  "Travel Outside Sorsogon": "travel_outside_sorsogon",
  "Travel Outside Bicol": "travel_outside_bicol",
};

const SHOOTING_TYPES = ["Indoor", "Outdoor", "Event Coverage", "Drone / Aerial", "Hybrid (Indoor + Outdoor)"];
const HYBRID = "Hybrid (Indoor + Outdoor)";

const SHOOTING_TYPE_MAP: Record<string, string> = {
  "Indoor": "indoor",
  "Outdoor": "outdoor",
  "Event Coverage": "event_coverage",
  "Drone / Aerial": "drone_aerial",
  [HYBRID]: "hybrid",
};

// Fixed suggestions only — PhotographerProfileRequest.php validates `style.*`
// as a plain string (no enum), so photographers can also add their own below.
const PHOTOGRAPHY_STYLES = [
  "Cinematic", "Moody", "Bright & Airy", "Classic/Traditional",
  "Vintage/Retro", "Fine Art", "Documentary/Editorial", "Vibrant",
];

const STATUS_LABEL: Record<string, { text: string; className: string }> = {
  approved: { text: "Approved / Verified", className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  pending_review: { text: "Pending Review", className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  revision_requested: { text: "Revision Requested", className: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
  rejected: { text: "Rejected", className: "bg-destructive/10 text-destructive" },
  draft: { text: "Draft", className: "bg-muted text-muted-foreground" },
};

type BusinessSnapshot = {
  isFreelancer: boolean; isStudioOwner: boolean;
  businessName: string; location: string; yearsActive: string; teamSize: string; freelanceYears: string;
  services: string[]; otherServices: string; coverageArea: string;
  shootingTypes: string[]; priceMin: string; priceMax: string;
};

type ProfileSnapshot = {
  bio: string; styles: string[]; facebook: string; instagram: string; website: string;
};

type GcashSnapshot = { name: string; number: string };

export default function StudioSettings() {
  const { user, refreshProfilePhoto, logout } = useRole();
  const queryClient = useQueryClient();

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ---- Application (business/coverage/pricing) state ----
  const [application, setApplication] = useState<PhotographerApplication | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [location, setLocation] = useState("");
  const [yearsActive, setYearsActive] = useState("");
    const [teamSize, setTeamSize] = useState("");
  const [freelanceYears, setFreelanceYears] = useState("");
  const [services, setServices] = useState<string[]>([]);
  const [otherServices, setOtherServices] = useState("");
  const [coverageArea, setCoverageArea] = useState("");
  const [shootingTypes, setShootingTypes] = useState<string[]>([]);
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [initialBusiness, setInitialBusiness] = useState<BusinessSnapshot | null>(null);

  const [isFreelancer, setIsFreelancer] = useState(false);
  const [isStudioOwner, setIsStudioOwner] = useState(false);

  // ---- Profile (branding) state ----
  const [bio, setBio] = useState("");
  const [styles, setStyles] = useState<string[]>([]);
  const [customStyleInput, setCustomStyleInput] = useState("");
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [website, setWebsite] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [coverPhotoUrl, setCoverPhotoUrl] = useState<string | null>(null);
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null);
  const [coverPhotoFile, setCoverPhotoFile] = useState<File | null>(null);
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string | null>(null);
  const [coverPhotoPreview, setCoverPhotoPreview] = useState<string | null>(null);
  const [profileExists, setProfileExists] = useState(false);
  const [initialProfile, setInitialProfile] = useState<ProfileSnapshot | null>(null);

  // ---- GCash state ----
  const [gcashAccountName, setGcashAccountName] = useState("");
  const [gcashAccountNumber, setGcashAccountNumber] = useState("");
  const [gcashQrUrl, setGcashQrUrl] = useState<string | null>(null);
  const [gcashQrFile, setGcashQrFile] = useState<File | null>(null);
  const [gcashQrPreview, setGcashQrPreview] = useState<string | null>(null);
  const [initialGcash, setInitialGcash] = useState<GcashSnapshot | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [gcashErrors, setGcashErrors] = useState<{ name?: string; number?: string }>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // ---- Modals ----
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);
  const [deactivateInput, setDeactivateInput] = useState("");
  const [deactivatePassword, setDeactivatePassword] = useState("");
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [deactivateAvailableOn, setDeactivateAvailableOn] = useState<string | null>(null);
  const deactivateCooldownActive = !!deactivateAvailableOn && new Date(deactivateAvailableOn) > new Date();
  const deactivateAvailableLabel = deactivateAvailableOn
    ? new Date(deactivateAvailableOn).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : "";
  const deactivateDaysLeft = deactivateAvailableOn
    ? Math.max(1, Math.ceil((new Date(deactivateAvailableOn).getTime() - Date.now()) / 86400000))
    : 0;
  const [docModal, setDocModal] = useState<{ title: string; url: string } | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    (async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [app, profile] = await Promise.all([
          photographerApplicationService.get(),
          photographerProfileService.get(),
        ]);

        setApplication(app);
        const loadedFreelancer = app.isFreelancer ?? app.photographerType === "freelancer";
        const loadedStudio = app.isStudioOwner ?? app.photographerType === "studio";
        setIsFreelancer(loadedFreelancer);
        setIsStudioOwner(loadedStudio);
        setBusinessName(app.businessName);
        setLocation(app.location);
        setYearsActive(app.yearsActive != null ? String(app.yearsActive) : "");
        setTeamSize(app.teamSize != null ? String(app.teamSize) : "");
        setFreelanceYears(app.freelanceYearsExperience != null ? String(app.freelanceYearsExperience) : "");
        setServices(app.services);
        setOtherServices(app.otherServices);
        const areaLabel = Object.entries(AREA_COVERAGE_MAP).find(([, v]) => v === app.coverageArea)?.[0] ?? "";
        setCoverageArea(areaLabel);
        const shootingLabels = app.shootingTypes
          .map((v) => Object.entries(SHOOTING_TYPE_MAP).find(([, mv]) => mv === v)?.[0])
          .filter(Boolean) as string[];
        setShootingTypes(shootingLabels);
        setPriceMin(app.priceMin != null ? String(app.priceMin) : "");
        setPriceMax(app.priceMax != null ? String(app.priceMax) : "");
        setInitialBusiness({
          isFreelancer: loadedFreelancer, isStudioOwner: loadedStudio,
          businessName: app.businessName, location: app.location,
          yearsActive: app.yearsActive != null ? String(app.yearsActive) : "",
          teamSize: app.teamSize != null ? String(app.teamSize) : "",
          freelanceYears: app.freelanceYearsExperience != null ? String(app.freelanceYearsExperience) : "",
          services: app.services, otherServices: app.otherServices,
          coverageArea: areaLabel, shootingTypes: shootingLabels,
          priceMin: app.priceMin != null ? String(app.priceMin) : "",
          priceMax: app.priceMax != null ? String(app.priceMax) : "",
        });

        if (profile) {
          setProfileExists(true);
          setBio(profile.bio);
          setStyles(profile.style);
          setFacebook(profile.facebook);
          setInstagram(profile.instagram);
          setWebsite(profile.website);
          setProfilePhotoUrl(profile.profilePhotoUrl);
          setCoverPhotoUrl(profile.coverPhotoUrl);
          setInitialProfile({
            bio: profile.bio, styles: profile.style,
            facebook: profile.facebook, instagram: profile.instagram, website: profile.website,
          });
        } else {
          setInitialProfile({ bio: "", styles: [], facebook: "", instagram: "", website: "" });
        }
      } catch (err) {
        setLoadError(getApiErrorMessage(err, "Failed to load your settings."));
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    api.get("/photographer/payment-config").then((res) => {
      const config = res.data?.data ?? res.data;
      if (config) {
        setGcashAccountName(config.gcash_account_name ?? "");
        setGcashAccountNumber(config.gcash_account_number ?? "");
        setGcashQrUrl(config.gcash_qr_url ?? null);
        setInitialGcash({ name: config.gcash_account_name ?? "", number: config.gcash_account_number ?? "" });
      } else {
        setInitialGcash({ name: "", number: "" });
      }
    }).catch(() => {
      setInitialGcash({ name: "", number: "" });
    });
  }, []);

  // Reads the 7-day deactivation wait from the profile response (needs no change to the profile service).
  useEffect(() => {
    api.get("/photographer/profile")
      .then((res) => {
        const p = res.data?.data ?? res.data;
        setDeactivateAvailableOn(p?.deactivate_available_on ?? null);
      })
      .catch(() => {});
  }, []);

  // ---- Transportation fees (saved together with everything else by Save Changes) ----
  const [travelFees, setTravelFees] = useState<Record<string, string>>({});
  const [initialTravelFees, setInitialTravelFees] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    api.get("/photographer/travel-fees")
      .then((res) => {
        const list: { zone: string; amount: number }[] = res.data?.data ?? res.data ?? [];
        const loaded = Object.fromEntries(list.map((z) => [z.zone, z.amount ? String(z.amount) : ""]));
        setTravelFees(loaded);
        setInitialTravelFees(loaded);
      })
      .catch(() => setInitialTravelFees({}));
  }, []);

  const feeKey = (v: Record<string, string>) =>
    JSON.stringify(Object.keys(v).filter((k) => (v[k] ?? "").trim() !== "" && Number(v[k]) !== 0).sort().map((k) => [k, v[k].trim()]));
  const feesDirty = initialTravelFees ? feeKey(travelFees) !== feeKey(initialTravelFees) : false;
  const feeErrors: Record<string, string> = Object.fromEntries(
    zonesForCoverage(coverageArea).map((z) => [z.zone, feeError(travelFees[z.zone] ?? "")]),
  );
  const hasFeeErrors = Object.values(feeErrors).some(Boolean);

  // ---- Dirty tracking (mirrors ClientProfile.tsx's sticky-bar pattern) ----
  const businessDirty = initialBusiness ? JSON.stringify({
    isFreelancer, isStudioOwner, businessName, location, yearsActive, teamSize, freelanceYears, services, otherServices, coverageArea, shootingTypes, priceMin, priceMax,
  }) !== JSON.stringify(initialBusiness) : false;

  const profileDirty = initialProfile ? (
    JSON.stringify({ bio, styles, facebook, instagram, website }) !== JSON.stringify(initialProfile)
    || !!profilePhotoFile || !!coverPhotoFile
  ) : false;

  const gcashDirty = initialGcash ? (
    gcashAccountName !== initialGcash.name || gcashAccountNumber !== initialGcash.number || !!gcashQrFile
  ) : false;

  const isDirty = businessDirty || profileDirty || gcashDirty || feesDirty;

  // ---- Toggle handlers ----
  const toggleService = (v: string) =>
    setServices((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  const toggleShootingType = (v: string) => {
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
    if (!styles.includes(style) && styles.length >= MAX_STYLES) {
      toast.error(`You can select up to ${MAX_STYLES} style tags.`);
      return;
    }
    setStyles((prev) => (prev.includes(style) ? prev.filter((s) => s !== style) : [...prev, style]));
  };

  const handleAddCustomStyle = () => {
    const value = customStyleInput.trim();
    if (!value) return;
    if (styles.some((s) => s.toLowerCase() === value.toLowerCase())) {
      toast.error("That style is already added.");
      return;
    }
    if (styles.length >= MAX_STYLES) {
      toast.error(`You can select up to ${MAX_STYLES} style tags.`);
      return;
    }
    setStyles((prev) => [...prev, value]);
    setCustomStyleInput("");
  };

  const removeStyle = (style: string) => setStyles((prev) => prev.filter((s) => s !== style));

  const handleAvatarSelect = async (file: File | null) => {
    if (!file) return;
    try {
      const { file: prepared } = await prepareImageForUpload(file, { maxWidth: 1200, maxBytes: MAX_UPLOAD_BYTES });
      if (prepared.size > MAX_UPLOAD_BYTES) {
        toast.error("Profile photo must be under 2 MB.");
        return;
      }
      setProfilePhotoFile(prepared);
      setProfilePhotoPreview(URL.createObjectURL(prepared));
    } catch {
      toast.error("Couldn't process that image. Please try a different JPG or PNG.");
    }
  };

  const handleCoverSelect = async (file: File | null) => {
    if (!file) return;
    try {
      // Any size/shape is fine. Only shrink if over 2 MB; the server resizes and crops to the banner.
      const { file: prepared } = await prepareImageForUpload(file, { maxBytes: COVER_MAX_BYTES });
      if (prepared.size > MAX_UPLOAD_BYTES) {
        toast.error("Cover photo must be under 2 MB.");
        return;
      }
      setCoverPhotoFile(prepared);
      setCoverPhotoPreview(URL.createObjectURL(prepared));
    } catch {
      toast.error("Couldn't process that image. Please try a different JPG or PNG.");
    }
  };

  const handleDiscard = () => {
    if (initialBusiness) {
      setIsFreelancer(initialBusiness.isFreelancer);
      setIsStudioOwner(initialBusiness.isStudioOwner);
      setBusinessName(initialBusiness.businessName);
      setLocation(initialBusiness.location);
      setYearsActive(initialBusiness.yearsActive);
      setTeamSize(initialBusiness.teamSize);
      setFreelanceYears(initialBusiness.freelanceYears);
      setServices(initialBusiness.services);
      setOtherServices(initialBusiness.otherServices);
      setCoverageArea(initialBusiness.coverageArea);
      setShootingTypes(initialBusiness.shootingTypes);
      setPriceMin(initialBusiness.priceMin);
      setPriceMax(initialBusiness.priceMax);
    }
    if (initialProfile) {
      setBio(initialProfile.bio);
      setStyles(initialProfile.styles);
      setFacebook(initialProfile.facebook);
      setInstagram(initialProfile.instagram);
      setWebsite(initialProfile.website);
    }
    if (initialTravelFees) setTravelFees(initialTravelFees);
    if (initialGcash) {
      setGcashAccountName(initialGcash.name);
      setGcashAccountNumber(initialGcash.number);
    }
    setProfilePhotoFile(null);
    setProfilePhotoPreview(null);
    setCoverPhotoFile(null);
    setCoverPhotoPreview(null);
    setGcashQrFile(null);
    setGcashQrPreview(null);
    setSaveError(null);
    setGcashErrors({});
    setFieldErrors({});
  };

  const handleSaveAll = async () => {
    setSaveError(null);
    const fail = (msg: string) => {
      toast.error(msg);
      setSaveError(msg);
    };

    const errs: Record<string, string> = {};
    if (businessDirty) {
      if (!isFreelancer && !isStudioOwner) errs.businessType = "Select at least one: Freelance Photographer or Studio Owner.";
      if (!businessName.trim()) errs.businessName = "Business name is required.";
      if (!location.trim()) errs.location = "Base location is required.";
      if (!yearsActive) errs.yearsActive = "Years active is required.";
      if (isStudioOwner && !teamSize) errs.teamSize = "Number of team members is required.";
      if (isFreelancer && isStudioOwner && !freelanceYears) errs.freelanceYears = "Years of freelance experience is required.";
      if (services.length === 0) errs.services = "Select at least one service you offer.";
      if (!coverageArea) errs.coverageArea = "Select a coverage area.";
      if (shootingTypes.length === 0) errs.shootingTypes = "Select at least one shooting type.";
    }
    if (profileDirty) {
      if (bio.trim().length < 20) errs.bio = "Bio must be at least 20 characters.";
      if (styles.length === 0) errs.styles = "Select or add at least one photography style.";
      if (!facebook.trim() && !instagram.trim() && !website.trim()) errs.social = "At least one social link (Facebook, Instagram, or Website) is required.";
    }
    setFieldErrors(errs);
    const firstKey = Object.keys(errs)[0];
    if (firstKey) {
      fail(errs[firstKey]);
      setTimeout(() => document.querySelector("[data-invalid='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
      return;
    }

    if (businessDirty) {
      if (!isFreelancer && !isStudioOwner) {
        fail("Select at least one: Freelance Photographer or Studio Owner.");
        return;
      }
      if (!businessName.trim() || !location.trim() || !yearsActive) {
        fail("Business name, location, and years active are required.");
        return;
      }
      if (isStudioOwner && !teamSize) {
        fail("Number of team members is required.");
        return;
      }
      if (isFreelancer && isStudioOwner && !freelanceYears) {
        fail("Years of freelance experience is required.");
        return;
      }
      if (services.length === 0) {
        fail("Select at least one service you offer.");
        return;
      }
      if (!coverageArea) {
        fail("Select a coverage area.");
        return;
      }
      if (shootingTypes.length === 0) {
        fail("Select at least one shooting type.");
        return;
      }

    }
    if (profileDirty) {
      if (bio.trim().length < 20) {
        fail("Bio must be at least 20 characters.");
        return;
      }
      if (styles.length === 0) {
        fail("Select or add at least one photography style.");
        return;
      }
      if (!facebook.trim() && !instagram.trim() && !website.trim()) {
        fail("At least one social link (Facebook, Instagram, or Website) is required.");
        return;
      }
    }
    if (hasFeeErrors) {
      fail("Please fix the transportation fee fields marked in red.");
      return;
    }

    setIsSaving(true);
    const failures: string[] = [];

    if (businessDirty) {
      try {
        const updated = await photographerApplicationService.update({
          is_freelancer: isFreelancer,
          is_studio_owner: isStudioOwner,
          business_name: businessName.trim(),
          location: location.trim(),
          years_active: Number(yearsActive),
          team_size: isStudioOwner ? Number(teamSize) : undefined,
          freelance_years_experience: isFreelancer && isStudioOwner ? Number(freelanceYears) : null,
          services,
          other_services: otherServices.trim() || null,
          coverage_area: AREA_COVERAGE_MAP[coverageArea],
          shooting_types: shootingTypes.map((s) => SHOOTING_TYPE_MAP[s]).filter(Boolean),
        });
        setApplication(updated);
        setInitialBusiness({ isFreelancer, isStudioOwner, businessName, location, yearsActive, teamSize, freelanceYears, services, otherServices, coverageArea, shootingTypes, priceMin, priceMax });
      } catch (err) {
        const msg = getApiErrorMessage(err, "Failed to save business details.");
        toast.error(msg);
        failures.push(msg);
      }
    }

    if (feesDirty && failures.length === 0) {
      try {
        const fees = Object.fromEntries(zonesForCoverage(coverageArea).map((z) => [z.zone, Number(travelFees[z.zone] || 0)]));
        await api.put("/photographer/travel-fees", { fees });
        setInitialTravelFees({ ...travelFees });
      } catch (err) {
        const msg = getApiErrorMessage(err, "Failed to save transportation fees.");
        toast.error(msg);
        failures.push(msg);
      }
    }

    if (profileDirty) {
      try {
        const toUrl = (v: string) => {
          const t = v.trim();
          if (!t) return "";
          if (/^https?:\/\//i.test(t)) return t;
          return `https://${t.replace(/^@/, "")}`;
        };
        const normalizedInstagram = instagram.trim() && !/^https?:\/\//i.test(instagram.trim())
          ? `https://instagram.com/${instagram.trim().replace(/^@/, "")}`
          : instagram.trim();

        const payload = {
          bio: bio.trim(), style: styles,
          facebook: toUrl(facebook), instagram: normalizedInstagram, website: toUrl(website),
          profilePhoto: profilePhotoFile, coverPhoto: coverPhotoFile,
        };
        const updated = profileExists
          ? await photographerProfileService.update(payload)
          : await photographerProfileService.create(payload);

        setProfileExists(true);
        setProfilePhotoUrl(updated.profilePhotoUrl);
        setCoverPhotoUrl(updated.coverPhotoUrl);
        setProfilePhotoFile(null);
        setCoverPhotoFile(null);
        setProfilePhotoPreview(null);
        setCoverPhotoPreview(null);
        setInitialProfile({ bio: bio.trim(), styles, facebook, instagram, website });
        refreshProfilePhoto(updated.profilePhotoUrl);
      } catch (err) {
        const msg = getApiErrorMessage(err, "Failed to save profile.");
        toast.error(msg);
        failures.push(msg);
      }
    }

        if (gcashDirty) {
      const nameTrim = gcashAccountName.trim();
      const nextErrors: { name?: string; number?: string } = {};
      if (gcashAccountNumber && !nameTrim) {
        nextErrors.name = "GCash account name is required.";
      }
      if (nameTrim && !gcashAccountNumber) {
        nextErrors.number = "GCash account number is required.";
      }
      if (gcashAccountNumber && !/^09\d{9}$/.test(gcashAccountNumber)) {
        nextErrors.number = "Enter a valid PH mobile number: 11 digits starting with 09 (e.g. 09171234567).";
      }
      setGcashErrors(nextErrors);

      if (nextErrors.name || nextErrors.number) {
        const msg = nextErrors.name ?? nextErrors.number ?? "Please fix the GCash fields.";
        toast.error(msg);
        failures.push(msg);
      } else {
        try {
          const formData = new FormData();
          formData.append("gcash_account_name", nameTrim);
          formData.append("gcash_account_number", gcashAccountNumber);
          if (gcashQrFile) formData.append("gcash_qr_code", gcashQrFile);
          const res = await api.post("/photographer/payment-config", formData, {
            headers: { "Content-Type": "multipart/form-data" },
          });
          const config = res.data?.data ?? res.data;
          setGcashQrUrl(config.gcash_qr_url ?? null);
          setGcashQrFile(null);
          setGcashQrPreview(null);
          setGcashAccountName(nameTrim);
          setInitialGcash({ name: nameTrim, number: gcashAccountNumber });
        } catch (err: any) {
          const apiErrors = err?.response?.data?.errors;
          if (apiErrors?.gcash_account_name || apiErrors?.gcash_account_number) {
            setGcashErrors({
              name: apiErrors.gcash_account_name?.[0],
              number: apiErrors.gcash_account_number?.[0],
            });
          }
          const msg = getApiErrorMessage(err, "Failed to save payment settings.");
          toast.error(msg);
          failures.push(msg);
        }
      }
    }

    setIsSaving(false);
    queryClient.invalidateQueries({ queryKey: ["photographer-completeness"] });
    if (failures.length > 0) {
      setSaveError(failures.join(" "));
    } else {
      toast.success("Changes saved.");
    }
  };

  const handleViewDocument = async (type: "government_id" | "selfie_with_id" | "business_permit", title: string) => {
    try {
      const url = await photographerApplicationService.downloadDocument(type);
      setDocModal({ title, url });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not load that document."));
    }
  };

  const closeDocModal = () => {
    if (docModal) URL.revokeObjectURL(docModal.url);
    setDocModal(null);
  };

  const handleDeactivate = async () => {
    setIsDeactivating(true);
    try {
      await api.post("/photographer/deactivate", { confirmation: deactivateInput, password: deactivatePassword });
      setShowDeactivateConfirm(false);
      setDeactivateInput("");
      setDeactivatePassword("");
      toast.success("Your account has been deactivated.");
      await logout(); // clears the session; the route guard then sends them to /login
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to deactivate account."));
    } finally {
      setIsDeactivating(false);
    }
  };

  const handlePasswordConfirm = async () => {
    if (!currentPassword) {
      toast.error("Please enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    try {
      await api.post("/photographer/change-password", {
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });
      toast.success("Password updated successfully!");
      setShowPasswordModal(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update password."));
    }
  };

  // ---- Change email / phone (same flow as the client profile) ----
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailForm, setEmailForm] = useState({ email: "", password: "" });
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneForm, setPhoneForm] = useState({ phone: "", password: "" });
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneShown, setPhoneShown] = useState<string | null>(null);

  const requestEmailChange = async () => {
    if (!emailForm.email.trim()) return setEmailError("Enter your new email address.");
    if (!emailForm.password) return setEmailError("Enter your current password to continue.");
    setEmailBusy(true);
    setEmailError(null);
    try {
      const res = await api.post("/photographer/change-email", {
        email: emailForm.email.trim(),
        current_password: emailForm.password,
      });
      setPendingEmail(res.data?.data?.pending_email ?? emailForm.email.trim());
      toast.success("Verification link sent. Your current email stays active until you verify the new one.");
      setShowEmailModal(false);
      setEmailForm({ email: "", password: "" });
    } catch (err) {
      setEmailError(getApiErrorMessage(err, "Could not start the email change."));
    } finally {
      setEmailBusy(false);
    }
  };

  const resendEmailChange = async () => {
    try {
      await api.post("/photographer/change-email/resend");
      toast.success(`Verification link re-sent to ${pendingEmail}.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not resend the verification email."));
    }
  };

  const cancelEmailChange = async () => {
    try {
      await api.post("/photographer/change-email/cancel");
      setPendingEmail(null);
      toast.success("Email change cancelled.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not cancel the email change."));
    }
  };

  const changePhone = async () => {
    if (!phoneForm.phone.trim()) return setPhoneError("Enter your new mobile number.");
    if (!phoneForm.password) return setPhoneError("Enter your current password to continue.");
    setPhoneBusy(true);
    setPhoneError(null);
    try {
      const res = await api.post("/photographer/change-contact-number", {
        phone_number: phoneForm.phone.trim(),
        current_password: phoneForm.password,
      });
      setPhoneShown(res.data?.data?.phone_number ?? phoneForm.phone.trim());
      toast.success("Contact number updated successfully!");
      setShowPhoneModal(false);
      setPhoneForm({ phone: "", password: "" });
    } catch (err) {
      setPhoneError(getApiErrorMessage(err, "Could not update your contact number."));
    } finally {
      setPhoneBusy(false);
    }
  };

  // Deep links from the profile checklist modal (e.g. /studio/settings#gcash).
  useEffect(() => {
    if (isLoading) return;
    const id = window.location.hash.replace("#", "");
    if (!id) return;
    const t = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
    return () => window.clearTimeout(t);
  }, [isLoading]);

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="max-w-4xl mx-auto py-16 text-center text-sm text-muted-foreground">
          Loading settings…
        </div>
      </DashboardLayout>
    );
  }

  if (loadError) {
    return (
      <DashboardLayout>
        <div className="max-w-4xl mx-auto py-16 text-center text-sm text-destructive">
          {loadError}
        </div>
      </DashboardLayout>
    );
  }

  const statusInfo = STATUS_LABEL[application?.status ?? "draft"];

  const errCls = (k: string) => (fieldErrors[k] ? "border-destructive focus-visible:ring-destructive" : "");
  const clearErr = (k: string) => setFieldErrors((p) => (p[k] ? { ...p, [k]: "" } : p));
  const errMsg = (k: string) =>
    fieldErrors[k] ? <p data-invalid="true" className="text-xs text-destructive">{fieldErrors[k]}</p> : null;

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-up pb-24 relative">

        <div className="bg-card p-6 rounded-xl border border-border/50 card-shadow">
          <h1 className="text-2xl font-heading font-bold">Profile Settings</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Manage your public profile, coverage, rates, payments, and account security.
          </p>
        </div>

        {/* 1. PUBLIC PROFILE & BRANDING */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 overflow-hidden">
          <div className="bg-muted/30 px-6 py-4 border-b border-border/50 flex items-center gap-2">
            <Camera className="w-5 h-5 text-primary" />
            <h3 className="font-heading font-semibold">Public Profile & Branding</h3>
          </div>
          <div className="p-6 space-y-6">

            <div className="flex flex-col sm:flex-row gap-6 items-start">
              <div id="profile-photo" className="space-y-2 scroll-mt-24">
                <Label>Profile Avatar</Label>
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center text-primary border-2 border-primary/20 overflow-hidden">
                    {(profilePhotoPreview || profilePhotoUrl) ? (
                      <img src={profilePhotoPreview ?? profilePhotoUrl ?? ""} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <Camera className="w-7 h-7" />
                    )}
                  </div>
                  <label htmlFor="avatar-input">
                    <Button variant="outline" size="sm" asChild>
                      <span>Upload Avatar</span>
                    </Button>
                  </label>
                  <input id="avatar-input" type="file" accept="image/png, image/jpeg" className="hidden"
                    onChange={(e) => handleAvatarSelect(e.target.files?.[0] ?? null)} />
                </div>
              </div>

              <div id="cover-photo" className="space-y-2 flex-1 w-full scroll-mt-24">
                <Label>Cover Banner</Label>
                <p className="text-[11px] text-muted-foreground -mt-1">
                  Any photo works, max 2 MB. We automatically resize and crop it to a wide banner (4:1), so keep your subject near the center.
                </p>
                <label htmlFor="cover-input"
                  className="aspect-[4/1] w-full rounded-xl bg-muted border-2 border-dashed border-border flex items-center justify-center hover:bg-muted/80 transition-colors cursor-pointer overflow-hidden">
                  {(coverPhotoPreview || coverPhotoUrl) ? (
                    <img src={coverPhotoPreview ?? coverPhotoUrl ?? ""} alt="Cover" className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-center flex flex-col items-center">
                      <ImageIcon className="w-5 h-5 text-muted-foreground mb-1" />
                      <span className="text-xs text-muted-foreground font-medium">Click to upload banner photo</span>
                    </div>
                  )}
                </label>
                <input id="cover-input" type="file" accept="image/png, image/jpeg" className="hidden"
                  onChange={(e) => { handleCoverSelect(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div id="account-email" className="space-y-2 scroll-mt-24">
                <div className="flex items-center justify-between gap-2">
                  <Label>Account Email</Label>
                  <EmailVerifiedBadge verified={user?.emailVerified} />
                </div>
                <div className="flex gap-2">
                  <Input value={user?.email ?? ""} disabled className="bg-muted/50 cursor-not-allowed" />
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowEmailModal(true)}>Change</Button>
                </div>
                {pendingEmail && (
                  <div className="text-[11px] rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900/50 px-2 py-1.5 space-y-1">
                    <p>Waiting for verification: <strong>{pendingEmail}</strong>. Your current email stays active until you verify it.</p>
                    <div className="flex gap-3">
                      <button type="button" className="underline" onClick={resendEmailChange}>Resend link</button>
                      <button type="button" className="underline" onClick={cancelEmailChange}>Cancel change</button>
                    </div>
                  </div>
                )}
                {user?.emailVerified === false && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Check your inbox (or spam) for the verification link.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Public Contact Phone</Label>
                <div className="flex gap-2">
                  <Input value={phoneShown ?? user?.phoneNumber ?? ""} disabled className="bg-muted/50 cursor-not-allowed" />
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowPhoneModal(true)}>Change</Button>
                </div>
              </div>
            </div>

            <div id="bio" className="space-y-2 scroll-mt-24">
              <Label>Brand Bio / About Us <span className="text-xs text-muted-foreground font-normal">(min. 20 characters)</span></Label>
              <Textarea rows={3} value={bio} onChange={(e) => { setBio(e.target.value); clearErr("bio"); }} className={errCls("bio")} aria-invalid={!!fieldErrors.bio} />
              {errMsg("bio")}
            </div>

            <div id="styles" className="space-y-2 scroll-mt-24">
              <Label>Photography Aesthetic Styles <span className="text-xs text-muted-foreground font-normal">({styles.length}/{MAX_STYLES} selected)</span></Label>
              {errMsg("styles")}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PHOTOGRAPHY_STYLES.map((style) => (
                  <label key={style} className="flex items-center gap-2 p-2.5 rounded-lg border border-border/60 bg-muted/20 cursor-pointer hover:bg-muted/50 text-xs font-medium">
                    <input type="checkbox" checked={styles.includes(style)} onChange={() => { toggleStyle(style); clearErr("styles"); }} disabled={!styles.includes(style) && styles.length >= MAX_STYLES}
                      className="rounded border-input text-primary focus:ring-primary h-4 w-4" />
                    {style}
                  </label>
                ))}
              </div>

              {styles.filter((s) => !PHOTOGRAPHY_STYLES.includes(s)).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {styles.filter((s) => !PHOTOGRAPHY_STYLES.includes(s)).map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium">
                      {s}
                      <button type="button" onClick={() => removeStyle(s)} className="hover:text-destructive">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <Input
                  value={customStyleInput}
                  onChange={(e) => setCustomStyleInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddCustomStyle(); } }}
                  placeholder="Add your own style (e.g. Editorial Noir)"
                  className="text-sm"
                />
                <Button type="button" variant="outline" size="sm" onClick={handleAddCustomStyle} className="gap-1 shrink-0">
                  <Plus className="w-3.5 h-3.5" /> Add
                </Button>
              </div>
            </div>

            <div id="social-links" className="pt-4 border-t border-border/50 space-y-2 scroll-mt-24">
              <Label className="flex items-center gap-1.5"><Link2 className="w-4 h-4 text-primary" /> Social & Web Links <span className="text-xs text-muted-foreground font-normal">(At least 1 link required)</span></Label>
              {errMsg("social")}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Input placeholder="facebook.com/yourpage" value={facebook} onChange={(e) => { setFacebook(e.target.value); clearErr("social"); }} className={errCls("social")} />
                <Input placeholder="@yourhandle or instagram.com/yourhandle" value={instagram} onChange={(e) => { setInstagram(e.target.value); clearErr("social"); }} className={errCls("social")} />
                <Input placeholder="yourdomain.com" value={website} onChange={(e) => { setWebsite(e.target.value); clearErr("social"); }} className={errCls("social")} />
              </div>
            </div>
          </div>
        </section>

        {/* 2. BUSINESS DETAILS, COVERAGE & SHOOTING TYPES */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 overflow-hidden">
          <div className="bg-muted/30 px-6 py-4 border-b border-border/50 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-primary" />
            <h3 className="font-heading font-semibold">Business Operations & Coverage</h3>
          </div>
          <div className="p-6 space-y-6">
            <div className="space-y-2">
              <Label>Business Type <span className="text-xs text-muted-foreground font-normal">(select all that apply)</span></Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-border/60 bg-muted/20 cursor-pointer hover:bg-muted/50 text-sm">
                  <input type="checkbox" checked={isFreelancer} onChange={(e) => setIsFreelancer(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary h-4 w-4" />
                  Freelance Photographer
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-border/60 bg-muted/20 cursor-pointer hover:bg-muted/50 text-sm">
                  <input type="checkbox" checked={isStudioOwner} onChange={(e) => setIsStudioOwner(e.target.checked)}
                    className="rounded border-input text-primary focus:ring-primary h-4 w-4" />
                  Studio Owner
                </label>
              </div>
              {errMsg("businessType")}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{isStudioOwner ? "Studio Name" : "Photographer Brand Name"}</Label>
                <Input value={businessName} onChange={(e) => { setBusinessName(e.target.value); clearErr("businessName"); }} className={errCls("businessName")} aria-invalid={!!fieldErrors.businessName} />
                {errMsg("businessName")}
              </div>
              <div className="space-y-2">
                <Label>Base Location / City</Label>
                <Input value={location} onChange={(e) => { setLocation(e.target.value); clearErr("location"); }} className={errCls("location")} aria-invalid={!!fieldErrors.location} />
                {errMsg("location")}
              </div>
              <div className="space-y-2">
                <Label>{isStudioOwner ? "Years Operating" : "Years of Experience"}</Label>
                <Input type="number" value={yearsActive} onChange={(e) => { setYearsActive(e.target.value); clearErr("yearsActive"); }} className={errCls("yearsActive")} aria-invalid={!!fieldErrors.yearsActive} />
                {errMsg("yearsActive")}
              </div>
              {isStudioOwner && (
                <div className="space-y-2">
                  <Label>Number of Team Members</Label>
                  <Input type="number" min={1} max={500} value={teamSize} onChange={(e) => { setTeamSize(e.target.value); clearErr("teamSize"); }} className={errCls("teamSize")} aria-invalid={!!fieldErrors.teamSize} />
                  {errMsg("teamSize")}
                </div>
              )}
              {isFreelancer && isStudioOwner && (
                <div className="space-y-2">
                  <Label>Years of Freelance Experience</Label>
                  <Input type="number" min={0} max={80} value={freelanceYears} onChange={(e) => { setFreelanceYears(e.target.value); clearErr("freelanceYears"); }} className={errCls("freelanceYears")} aria-invalid={!!fieldErrors.freelanceYears} />
                  {errMsg("freelanceYears")}
                </div>
              )}

            </div>

            <div className="space-y-2 pt-2">
              <Label>Services Offered</Label>
              <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-xl border bg-muted/20 ${fieldErrors.services ? "border-destructive" : "border-border"}`}>
                {SERVICE_OPTIONS.map((s) => (
                  <label key={s} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/60 rounded-md p-1.5 transition-colors">
                    <input type="checkbox" checked={services.includes(s)} onChange={() => { toggleService(s); clearErr("services"); }}
                      className="rounded border-input text-primary focus:ring-primary h-4 w-4" />
                    {s}
                  </label>
                ))}
              </div>
              {errMsg("services")}
              <Input value={otherServices} onChange={(e) => setOtherServices(e.target.value)} placeholder="Others (comma-separated)" maxLength={200} />
            </div>

            <div className="space-y-2 pt-2">
              <Label className="flex items-center gap-1.5"><MapPin className="w-4 h-4 text-primary" /> Coverage Area</Label>
              {errMsg("coverageArea")}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {AREA_PRESETS.map((area) => (
                  <label key={area} className="flex items-center gap-2 p-2.5 rounded-lg border border-border/60 bg-muted/20 cursor-pointer hover:bg-muted/50 text-sm">
                    <input type="radio" name="coverageArea" checked={coverageArea === area} onChange={() => { setCoverageArea(area); clearErr("coverageArea"); }} className="text-primary focus:ring-primary" />
                    {area}
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <TravelFeesCard
              coverageArea={coverageArea}
              values={travelFees}
              errors={feeErrors}
              onChange={(zone, value) => setTravelFees((prev) => ({ ...prev, [zone]: value }))}
            />
              <Label className="flex items-center gap-1.5"><Layers className="w-4 h-4 text-primary" /> Shooting Types Supported</Label>
              {errMsg("shootingTypes")}
              <div className="flex flex-wrap gap-2">
                {SHOOTING_TYPES.map((type) => {
                  const active = shootingTypes.includes(type);
                  const isLocked = (type === "Indoor" || type === "Outdoor") && shootingTypes.includes(HYBRID);
                  return (
                    <button key={type} type="button" onClick={() => { toggleShootingType(type); clearErr("shootingTypes"); }} disabled={isLocked}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        active ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted"
                      } ${isLocked ? "opacity-70 cursor-not-allowed" : ""}`}>
                      {type}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                Note: Selecting 'Hybrid' automatically enables both Indoor and Outdoor coverage options.
              </p>
            </div>
          </div>
        </section>

        {/* 3. VERIFICATION DOCUMENTS */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 overflow-hidden">
          <div className="bg-muted/30 px-6 py-4 border-b border-border/50 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            <h3 className="font-heading font-semibold">Identity & Business Verification</h3>
          </div>
          <div className="p-6 flex flex-col md:flex-row gap-6 md:items-center justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Verification Status:</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase flex items-center gap-1 ${statusInfo.className}`}>
                  <Check className="w-3.5 h-3.5" /> {statusInfo.text}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">Your submitted documents are reviewed and approved by administrators.</p>
            </div>
          </div>
        </section>

        {/* 4. PAYMENT & GCASH QR */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 overflow-hidden">
          <div className="bg-muted/30 px-6 py-4 border-b border-border/50 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary" />
            <h3 className="font-heading font-semibold">Payment & GCash Account Details</h3>
          </div>
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div id="gcash" className="space-y-3 scroll-mt-24">
              <div className="space-y-2">
                <Label>GCash Account Name</Label>
                <Input
                  value={gcashAccountName}
                  onChange={(e) => {
                    setGcashAccountName(e.target.value);
                    setGcashErrors((p) => ({ ...p, name: undefined }));
                  }}
                  aria-invalid={!!gcashErrors.name}
                  className={gcashErrors.name ? "border-destructive" : ""}
                />
                {gcashErrors.name && <p className="text-xs text-destructive">{gcashErrors.name}</p>}
              </div>
              <div className="space-y-2">
                <Label>GCash Account Number</Label>
                <Input
                  inputMode="numeric"
                  value={gcashAccountNumber}
                  onChange={(e) => {
                    setGcashAccountNumber(e.target.value.replace(/[^0-9]/g, ""));
                    setGcashErrors((p) => ({ ...p, number: undefined }));
                  }}
                  placeholder="09XXXXXXXXX"
                  maxLength={11}
                  aria-invalid={!!gcashErrors.number}
                  className={gcashErrors.number ? "border-destructive" : ""}
                />
                {gcashErrors.number && <p className="text-xs text-destructive">{gcashErrors.number}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <Label>GCash QR Code</Label>
              <div className="flex items-center gap-4">
                <div className="w-28 h-28 bg-muted border border-border rounded-lg flex flex-col items-center justify-center overflow-hidden relative">
                  {gcashQrPreview || gcashQrUrl ? (
                    <img src={gcashQrPreview ?? gcashQrUrl ?? ""} alt="GCash QR" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <QrCode className="w-8 h-8 text-muted-foreground/70 mb-1" />
                      <span className="text-[10px] text-muted-foreground font-semibold">No QR yet</span>
                    </>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="gcash-qr-input">
                    <Button variant="outline" size="sm" className="gap-1.5" asChild>
                      <span><Upload className="w-3.5 h-3.5" /> {gcashQrUrl ? "Replace QR" : "Upload QR"}</span>
                    </Button>
                  </label>
                  <input id="gcash-qr-input" type="file" accept="image/png, image/jpeg" className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 2 * 1024 * 1024) { toast.error("QR image must be under 2MB."); return; }
                      setGcashQrFile(file);
                      setGcashQrPreview(URL.createObjectURL(file));
                    }} />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. SECURITY & ACCOUNT */}
        <section className="bg-card rounded-xl card-shadow border border-border/50 overflow-hidden">
          <div className="bg-muted/30 px-6 py-4 border-b border-border/50 flex items-center gap-2">
            <Lock className="w-5 h-5 text-primary" />
            <h3 className="font-heading font-semibold">Security & Account</h3>
          </div>
          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-semibold">Password Management</p>
              <p className="text-[11px] text-muted-foreground mb-3">Update the password used to sign in to your account.</p>
              <Button variant="outline" size="sm" onClick={() => setShowPasswordModal(true)}>
                <Key className="w-3.5 h-3.5 mr-1.5" /> Change Password
              </Button>
            </div>

            <div>
              <p className="text-xs font-semibold text-destructive">Danger Zone</p>
              <p className="text-[11px] text-muted-foreground mb-3">
                Temporarily disable your account. You can reactivate it by logging in again or contacting support.
              </p>
              <Button variant="destructive" size="sm" onClick={() => { setDeactivateInput(""); setDeactivatePassword(""); setShowDeactivateConfirm(true); }}>
                Deactivate Account
              </Button>
            </div>
          </div>
        </section>
      </div>

      {showEmailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="bg-card border border-border/50 rounded-xl shadow-lg max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">Change email address</h3>
            <p className="text-sm text-muted-foreground">We'll send a link to the new address. Your current email stays active until you open it.</p>
            {emailError && <p className="text-xs text-destructive">{emailError}</p>}
            <div className="space-y-2">
              <Label>New email</Label>
              <Input type="email" value={emailForm.email} onChange={(e) => setEmailForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Current password</Label>
              <Input type="password" autoComplete="current-password" value={emailForm.password} onChange={(e) => setEmailForm((f) => ({ ...f, password: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={emailBusy} onClick={() => { setShowEmailModal(false); setEmailError(null); }}>Cancel</Button>
              <Button size="sm" disabled={emailBusy} onClick={requestEmailChange}>{emailBusy ? "Sending…" : "Send verification link"}</Button>
            </div>
          </div>
        </div>
      )}

      {showPhoneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="bg-card border border-border/50 rounded-xl shadow-lg max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">Change contact number</h3>
            {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
            <div className="space-y-2">
              <Label>New mobile number</Label>
              <Input inputMode="numeric" placeholder="09XXXXXXXXX" value={phoneForm.phone} onChange={(e) => setPhoneForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Current password</Label>
              <Input type="password" autoComplete="current-password" value={phoneForm.password} onChange={(e) => setPhoneForm((f) => ({ ...f, password: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={phoneBusy} onClick={() => { setShowPhoneModal(false); setPhoneError(null); }}>Cancel</Button>
              <Button size="sm" disabled={phoneBusy} onClick={changePhone}>{phoneBusy ? "Saving…" : "Save number"}</Button>
            </div>
          </div>
        </div>
      )}

      {/* STICKY ACTION BAR — same pattern as ClientProfile.tsx */}
      {isDirty && (
        <div className="fixed bottom-0 left-0 right-0 bg-background/90 backdrop-blur-md border-t border-border p-4 z-40 animate-in slide-in-from-bottom-5 shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
          <div className="max-w-4xl mx-auto space-y-3">
            {saveError && (
              <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-md px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium hidden sm:block">You have unsaved settings changes.</p>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <Button variant="outline" size="sm" onClick={handleDiscard} disabled={isSaving}>Discard</Button>
                <Button size="sm" onClick={handleSaveAll} disabled={isSaving}>
                  {isSaving ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showDeactivateConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-card w-full max-w-md rounded-xl shadow-2xl border border-destructive/30 p-6 space-y-4">
            <div className="flex items-center gap-3 text-destructive">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-base font-heading font-bold">Deactivate Account</h3>
            </div>
            {deactivateCooldownActive && (
              <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-md px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  You recently reactivated your account. You can deactivate it again in{" "}
                  <strong>{deactivateDaysLeft} day{deactivateDaysLeft === 1 ? "" : "s"}</strong>{" "}
                  (on {deactivateAvailableLabel}).
                </span>
              </div>
            )}
            <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
              <li>Your profile will be hidden.</li>
              <li>You won't receive new bookings.</li>
              <li>Your booking history and payments will be preserved.</li>
              <li>You can reactivate your account by contacting support or logging in again.</li>
            </ul>
            <div className="space-y-2">
              <Label className="text-xs">
                To proceed, type <strong className="text-foreground">DEACTIVATE</strong> below:
              </Label>
              <Input value={deactivateInput} onChange={(e) => setDeactivateInput(e.target.value)} placeholder="DEACTIVATE"
                className="border-destructive/40 focus-visible:ring-destructive text-sm" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Enter your password to confirm:</Label>
              <Input type="password" value={deactivatePassword} onChange={(e) => setDeactivatePassword(e.target.value)}
                autoComplete="current-password" className="border-destructive/40 focus-visible:ring-destructive text-sm" />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" size="sm" disabled={isDeactivating} onClick={() => { setShowDeactivateConfirm(false); setDeactivateInput(""); setDeactivatePassword(""); }}>Cancel</Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDeactivate}
                disabled={isDeactivating || deactivateCooldownActive || deactivateInput !== "DEACTIVATE" || !deactivatePassword}
              >
                {isDeactivating ? "Deactivating account..." : "Confirm Deactivation"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {docModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-card w-full max-w-md rounded-xl shadow-2xl border border-border/50 flex flex-col overflow-hidden max-h-[80vh]">
            <div className="px-5 py-3 border-b border-border/50 flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-heading font-bold">{docModal.title}</h3>
              </div>
              <button onClick={closeDocModal} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex-1 bg-muted/10 flex items-center justify-center overflow-auto">
              <img src={docModal.url} alt={docModal.title} className="max-w-full max-h-full object-contain" />
            </div>
            <div className="px-5 py-3 border-t border-border/50 flex justify-end bg-card">
              <Button size="sm" onClick={closeDocModal}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-card w-full max-w-sm rounded-xl shadow-2xl border border-border/50 p-6 space-y-4">
            <div className="flex items-center gap-2 text-primary">
              <Key className="w-5 h-5" />
              <h3 className="text-base font-heading font-bold">Change Password</h3>
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Current Password</Label>
                <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">New Password (Min 8 chars)</Label>
                <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Confirm New Password</Label>
                <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" size="sm" onClick={() => {
                setShowPasswordModal(false); setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
              }}>Cancel</Button>
              <Button size="sm" onClick={handlePasswordConfirm}>Update Password</Button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}