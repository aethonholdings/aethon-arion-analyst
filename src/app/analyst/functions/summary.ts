import { GradientAscentOptimiser, PairedExperimentOptimiser, SimSetDTO, parameterValue } from "aethon-arion-pipeline";
import { modelFor } from "./models";
import { ShapedStep } from "./sim-set-shape";
import { formatValue, parameterLabel, parameterPresentation, presentationFor } from "./presentation";

/**
 * The SimSet Summary tab's content (SimSet views B0 to B5), computed from the SimSet and its shaped steps. The tab is
 * a host: `summaryKind` picks the outcome block by model and optimiser, with a generic fallback that shows only the
 * header and the settings.
 */
export type SummaryKind = "gradient-ascent" | "control-experiment" | "generic";

/**
 * Summary kind by the kind of the model's optimiser: a gradient ascent (any model's subclass of the pipeline's
 * GradientAscentOptimiser), a paired experiment (PairedExperimentOptimiser, generic or a model's fixed-intervention
 * subclass), else the generic summary.
 */
export function summaryKind(simSet: Pick<SimSetDTO, "modelName" | "optimiserName">): SummaryKind {
    let optimiser: unknown = null;
    try {
        optimiser = simSet.optimiserName ? modelFor(simSet.modelName)?.getOptimiser(simSet.optimiserName) : null;
    } catch {
        optimiser = null;
    }
    if (optimiser instanceof GradientAscentOptimiser) return "gradient-ascent";
    if (optimiser instanceof PairedExperimentOptimiser) return "control-experiment";
    return "generic";
}

/** "C1GradientAscentOptimiser" -> "Gradient ascent", "C1BaseConfigurator" -> "Base configurator". */
export function plainName(className: string | undefined, modelName?: string): string {
    if (!className) return "–";
    const stripped = modelName && className.startsWith(modelName) ? className.slice(modelName.length) : className;
    const words = stripped.replace(/(Optimiser|Optimizer)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
    return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

export interface StopReason {
    code: "running" | "failed" | "converged" | "iteration-limit" | "loop" | "not-started";
    text: string;
}

/** Why the optimisation stopped (or that it is still running). */
export function stopReason(simSet: SimSetDTO, steps: ShapedStep[]): StopReason {
    const last = steps[steps.length - 1];
    const params: any = simSet.optimiserParams ?? {};
    if (!last) return { code: "not-started", text: "No step has run yet." };
    if (simSet.state === "failed") return { code: "failed", text: `Failed at step ${last.stepCount}.` };
    if (simSet.state !== "completed") return { code: "running", text: `Running: step ${last.stepCount} is ${last.status}.` };
    if (last.converged) {
        const tolerance = params.iterations?.tolerance;
        return {
            code: "converged",
            text: `Converged at step ${last.stepCount}: the gradient fell below the tolerance${tolerance !== undefined ? ` (${tolerance})` : ""}.`
        };
    }
    const max = params.iterations?.max;
    if (max !== undefined && steps.length >= max) return { code: "iteration-limit", text: `Stopped at the iteration limit (${max} steps).` };
    return {
        code: "loop",
        text:
            `Stopped at step ${last.stepCount} without converging: the next step would only have revisited points already ` +
            `evaluated, so the search was going round in circles (the parameters had stopped moving).`
    };
}

export interface ParameterSpaceEntry {
    id: string;
    label: string;
    optimised: boolean;
    type: string;
    default?: any;
    min?: number;
    max?: number;
    derivativeStepSize?: number;
}

export function parameterSpace(simSet: SimSetDTO): ParameterSpaceEntry[] {
    const space: any[] = (simSet.optimiserParams as any)?.parameterSpace ?? [];
    return space.map((p) => ({
        id: p.id,
        label: parameterLabel(simSet.modelName, p.id),
        optimised: !!p.domain?.optimise,
        type: p.domain?.type ?? "?",
        default: p.domain?.default,
        min: p.domain?.min,
        max: p.domain?.max,
        derivativeStepSize: p.domain?.derivativeStepSize
    }));
}

export interface PerformancePoint {
    stepCount: number;
    /** Mean of the centre's converged org configs. */
    performance: number;
}

export interface Outcome {
    series: PerformancePoint[];
    start: PerformancePoint | null;
    final: PerformancePoint | null;
    best: PerformancePoint | null;
    change: number | null;
    relativeChange: number | null;
    /** Steps where the optimiser's own figure includes org configs at the run cap (and so differs from the series). */
    cappedSteps: { stepCount: number; optimiserFigure: number; capped: number }[];
}

/** Performance of the centre by step, its start, end and best, and the change. */
export function outcome(steps: ShapedStep[]): Outcome {
    const series = steps
        .filter((s) => s.reference?.mean !== null && s.reference?.mean !== undefined)
        .map((s) => ({ stepCount: s.stepCount, performance: s.reference!.mean as number }));
    const start = series[0] ?? null;
    const final = series[series.length - 1] ?? null;
    const best = series.reduce<PerformancePoint | null>((b, p) => (b === null || p.performance > b.performance ? p : b), null);
    const change = start && final ? final.performance - start.performance : null;
    return {
        series,
        start,
        final,
        best,
        change,
        relativeChange: change !== null && start && start.performance !== 0 ? change / Math.abs(start.performance) : null,
        cappedSteps: steps
            .filter((s) => (s.reference?.atRunCap ?? 0) > 0 && s.performance !== null)
            .map((s) => ({ stepCount: s.stepCount, optimiserFigure: s.performance as number, capped: s.reference!.atRunCap }))
    };
}

export interface ParameterFound {
    id: string;
    label: string;
    start: any;
    final: any;
    startText: string;
    finalText: string;
    change: number | null;
    relativeChange: number | null;
    rangeText: string;
    atBound: "lower" | "upper" | null;
    description?: string;
}

/** Start and final values of each optimised parameter (the centre of the first and the last step). */
export function parametersFound(simSet: SimSetDTO, steps: ShapedStep[]): ParameterFound[] {
    const first = steps[0]?.reference?.data;
    const last = steps[steps.length - 1]?.reference?.data;
    const model = simSet.modelName;
    return parameterSpace(simSet)
        .filter((p) => p.optimised)
        .map((p) => {
            const start = parameterValue(first, p.id);
            const final = parameterValue(last, p.id);
            const numeric = typeof start === "number" && typeof final === "number";
            const tolerance = p.min !== undefined && p.max !== undefined ? (p.max - p.min) * 1e-9 : 0;
            const atBound =
                typeof final === "number" && p.max !== undefined && final >= p.max - tolerance
                    ? "upper"
                    : typeof final === "number" && p.min !== undefined && final <= p.min + tolerance
                      ? "lower"
                      : null;
            return {
                id: p.id,
                label: p.label,
                start,
                final,
                startText: formatValue(model, p.id, start),
                finalText: formatValue(model, p.id, final),
                change: numeric ? final - start : null,
                relativeChange: numeric && start !== 0 ? (final - start) / Math.abs(start) : null,
                rangeText: p.min !== undefined && p.max !== undefined ? `${formatValue(model, p.id, p.min)} to ${formatValue(model, p.id, p.max)}` : "–",
                atBound,
                description: parameterPresentation(model, p.id)?.description
            };
        });
}

export interface Setting {
    id: string;
    label: string;
    value: string;
    description?: string;
}

export interface SettingGroup {
    group: string;
    settings: Setting[];
}

/** Leaves of nested data as parameter ids ("gains.influence"). */
function leaves(node: any, prefix = ""): string[] {
    if (node === null || typeof node !== "object" || Array.isArray(node)) return [];
    return Object.entries(node).flatMap(([key, value]) =>
        value !== null && typeof value === "object" && !Array.isArray(value) ? leaves(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    );
}

/**
 * The settings held fixed: parameter space entries not optimised (at their default), and configurator settings
 * outside the parameter space (from the centre of the first step), grouped by the model's presentation groups.
 */
export function fixedSettings(simSet: SimSetDTO, steps: ShapedStep[]): SettingGroup[] {
    const model = simSet.modelName;
    const space = parameterSpace(simSet);
    const data = steps[0]?.reference?.data ?? (simSet.optimiserParams as any)?.config;
    const settings: Setting[] = space
        .filter((p) => !p.optimised)
        .map((p) => ({ id: p.id, label: p.label, value: formatValue(model, p.id, p.default ?? parameterValue(data, p.id)) }));
    for (const id of leaves(data)) {
        if (space.some((p) => p.id === id)) continue;
        settings.push({ id, label: parameterLabel(model, id), value: formatValue(model, id, parameterValue(data, id)) });
    }
    // a control experiment varies the board's control step between its groups: not a fixed setting
    if (summaryKind(simSet) === "control-experiment") {
        const step = settings.find((x) => x.id === "board.controlStep");
        if (step) step.value = "compared: off (control) and on (test)";
    }
    const groups = new Map<string, Setting[]>();
    for (const setting of settings) {
        const presentation = parameterPresentation(model, setting.id);
        setting.description = presentation?.description;
        const group = presentation?.group ?? "Other";
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push(setting);
    }
    // the model's group order (as its presentation declares its parameters), then Other
    const order = [...new Set((presentationFor(model)?.parameters ?? []).map((p) => p.group ?? "Other"))];
    return [...groups.entries()]
        .sort(([a], [b]) => rank(order, a) - rank(order, b))
        .map(([group, settings]) => ({ group, settings }));
}

function rank(order: string[], group: string): number {
    const i = order.indexOf(group);
    return i === -1 ? (group === "Other" ? 1000 : 500) : i;
}

/** The optimiser's settings in plain words (gradient ascent), else each top-level setting as text. */
export function optimiserSettings(simSet: SimSetDTO): Setting[] {
    const p: any = simSet.optimiserParams ?? {};
    if (summaryKind(simSet) === "gradient-ascent") {
        const result: Setting[] = [
            { id: "init", label: "Start", value: p.init?.type === "random" ? "Random point in the ranges" : (p.init?.type ?? "–") },
            { id: "learningRate", label: "Learning rate", value: String(p.iterations?.learningRate ?? "–") },
            { id: "tolerance", label: "Tolerance", value: String(p.iterations?.tolerance ?? "–"), description: "Stops when the gradient is below this" },
            {
                id: "maxStepFraction",
                label: "Largest step",
                value: p.iterations?.maxStepFraction !== undefined ? `${(p.iterations.maxStepFraction * 100).toFixed(0)}% of a parameter's range` : "–"
            },
            { id: "max", label: "Iteration limit", value: p.iterations?.max !== undefined ? `${p.iterations.max} steps` : "–" }
        ];
        for (const entry of parameterSpace(simSet).filter((e) => e.optimised && e.derivativeStepSize !== undefined)) {
            result.push({
                id: `derivative.${entry.id}`,
                label: `Derivative step, ${entry.label.toLowerCase()}`,
                value: formatValue(simSet.modelName, entry.id, entry.derivativeStepSize)
            });
        }
        return result;
    }
    if (summaryKind(simSet) === "control-experiment") {
        const intervention = (simSet as any).optimiserStates?.[0]?.optimiserData?.intervention?.label ?? (p.intervention ? (presentationFor(simSet.modelName)?.interventions ?? []).find((i) => i.id === p.intervention)?.label ?? p.intervention : "Board control step");
        return [
            { id: "intervention", label: "Intervention", value: intervention },
            { id: "orgConfigs", label: "Org configs per arm", value: String(p.orgConfigs ?? "–") }
        ];
    }
    return Object.entries(p)
        .filter(([key]) => key !== "parameterSpace")
        .map(([key, value]) => ({ id: key, label: key, value: typeof value === "object" ? JSON.stringify(value) : String(value) }));
}

export function simulationSettings(simSet: SimSetDTO): Setting[] {
    const s: any = simSet.simConfigParams ?? {};
    return [
        { id: "days", label: "Days per run", value: s.days !== undefined ? String(s.days) : "–" },
        { id: "seed", label: "Seed", value: s.seed !== undefined ? String(s.seed) : "–" },
        { id: "randomStreamType", label: "Random streams", value: s.randomStreamType ?? "–" }
    ];
}
