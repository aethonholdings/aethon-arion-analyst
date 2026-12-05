import { ConvergenceTestDTO, OptimiserStateDTO, SimSetDTO, StateType, parameterValue } from "aethon-arion-pipeline";
import { pairedDifference } from "aethon-arion-pipeline";

/**
 * Shapes a SimSet for the analyst's views (SimSet views plan, step V0):
 *
 * | Level        | What it is                                                                   |
 * |--------------|------------------------------------------------------------------------------|
 * | Step         | One optimiser state                                                          |
 * | Design point | One convergence test: one set of configurator parameters (centre or perturbed) |
 * | Replicate    | One org config generated from a design point, with its sim config's runs      |
 *
 * A design point's role comes from the optimiser's data points (matched by configurator parameter hash): the
 * centre `x` (gradient ascent) or `control` (control experiment) is the reference; a data point named after a
 * parameter is that parameter moved up or down from the centre.
 */

/** The server's default cap on runs per sim config (`options.maxSimRuns`); a replicate at it did not converge. */
export const RUN_CAP = 1000;

/** Design points' standard error is shown as significant above this many standard errors. */
export const SIGNIFICANT_Z = 2;

export interface ShapedReplicate {
    orgConfigId: number;
    simConfigId: number;
    replicate: number | null;
    mean: number | null;
    sd: number | null;
    se: number | null;
    runs: number;
    state: StateType;
    /** Ran to the run cap: its mean never met the convergence rule. */
    atRunCap: boolean;
}

export interface DesignRole {
    kind: "reference" | "perturbed" | "other";
    /** "x", "control", "test" or the perturbed parameter id. */
    id: string;
    /** For a numeric perturbed point: +1 when the parameter is above the centre's value, -1 below (none for categories). */
    direction?: 1 | -1;
    value?: any;
    referenceValue?: any;
}

export interface ShapedDesignPoint {
    convergenceTestId: number;
    hash: string | null;
    role: DesignRole;
    /** Mean over the replicates that converged (replicates at the run cap left out); null when none. */
    mean: number | null;
    /** Standard error of that mean (spread across replicates / sqrt(n)). */
    se: number | null;
    replicates: ShapedReplicate[];
    /** Replicates at the run cap, left out of the mean. */
    atRunCap: number;
    runs: number;
    state: StateType;
    converged: boolean;
    /** Difference from the step's reference (paired by replicate under common random numbers), or null. */
    difference: { mean: number; se: number; pairs: number; relative: number | null; significant: boolean } | null;
    /** Configurator parameter data of the design point. */
    data: any;
}

export interface ShapedStep {
    stepCount: number;
    optimiserStateId: number;
    status: StateType;
    converged: boolean;
    /** The optimiser's performance figure for the step (the centre's mean for gradient ascent). */
    performance: number | null;
    reference: ShapedDesignPoint | null;
    designPoints: ShapedDesignPoint[];
}

const finite = (v: any): v is number => typeof v === "number" && Number.isFinite(v);

function mean(values: number[]): number | null {
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function standardError(values: number[]): number | null {
    if (values.length < 2) return null;
    const m = mean(values) as number;
    return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (values.length - 1) / values.length);
}

function replicatesOf(test: ConvergenceTestDTO): ShapedReplicate[] {
    return (test.simConfigs ?? [])
        .map((sc: any) => {
            const runs = Number(sc.runCount ?? 0);
            const sd = finite(sc.stdDevPerformance) ? sc.stdDevPerformance : null;
            return {
                orgConfigId: sc.orgConfigId ?? sc.orgConfig?.id,
                simConfigId: sc.id,
                replicate: sc.orgConfig?.replicate ?? null,
                mean: finite(sc.avgPerformance) ? sc.avgPerformance : null,
                sd,
                se: sd !== null && runs > 0 ? sd / Math.sqrt(runs) : null,
                runs,
                state: (sc.state ?? "pending") as StateType,
                atRunCap: runs >= RUN_CAP
            };
        })
        .sort((a, b) => (a.replicate ?? 0) - (b.replicate ?? 0) || a.simConfigId - b.simConfigId);
}

/** The role of each design point, from the optimiser's data points matched by configurator parameter hash. */
function roles(state: OptimiserStateDTO<any>): Map<string, DesignRole> {
    const points: any[] = state.optimiserData?.dataPoints ?? [];
    const result = new Map<string, DesignRole>();
    const reference = points.find((p) => p.id === "x" || p.id === "control");
    const referenceData = reference?.data?.inputs?.data;
    for (const point of points) {
        const hash = point?.data?.inputs?.hash;
        if (!hash) continue;
        if (point === reference) {
            result.set(hash, { kind: "reference", id: point.id });
            continue;
        }
        const value = parameterValue(point.data.inputs.data, point.id);
        const referenceValue = parameterValue(referenceData, point.id);
        if (value !== undefined && typeof value === "number" && typeof referenceValue === "number") {
            result.set(hash, { kind: "perturbed", id: point.id, direction: value >= referenceValue ? 1 : -1, value, referenceValue });
        } else if (value !== undefined) {
            // a categorical or boolean parameter set to another value
            result.set(hash, { kind: "perturbed", id: point.id, value, referenceValue });
        } else {
            result.set(hash, { kind: "other", id: point.id });
        }
    }
    return result;
}

/** Replicate means keyed by replicate index, in the shape `pairedDifference` reads. */
function forPairing(point: ShapedDesignPoint): any {
    return {
        avgPerformance: point.mean ?? 0,
        stdDevPerformance: point.se !== null ? point.se * Math.sqrt(Math.max(1, point.replicates.length - point.atRunCap)) : 0,
        replicates: point.replicates
            .filter((r) => !r.atRunCap && r.mean !== null && r.replicate !== null)
            .map((r) => ({ replicate: r.replicate, avgPerformance: r.mean, stdDevPerformance: r.sd, runCount: r.runs }))
    };
}

export function shapeStep(state: OptimiserStateDTO<any>): ShapedStep {
    const roleByHash = roles(state);
    const designPoints: ShapedDesignPoint[] = (state.convergenceTests ?? []).map((test: ConvergenceTestDTO) => {
        const hash = (test.configuratorParams as any)?.hash ?? null;
        const replicates = replicatesOf(test);
        const usable = replicates.filter((r) => !r.atRunCap && r.mean !== null).map((r) => r.mean as number);
        return {
            convergenceTestId: test.id as number,
            hash,
            role: (hash && roleByHash.get(hash)) || { kind: "other", id: "?" },
            mean: mean(usable),
            se: standardError(usable),
            replicates,
            atRunCap: replicates.filter((r) => r.atRunCap).length,
            runs: replicates.reduce((a, r) => a + r.runs, 0),
            state: test.state,
            converged: !!test.converged,
            difference: null,
            data: test.configuratorParams?.data
        };
    });
    // reference first, then by parameter and direction
    const order = (p: ShapedDesignPoint) => (p.role.kind === "reference" ? 0 : p.role.kind === "perturbed" ? 1 : 2);
    designPoints.sort((a, b) => order(a) - order(b) || a.role.id.localeCompare(b.role.id) || (b.role.direction ?? 0) - (a.role.direction ?? 0));
    const reference = designPoints.find((p) => p.role.kind === "reference") ?? null;
    if (reference && reference.mean !== null) {
        for (const point of designPoints) {
            if (point === reference || point.mean === null) continue;
            const d = pairedDifference(forPairing(reference) as any, forPairing(point) as any);
            point.difference = {
                mean: d.mean,
                se: d.standardError,
                pairs: d.pairs,
                relative: reference.mean !== 0 ? d.mean / Math.abs(reference.mean as number) : null,
                significant: d.standardError > 0 ? Math.abs(d.mean) > SIGNIFICANT_Z * d.standardError : d.mean !== 0
            };
        }
    }
    return {
        stepCount: state.stepCount,
        optimiserStateId: state.id as number,
        status: state.status,
        converged: !!state.converged,
        performance: finite(state.performance) ? (state.performance as number) : null,
        reference,
        designPoints
    };
}

/** Every step of a SimSet, in step order. */
export function shapeSimSet(simSet: SimSetDTO): ShapedStep[] {
    return (simSet.optimiserStates ?? []).map((state) => shapeStep(state)).sort((a, b) => a.stepCount - b.stepCount);
}

/**
 * Percentile of each design point's mean among all design points of the SimSet, by mid-rank ((rank - 0.5) / n, ties
 * sharing their average rank); null for every point when fewer than `minimum` have a mean.
 */
export function designPercentiles(steps: ShapedStep[], minimum: number = 5): Map<number, number | null> {
    const points = steps.flatMap((s) => s.designPoints).filter((p) => p.mean !== null);
    const result = new Map<number, number | null>();
    const n = points.length;
    for (const point of steps.flatMap((s) => s.designPoints)) {
        if (point.mean === null || n < minimum) {
            result.set(point.convergenceTestId, null);
            continue;
        }
        const below = points.filter((p) => (p.mean as number) < (point.mean as number)).length;
        const equal = points.filter((p) => p.mean === point.mean).length;
        const midRank = below + (equal + 1) / 2;
        result.set(point.convergenceTestId, Math.round(((midRank - 0.5) / n) * 100));
    }
    return result;
}
