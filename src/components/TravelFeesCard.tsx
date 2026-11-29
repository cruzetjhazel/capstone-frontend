import { Car } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const TRAVEL_ZONES = [
  { zone: "bulan", label: "Bulan", hint: "" },
  { zone: "nearby", label: "Nearby towns", hint: "Irosin, Juban, Casiguran, Barcelona, Matnog" },
  { zone: "rest_of_sorsogon", label: "Rest of Sorsogon", hint: "" },
  { zone: "other_bicol", label: "Other Bicol provinces", hint: "" },
  { zone: "outside_bicol", label: "Outside Bicol", hint: "" },
];

// How many zones each coverage choice includes (same order as the server).
const ZONE_COUNT: Record<string, number> = {
  "Bulan Only": 1,
  "Bulan and Nearby Municipalities": 2,
  "Anywhere in Sorsogon": 3,
  "Travel Outside Sorsogon": 4,
  "Travel Outside Bicol": 5,
};

export const zonesForCoverage = (coverage: string) => TRAVEL_ZONES.slice(0, ZONE_COUNT[coverage] ?? 0);

// Empty is fine (no fee). Returns a short message when the amount is not valid.
export const feeError = (raw: string): string => {
  const v = raw.trim();
  if (v === "") return "";
  const n = Number(v);
  if (!Number.isFinite(n)) return "Enter a valid amount.";
  if (n < 0) return "Enter 0 or more.";
  if (n > 99999.99) return "Maximum is ₱99,999.99.";
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return "Use up to 2 decimals.";
  return "";
};

export default function TravelFeesCard({
  coverageArea, values, errors, onChange,
}: {
  coverageArea: string;
  values: Record<string, string>;
  errors: Record<string, string>;
  onChange: (zone: string, value: string) => void;
}) {
  const zones = zonesForCoverage(coverageArea);
  if (zones.length === 0) return null;

  return (
    <div className="space-y-3 pt-2">
      <Label className="flex items-center gap-1.5"><Car className="w-4 h-4 text-primary" /> Transportation Fee</Label>
      <p className="text-xs text-muted-foreground">
        Extra charge for shoots outside your studio, based on where the shoot is. Clients see it before they book.
        Leave a box empty if you don't charge for that area.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {zones.map((z) => {
          const error = errors[z.zone];
          return (
            <div key={z.zone} className="space-y-1">
              <Label className="text-xs">{z.label}</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₱</span>
                <Input
                  type="number" min={0} inputMode="decimal" placeholder="0"
                  aria-invalid={!!error}
                  className={`h-9 text-sm pl-7 ${error ? "border-destructive focus-visible:ring-destructive" : ""}`}
                  value={values[z.zone] ?? ""}
                  onChange={(e) => onChange(z.zone, e.target.value)}
                />
              </div>
              {error
                ? <p className="text-[11px] text-destructive">{error}</p>
                : z.hint && <p className="text-[11px] text-muted-foreground">{z.hint}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}