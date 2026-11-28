// Entfernung nach aussen nur in Stufen (Kilometer), nie auf den Meter: sonst
// liesse sich der Ort anderer aus mehreren Abfragen zurueckrechnen.
export type DistanceBucket = '<5' | '<10' | '<25' | '<50' | '>50';

const STEPS_KM = [5, 10, 25, 50] as const;

export function distanceBucket(km: number | null | undefined): DistanceBucket | null {
    if (km == null) return null;
    const step = STEPS_KM.find((s) => km < s);
    return step ? (`<${step}` as DistanceBucket) : '>50';
}
