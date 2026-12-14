/**
 * Single source of truth for Philippine Province -> City cascading selectors.
 *
 * Currently locked to Metro Manila (NCR) -> Caloocan City North for the pilot rollout.
 * To expand coverage later, set `enabled: true` on additional provinces/cities below.
 */

export type ProvinceEntry = {
  id: string;
  label: string;
  cities: readonly string[];
  enabled: boolean;
};

export const PH_PROVINCES: readonly ProvinceEntry[] = [
  {
    id: "Metro Manila (NCR)",
    label: "Metro Manila (NCR)",
    cities: ["Caloocan City North"],
    enabled: true,
  },
];

export const DEFAULT_PROVINCE = "Metro Manila (NCR)";
export const DEFAULT_CITY = "Caloocan City North";

export function enabledProvinces(): readonly ProvinceEntry[] {
  return PH_PROVINCES.filter((p) => p.enabled);
}

export function citiesForProvince(provinceId: string): readonly string[] {
  const match = PH_PROVINCES.find((p) => p.id === provinceId && p.enabled);
  return match && match.cities.length > 0 ? match.cities : [DEFAULT_CITY];
}

export function provinceForCity(city: string): string {
  const clean = (city || "").trim().toLowerCase();
  if (!clean) return DEFAULT_PROVINCE;
  const match = PH_PROVINCES.find(
    (p) => p.enabled && p.cities.some((c) => c.toLowerCase() === clean),
  );
  return match ? match.id : DEFAULT_PROVINCE;
}

export function isSinglePilotLocation(): boolean {
  const active = enabledProvinces();
  return active.length === 1 && active[0].cities.length === 1;
}
