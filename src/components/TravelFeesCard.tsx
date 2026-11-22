import { useEffect, useState } from "react";
import { Car, Loader2, Save } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api, { getApiErrorMessage } from "@/lib/api";

type Zone = { zone: string; label: string; amount: number };

// Fixed travel-and-meals fee per area the photographer covers. Saved separately from the business details.
export default function TravelFeesCard({ coverageArea }: { coverageArea: string }) {
  const [zones, setZones] = useState<Zone[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Reload when the saved coverage area changes, so only zones you actually cover are shown.
  useEffect(() => {
    setLoading(true);
    api.get("/photographer/travel-fees")
      .then((res) => {
        const list: Zone[] = res.data?.data ?? res.data ?? [];
        setZones(list);
        setValues(Object.fromEntries(list.map((z) => [z.zone, z.amount ? String(z.amount) : ""])));
      })
      .catch((err) => toast.error(getApiErrorMessage(err, "Couldn't load your travel fees.")))
      .finally(() => setLoading(false));
  }, [coverageArea]);

  const save = async () => {
    const fees: Record<string, number> = {};
    for (const z of zones) {
      const raw = values[z.zone] ?? "";
      const n = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(n) || n < 0) {
        toast.error(`${z.label}: enter 0 or more.`);
        return;
      }
      fees[z.zone] = n;
    }
    setSaving(true);
    try {
      await api.put("/photographer/travel-fees", { fees });
      toast.success("Transportation fees saved.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save your travel fees."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 pt-2">
      <Label className="flex items-center gap-1.5"><Car className="w-4 h-4 text-primary" /> Transportation Fee</Label>
      <p className="text-xs text-muted-foreground">
        Fixed amount added to the booking when the shoot is outside your studio, based on where it is. Clients see it
        as a separate line and it is not negotiable. Leave blank for no charge. Existing bookings keep the fee they were booked with.
      </p>
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {zones.map((z) => (
              <div key={z.zone} className="space-y-1">
                <Label className="text-xs">{z.label} (₱)</Label>
                <Input
                  type="number" min={0} placeholder="0" className="h-9 text-sm"
                  value={values[z.zone] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [z.zone]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <Button type="button" size="sm" className="gap-1.5" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save fees
          </Button>
        </>
      )}
    </div>
  );
}