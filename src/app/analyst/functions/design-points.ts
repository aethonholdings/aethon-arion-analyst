import { ModelPresentation, RegressorPresentation, regressorValue } from "aethon-arion-pipeline";
import { aggregatedLogistic, FitTerm, LinearFit, LogisticFit, spearman, varianceInflation, weightedLeastSquares } from "./regression";
import { DesignPointDTO } from "../services/analyst.service";

/**
 * An outcome of a design point the Drivers panel can explain: a performance outcome ("failingShare", "workingShare",
 * "meanShare", "sdShare"), or one of the model's metrics (ModelPresentation.metrics): "metric:<id>" for its mean over
 * the org configs, "metric:<id>:above" for the share of org configs at or above its threshold.
 */
export type DesignPointOutcome = string;

export interface OutcomeDefinition {
    id: DesignPointOutcome;
    label: string;
    /** proportion: a share of org configs (logistic regression on counts); continuous: least squares weighted by org configs. */
    kind: "proportion" | "continuous";
    description: string;
    /** Values are shares (shown as percentages). */
    percent: boolean;
}

export const OUTCOMES: OutcomeDefinition[] = [
    { id: "failingShare", label: "Failing share", kind: "proportion", percent: true, description: "Share of org configs below the failing threshold of the performance ceiling" },
    { id: "workingShare", label: "Working share", kind: "proportion", percent: true, description: "Share of org configs above the working threshold of the performance ceiling" },
    { id: "meanShare", label: "Mean share of ceiling", kind: "continuous", percent: true, description: "Mean performance of the org configs as a share of the performance ceiling" },
    { id: "sdShare", label: "Spread between org configs", kind: "continuous", percent: true, description: "Standard deviation between org configs, as a share of the ceiling" }
];

const METRIC_OUTCOME = /^metric:([^:]+)(:above)?$/;

/** The outcomes for a model: the performance outcomes, then each declared metric's mean and, with a threshold, its share above. */
export function outcomesFor(presentation: ModelPresentation | null): OutcomeDefinition[] {
    const metrics: OutcomeDefinition[] = [];
    for (const m of presentation?.metrics ?? []) {
        metrics.push({ id: `metric:${m.id}`, label: m.label, kind: "continuous", percent: !!m.share, description: m.description ?? `Mean ${m.label} of the org configs` });
        if (m.threshold) {
            metrics.push({
                id: `metric:${m.id}:above`,
                label: m.threshold.label,
                kind: "proportion",
                percent: true,
                description: `Share of org configs whose mean ${m.label.toLowerCase()} is at least ${m.share ? `${Math.round(100 * m.threshold.value)}%` : m.threshold.value}`
            });
        }
    }
    return [...OUTCOMES, ...metrics];
}

/** An outcome's definition; a metric outcome without the presentation at hand is labelled by its id. */
export function outcomeDefinition(id: DesignPointOutcome, presentation: ModelPresentation | null = null): OutcomeDefinition {
    const known = outcomesFor(presentation).find((o) => o.id === id);
    if (known) return known;
    const match = METRIC_OUTCOME.exec(id);
    if (!match) throw new Error(`Unknown design point outcome ${id}`);
    return match[2]
        ? { id, label: `${match[1]} above threshold`, kind: "proportion", percent: true, description: `Share of org configs whose mean ${match[1]} is at or above its threshold` }
        : { id, label: match[1], kind: "continuous", percent: false, description: `Mean ${match[1]} of the org configs` };
}

/** A design point's value of an outcome (null when it has none). */
export function outcomeValue(point: DesignPointDTO, outcome: DesignPointOutcome): number | null {
    const match = METRIC_OUTCOME.exec(outcome);
    const v = match ? (match[2] ? point.metrics?.[match[1]]?.aboveShare : point.metrics?.[match[1]]?.mean) : (point as any)[outcome];
    return v === null || v === undefined || !Number.isFinite(v) ? null : v;
}

/** The org configs behind a design point's outcome: the regression weight (and the trials of a proportion). */
export function outcomeWeight(point: DesignPointDTO, outcome: DesignPointOutcome): number {
    const match = METRIC_OUTCOME.exec(outcome);
    return match ? point.metrics?.[match[1]]?.orgConfigs ?? 0 : point.orgConfigs;
}

/** Which design points the analysis uses. */
export interface DesignPointFilter {
    modelName: string;
    minOrgConfigs: number;
    simSetId: number | null;
}

export function filterDesignPoints(points: DesignPointDTO[], filter: DesignPointFilter): DesignPointDTO[] {
    return points.filter(
        (p) =>
            p.modelName === filter.modelName &&
            p.orgConfigs >= filter.minOrgConfigs &&
            (filter.simSetId === null || p.simSets.some((s) => s.id === filter.simSetId))
    );
}

/** A regression variable's value for a design point after its transform (log10 for "log10"); NaN when undefined. */
export function transformedValue(regressor: RegressorPresentation, point: DesignPointDTO): number {
    const raw = Number(regressorValue(regressor, point.configuratorParams, point.agentCount));
    if (regressor.transform === "log10") return raw > 0 ? Math.log10(raw) : NaN;
    return raw;
}

/** One column of a design matrix. */
export interface DesignColumn {
    name: string;
    label: string;
    regressorId: string;
}

export interface DesignMatrix {
    X: number[][];
    columns: DesignColumn[];
    points: DesignPointDTO[];
    /** Variables left out, with why. */
    dropped: { label: string; reason: string }[];
    /** Design points left out because a variable or the outcome had no value for them. */
    excludedPoints: number;
}

const columnLabel = (r: RegressorPresentation) => (r.transform === "log10" ? `log10 ${r.label}` : r.label);

/**
 * The design matrix of the chosen variables over the design points with an outcome: numeric variables as values
 * (log10 for log variables), categorical ones as indicators against their most common value, and optionally the
 * interaction (product, both centred) of two numeric variables. Variables that do not vary, and columns that are
 * linear combinations of the others, are dropped with the reason.
 */
export function buildDesign(
    points: DesignPointDTO[],
    regressors: RegressorPresentation[],
    selected: string[],
    outcome: DesignPointOutcome,
    interaction: [string, string] | null = null
): DesignMatrix {
    const chosen = regressors.filter((r) => selected.includes(r.id));
    const numeric = chosen.filter((r) => r.transform !== "categorical");
    const usable = points.filter((p) => {
        return outcomeValue(p, outcome) !== null && outcomeWeight(p, outcome) > 0 && numeric.every((r) => Number.isFinite(transformedValue(r, p)));
    });
    const dropped: { label: string; reason: string }[] = [];
    const columns: DesignColumn[] = [];
    const values: number[][] = [];
    for (const r of chosen) {
        if (r.transform === "categorical") {
            const raw = usable.map((p) => String(regressorValue(r, p.configuratorParams, p.agentCount)));
            const counts = new Map<string, number>();
            raw.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
            const levels = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
            if (levels.length < 2) {
                dropped.push({ label: r.label, reason: `does not vary (${levels[0] ?? "no value"})` });
                continue;
            }
            for (const level of levels.slice(1)) {
                columns.push({ name: `${r.id}=${level}`, label: `${r.label}: ${level} (vs ${levels[0]})`, regressorId: r.id });
                values.push(raw.map((v) => (v === level ? 1 : 0)));
            }
        } else {
            const v = usable.map((p) => transformedValue(r, p));
            if (v.every((x) => x === v[0])) {
                dropped.push({ label: r.label, reason: `does not vary (${v.length ? (r.transform === "log10" ? 10 ** v[0] : v[0]) : "no value"})` });
                continue;
            }
            columns.push({ name: r.id, label: columnLabel(r), regressorId: r.id });
            values.push(v);
        }
    }
    if (interaction) {
        const [a, b] = interaction.map((id) => regressors.find((r) => r.id === id));
        const ia = columns.findIndex((c) => c.name === a?.id);
        const ib = columns.findIndex((c) => c.name === b?.id);
        if (a && b && ia >= 0 && ib >= 0 && ia !== ib) {
            const centre = (v: number[]) => {
                const m = v.reduce((s, x) => s + x, 0) / v.length;
                return v.map((x) => x - m);
            };
            const ca = centre(values[ia]);
            const cb = centre(values[ib]);
            columns.push({ name: `${a.id}*${b.id}`, label: `${columnLabel(a)} × ${columnLabel(b)} (centred)`, regressorId: `${a.id}*${b.id}` });
            values.push(ca.map((x, i) => x * cb[i]));
        } else if (a && b) {
            dropped.push({ label: `${a.label} × ${b.label}`, reason: "needs both variables in the model" });
        }
    }
    // drop columns that are (nearly) linear combinations of the intercept and earlier columns (Gram-Schmidt)
    const basis: number[][] = [];
    const unit = (v: number[]) => {
        const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
        return norm > 0 ? v.map((x) => x / norm) : v;
    };
    if (usable.length > 0) basis.push(unit(usable.map(() => 1)));
    const keptColumns: DesignColumn[] = [];
    const keptValues: number[][] = [];
    columns.forEach((c, j) => {
        let r = [...values[j]];
        const norm0 = Math.sqrt(r.reduce((s, x) => s + x * x, 0));
        for (const b of basis) {
            const dot = r.reduce((s, x, i) => s + x * b[i], 0);
            r = r.map((x, i) => x - dot * b[i]);
        }
        const norm = Math.sqrt(r.reduce((s, x) => s + x * x, 0));
        if (norm0 === 0 || norm < 1e-8 * norm0) {
            dropped.push({ label: c.label, reason: "a combination of the other variables in these design points" });
            return;
        }
        basis.push(unit(r));
        keptColumns.push(c);
        keptValues.push(values[j]);
    });
    // an interaction needs both its variables in the model
    const interactionIndex = keptColumns.findIndex((c) => c.name.includes("*"));
    if (interactionIndex >= 0) {
        const [a, b] = keptColumns[interactionIndex].name.split("*");
        if (!keptColumns.some((c) => c.name === a) || !keptColumns.some((c) => c.name === b)) {
            dropped.push({ label: keptColumns[interactionIndex].label, reason: "needs both variables in the model" });
            keptColumns.splice(interactionIndex, 1);
            keptValues.splice(interactionIndex, 1);
        }
    }
    return {
        X: usable.map((_, i) => keptValues.map((v) => v[i])),
        columns: keptColumns,
        points: usable,
        dropped,
        excludedPoints: points.length - usable.length
    };
}

/** A fitted model of an outcome on a design matrix. */
export interface OutcomeFit {
    kind: "proportion" | "continuous";
    linear: LinearFit | null;
    logistic: LogisticFit | null;
    terms: FitTerm[];
    /** R² (least squares) or McFadden's pseudo R² (logistic). */
    r2: number;
    /** p-value of the model against no variables: F (least squares) or likelihood ratio (logistic). */
    pValue: number | null;
    converged: boolean;
    /** Logistic only: the outcome is (nearly) perfectly separated by the variables. */
    separated: boolean;
}

/** Fits an outcome: logistic on counts (proportion outcomes) or least squares weighted by org configs. Null when singular. */
export function fitOutcome(design: DesignMatrix, outcome: DesignPointOutcome): OutcomeFit | null {
    const kind = outcomeDefinition(outcome).kind;
    const m = design.points.map((p) => outcomeWeight(p, outcome));
    const names = design.columns.map((c) => c.label);
    const X = design.X.length > 0 && design.X[0].length === 0 ? design.X.map(() => []) : design.X;
    if (kind === "proportion") {
        const k = design.points.map((p, i) => Math.round((outcomeValue(p, outcome) as number) * m[i]));
        const fit = aggregatedLogistic(X, k, m, names);
        if (!fit) return null;
        return { kind, linear: null, logistic: fit, terms: fit.terms, r2: fit.pseudoR2, pValue: fit.lrPValue, converged: fit.converged, separated: fit.separated };
    }
    const y = design.points.map((p) => outcomeValue(p, outcome) as number);
    const fit = weightedLeastSquares(X, y, m, names);
    if (!fit) return null;
    return { kind, linear: fit, logistic: null, terms: fit.terms, r2: fit.r2, pValue: fit.fPValue, converged: true, separated: false };
}

/** One variable on its own against an outcome. */
export interface DriverRow {
    regressorId: string;
    label: string;
    transform: RegressorPresentation["transform"];
    /** Design points with a value. */
    n: number;
    /** Slope (numeric variables): per unit, or per tenfold change for log variables; log-odds for proportion outcomes. */
    slope: FitTerm | null;
    /** Spearman rank correlation of the (transformed) variable with the outcome (numeric variables). */
    rho: number | null;
    rhoPValue: number | null;
    /** R² or pseudo R² of the variable alone. */
    r2: number | null;
    /** p-value of the variable alone (overall test, also for categorical variables with several values). */
    pValue: number | null;
    note: string | null;
}

/** Each variable on its own, strongest first (by R²). */
export function univariate(points: DesignPointDTO[], regressors: RegressorPresentation[], outcome: DesignPointOutcome): DriverRow[] {
    return regressors
        .map((r): DriverRow => {
            const design = buildDesign(points, regressors, [r.id], outcome);
            const row: DriverRow = { regressorId: r.id, label: r.label, transform: r.transform, n: design.points.length, slope: null, rho: null, rhoPValue: null, r2: null, pValue: null, note: null };
            if (design.columns.length === 0) {
                row.note = design.dropped[0]?.reason ?? "no values";
                return row;
            }
            const fit = fitOutcome(design, outcome);
            if (!fit) {
                row.note = "could not be fitted";
                return row;
            }
            row.r2 = fit.r2;
            row.pValue = fit.pValue;
            if (!fit.converged || fit.separated) row.note = "the outcome separates (nearly) perfectly on this variable: slope and p unreliable";
            if (r.transform !== "categorical") {
                row.slope = fit.terms[1] ?? null;
                const s = spearman(design.X.map((x) => x[0]), design.points.map((p) => outcomeValue(p, outcome) as number));
                row.rho = s?.rho ?? null;
                row.rhoPValue = s?.pValue ?? null;
            }
            return row;
        })
        .sort((a, b) => (b.r2 ?? -1) - (a.r2 ?? -1));
}

/** The model with several variables, its collinearity and its warnings. */
export interface MultipleAnalysis {
    design: DesignMatrix;
    fit: OutcomeFit | null;
    /** Variance inflation factor per column (aligned with design.columns). */
    vif: number[];
    warnings: string[];
}

/** Rows per estimated coefficient below which the panel warns. */
export const MIN_POINTS_PER_TERM = 10;
/** Variance inflation factor above which the panel warns. */
export const MAX_VIF = 10;

export function multiple(
    points: DesignPointDTO[],
    regressors: RegressorPresentation[],
    selected: string[],
    outcome: DesignPointOutcome,
    interaction: [string, string] | null = null
): MultipleAnalysis {
    const design = buildDesign(points, regressors, selected, outcome, interaction);
    const warnings: string[] = [];
    const p = design.columns.length + 1;
    if (design.columns.length === 0) {
        warnings.push("No variable varies across these design points.");
        return { design, fit: null, vif: [], warnings };
    }
    if (design.points.length < MIN_POINTS_PER_TERM * p) {
        warnings.push(`${design.points.length} design points for ${p} coefficients: fewer than ${MIN_POINTS_PER_TERM} per coefficient, so estimates are unstable.`);
    }
    const vif = design.columns.length > 1 ? varianceInflation(design.X) : design.columns.map(() => 1);
    vif.forEach((v, j) => {
        if (v > MAX_VIF) warnings.push(`${design.columns[j].label} is strongly collinear with the other variables (VIF ${Number.isFinite(v) ? v.toFixed(1) : "∞"}): its coefficient is unreliable.`);
    });
    const fit = fitOutcome(design, outcome);
    if (!fit) warnings.push("The model could not be fitted: in these design points the variables are collinear or separate the outcome perfectly. Choose fewer variables or more varied design points.");
    else if (!fit.converged || fit.separated) {
        warnings.push("Some design points are fitted at a probability of (nearly) 0 or 1: the variables separate the outcome (nearly) perfectly, so coefficients and p-values are unreliable. Narrow the design points (e.g. one SimSet) or use another outcome.");
    }
    if (outcomeDefinition(outcome).kind === "proportion" && design.points.every((x) => (outcomeValue(x, outcome) ?? 0) === 0)) {
        warnings.push("No design point has any org configs in this group.");
    }
    return { design, fit, vif, warnings };
}

/** The regression variables of a model (empty without a presentation). */
export function regressorsOf(presentation: ModelPresentation | null): RegressorPresentation[] {
    return presentation?.regressors ?? [];
}

/** The design points as CSV: identifiers, the regression variables' raw values and the outcomes. */
export function designPointsCsv(points: DesignPointDTO[], regressors: RegressorPresentation[], presentation: ModelPresentation | null = null): string {
    const metricOutcomes = outcomesFor(presentation).filter((o) => o.id.startsWith("metric:"));
    const quote = (v: any) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["designPoint", "simSets", "agents", ...regressors.filter((r) => r.id !== "agents").map((r) => r.id), "orgConfigs", "runs", "meanShare", "sdShare", "failingShare", "workingShare", ...metricOutcomes.map((o) => o.id), "converged"];
    const lines = points.map((p) =>
        [
            p.id,
            p.simSets.map((s) => s.id).join(" "),
            p.agentCount,
            ...regressors.filter((r) => r.id !== "agents").map((r) => regressorValue(r, p.configuratorParams, p.agentCount)),
            p.orgConfigs,
            p.runs,
            p.meanShare,
            p.sdShare,
            p.failingShare,
            p.workingShare,
            ...metricOutcomes.map((o) => outcomeValue(p, o.id)),
            p.converged
        ]
            .map(quote)
            .join(",")
    );
    return [header.join(","), ...lines].join("\n") + "\n";
}
