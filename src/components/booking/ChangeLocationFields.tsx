import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { locationService, type Province, type CityMunicipality, type Barangay } from "@/services/locationService";
import { provinceAllowed, cityAllowed, coverageNote } from "@/data/coverage";

// Venue fields for "Request change". Same rules as the booking wizard: only the provinces and
// cities the photographer actually covers (their "Areas Covered") can be picked.

export type ChangeLoc = { provinceId: number | null; cityId: number | null; barangayId: number | null };
export const emptyChangeLoc: ChangeLoc = { provinceId: null, cityId: null, barangayId: null };

const FIELD = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50";

type Props = {
  coverage: any;                 // photographer.coverageArea
  locationType: string;          // booking's location type, normalised: studio | client_location | outdoor_location | other | outside_bicol
  currentLocation?: string;      // shown as the placeholder
  address: string;
  onAddress: (v: string) => void;
  loc: ChangeLoc;
  onLoc: (v: ChangeLoc) => void;
};

export default function ChangeLocationFields({ coverage, locationType, currentLocation, address, onAddress, loc, onLoc }: Props) {
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [cities, setCities] = useState<CityMunicipality[]>([]);
  const [barangays, setBarangays] = useState<Barangay[]>([]);

  // Everything except Studio and Outside Bicol uses the province / city / barangay dropdowns (same as the booking wizard).
  const needsPsgc = locationType !== "studio" && locationType !== "outside_bicol";

  useEffect(() => {
    if (!needsPsgc) return;
    locationService.getProvinces().then(setProvinces).catch(() => setProvinces([]));
  }, [needsPsgc]);

  useEffect(() => {
    setCities([]);
    if (loc.provinceId == null) return;
    locationService.getCitiesMunicipalities(loc.provinceId).then(setCities).catch(() => setCities([]));
  }, [loc.provinceId]);

  useEffect(() => {
    setBarangays([]);
    if (loc.cityId == null) return;
    locationService.getBarangays(loc.cityId).then(setBarangays).catch(() => setBarangays([]));
  }, [loc.cityId]);

  const allowedProvinces = provinces.filter((pv) => provinceAllowed(coverage, pv.name));
  const allowedCities = cities.filter((c) => cityAllowed(coverage, c.name));
  const note = coverageNote(coverage);

  if (locationType === "studio") {
    return (
      <p className="col-span-2 text-[11px] text-muted-foreground flex items-start gap-1.5 rounded-lg bg-muted/50 px-3 py-2">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" /> This session is at the photographer's studio, so there is no venue to change.
      </p>
    );
  }

  const addressInput = (
    <input
      value={address} onChange={(e) => onAddress(e.target.value)}
      placeholder={currentLocation || (locationType === "outside_bicol" ? "Full address" : "Street, building, venue name")}
      className={FIELD}
    />
  );

  if (!needsPsgc) {
    return (
      <div className="col-span-2 space-y-1.5">
        <label className="text-xs font-semibold">{locationType === "outside_bicol" ? "Full address" : "Venue / event address"}</label>
        {addressInput}
        {note && locationType !== "outside_bicol" && (
          <p className="text-[11px] text-muted-foreground flex items-start gap-1.5"><Info className="w-3 h-3 mt-0.5 shrink-0" /> {note}</p>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold">Province</label>
        <select
          value={loc.provinceId ?? ""} className={FIELD}
          onChange={(e) => onLoc({ provinceId: e.target.value ? Number(e.target.value) : null, cityId: null, barangayId: null })}
        >
          <option value="">Keep current</option>
          {allowedProvinces.map((pv) => <option key={pv.id} value={pv.id}>{pv.name}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold">City / Municipality</label>
        <select
          value={loc.cityId ?? ""} disabled={!loc.provinceId} className={FIELD}
          onChange={(e) => onLoc({ ...loc, cityId: e.target.value ? Number(e.target.value) : null, barangayId: null })}
        >
          <option value="">Select…</option>
          {allowedCities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold">Barangay</label>
        <select
          value={loc.barangayId ?? ""} disabled={!loc.cityId} className={FIELD}
          onChange={(e) => onLoc({ ...loc, barangayId: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Select…</option>
          {barangays.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold">Specific address / venue</label>
        {addressInput}
      </div>
      {note && (
        <p className="col-span-2 text-[11px] text-muted-foreground flex items-start gap-1.5">
          <Info className="w-3 h-3 mt-0.5 shrink-0" /> {note}
        </p>
      )}
    </>
  );
}
