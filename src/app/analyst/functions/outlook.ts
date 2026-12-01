import { FleetDTO, ProgressOutlookDTO } from "../services/analyst.service";

/** Minutes without results, with instances up for at least as long, before the Monitor warns. */
export const NO_RESULTS_WARNING_MINUTES = 10;

/** Estimated rate and time to finish the current steps with every instance the fleet allows. */
export interface FullFleetEstimate {
    instances: number;
    resultsPerMinute: number;
    minutes: number | null;
    /** True when the estimate was cut to the best rate seen with at least as many instances (the server's limit). */
    capped: boolean;
}

/**
 * The measured rate per instance times the fleet maximum (at least the measured rate), but never above the best rate of the last day when that
 * rate came from at least as many instances: beyond that the server, not the fleet, limits throughput.
 */
export function fullFleetEstimate(outlook: ProgressOutlookDTO | undefined, fleetMax: number | undefined): FullFleetEstimate | null {
    if (!outlook || !fleetMax || outlook.resultsPerInstanceMinute === null || outlook.resultsPerInstanceMinute <= 0) return null;
    // never below the measured rate: instances replaced during the window (Spot) count twice in the per-instance figure
    let rate = Math.max(outlook.resultsPerInstanceMinute * fleetMax, outlook.resultsPerMinute);
    let capped = false;
    if (outlook.bestResultsPerMinute !== null && outlook.bestInstances !== null && outlook.bestInstances >= fleetMax && outlook.bestResultsPerMinute < rate) {
        rate = outlook.bestResultsPerMinute;
        capped = true;
    }
    return {
        instances: fleetMax,
        resultsPerMinute: Math.round(rate * 10) / 10,
        minutes: outlook.remainingRuns > 0 ? Math.max(1, Math.round(outlook.remainingRuns / rate)) : null,
        capped
    };
}

/** Instances up (not stopping) and minutes without results, when both have lasted NO_RESULTS_WARNING_MINUTES. */
export function noResultsWarning(
    fleet: FleetDTO | null | undefined,
    lastResultAt: string | null | undefined,
    now: string
): { instances: number; minutes: number | null } | null {
    if (!fleet?.enabled || !fleet.desired) return null;
    const up = (fleet.instances ?? []).filter((i) => i.phase !== "stopping");
    const launches = up.filter((i) => i.launchTime).map((i) => new Date(i.launchTime as string).getTime());
    if (launches.length === 0) return null;
    const t = new Date(now).getTime();
    const limit = NO_RESULTS_WARNING_MINUTES * 60000;
    if (t - Math.min(...launches) < limit) return null; // still starting
    const last = lastResultAt ? new Date(lastResultAt).getTime() : null;
    if (last !== null && t - last < limit) return null;
    return { instances: up.length, minutes: last === null ? null : Math.floor((t - last) / 60000) };
}

/** Minutes until a timestamp, at least 0, or null. */
export function minutesUntil(at: string | null | undefined, now: string): number | null {
    if (!at) return null;
    return Math.max(0, Math.ceil((new Date(at).getTime() - new Date(now).getTime()) / 60000));
}
