import { ExperimentResultSimSetDTO } from "../services/analyst.service";

// -- catalogue ------------------------------------------------------------------------------------------------------

/**
 * Where each experiment type is configured: types with a form of their own open it (with the query it needs);
 * every other type opens the generic page, which edits the type's parameters starting from its defaults.
 */
export function experimentRoute(typeId: string, model: string): { route: any[]; queryParams: { [k: string]: any }; needs?: string } {
    switch (typeId) {
        case "gradient-ascent":
            return { route: ["/experiment/new/gradient-ascent"], queryParams: { model } };
        case "c1-structure-sweep":
            return { route: ["/experiment/new/gradient-ascent"], queryParams: { model, tab: "range" } };
        case "paired":
            return { route: ["/experiment/new/paired"], queryParams: { model } };
        case "grid":
            return { route: ["/experiment/new/grid"], queryParams: {} };
        case "fixed-draws":
            return { route: ["/org-config"], queryParams: {}, needs: "Starts from an org config: open one and choose Optimise gains" };
        default:
            return { route: ["/experiment/new", typeId], queryParams: { model } };
    }
}

export const CATEGORY_LABELS: { [category: string]: string } = {
    optimisation: "Optimisation",
    intervention: "Intervention",
    sweep: "Sweep",
    study: "Study"
};

// -- generic parameter form -----------------------------------------------------------------------------------------

export type ParamFieldKind = "number" | "text" | "boolean" | "numbers" | "texts" | "json";

/** One editable leaf of an experiment type's parameters. */
export interface ParamField {
    path: string;
    group: string;
    label: string;
    kind: ParamFieldKind;
    value: any;
}

const humanise = (key: string): string =>
    key
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[-_]/g, " ")
        .replace(/^./, (c) => c.toUpperCase());

/**
 * The editable leaves of a parameter object: numbers, text and booleans as themselves, lists of numbers or of text as
 * comma separated text, anything else (lists of objects, null) as JSON. Nested objects become groups.
 */
export function paramFields(params: any, prefix: string = "", group: string = ""): ParamField[] {
    const fields: ParamField[] = [];
    for (const [key, value] of Object.entries(params ?? {})) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === "object" && !Array.isArray(value)) {
            fields.push(...paramFields(value, path, path));
            continue;
        }
        let kind: ParamFieldKind;
        let shown: any = value;
        if (typeof value === "number") kind = "number";
        else if (typeof value === "string") kind = "text";
        else if (typeof value === "boolean") kind = "boolean";
        else if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "number")) {
            kind = "numbers";
            shown = value.join(", ");
        } else if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string")) {
            kind = "texts";
            shown = value.join(", ");
        } else {
            kind = "json";
            shown = JSON.stringify(value);
        }
        fields.push({ path, group, label: humanise(key), kind, value: shown });
    }
    return fields;
}

/** The parameters with the fields' values, and the values that could not be read. */
export function applyParamFields(params: any, fields: ParamField[]): { params: any; problems: string[] } {
    const out = JSON.parse(JSON.stringify(params ?? {}));
    const problems: string[] = [];
    for (const f of fields) {
        let value: any;
        const text = String(f.value ?? "").trim();
        switch (f.kind) {
            case "number":
                value = typeof f.value === "number" ? f.value : Number(text);
                if (text === "" || !Number.isFinite(value)) problems.push(`${f.path}: a number`);
                break;
            case "boolean":
                value = !!f.value;
                break;
            case "text":
                value = String(f.value ?? "");
                break;
            case "numbers":
                value = text === "" ? [] : text.split(",").map((v) => Number(v.trim()));
                if (value.some((v: number) => !Number.isFinite(v))) problems.push(`${f.path}: numbers separated by commas`);
                break;
            case "texts":
                value = text === "" ? [] : text.split(",").map((v) => v.trim());
                break;
            default:
                try {
                    value = JSON.parse(text === "" ? "null" : text);
                } catch {
                    problems.push(`${f.path}: not valid JSON`);
                }
        }
        const keys = f.path.split(".");
        let node = out;
        for (const k of keys.slice(0, -1)) node = node[k] = node[k] ?? {};
        node[keys[keys.length - 1]] = value;
    }
    return { params: out, problems };
}

/** Fields by group, in order of first appearance. */
export function groupParamFields(fields: ParamField[]): { group: string; label: string; fields: ParamField[] }[] {
    const groups: { group: string; label: string; fields: ParamField[] }[] = [];
    for (const f of fields) {
        let g = groups.find((x) => x.group === f.group);
        if (!g) groups.push((g = { group: f.group, label: f.group ? f.group.split(".").map(humanise).join(" › ") : "Settings", fields: [] }));
        g.fields.push(f);
    }
    return groups;
}

// -- results --------------------------------------------------------------------------------------------------------

/** A value shown for each SimSet of an experiment. */
export interface Measure {
    id: string;
    label: string;
    share?: boolean;
}

/** The settings that vary between the experiment's SimSets (their cells' keys), in order of first appearance. */
export function cellKeys(simSets: { cell?: { [key: string]: any } | null }[]): string[] {
    const keys: string[] = [];
    for (const s of simSets) for (const k of Object.keys(s.cell ?? {})) if (!keys.includes(k)) keys.push(k);
    return keys;
}

/** The cell keys that take more than one value, most values first (the natural pivot rows and columns). */
export function varyingKeys(simSets: { cell?: { [key: string]: any } | null }[]): string[] {
    const distinct = (k: string) => new Set(simSets.map((s) => JSON.stringify(s.cell?.[k] ?? null))).size;
    return cellKeys(simSets)
        .filter((k) => distinct(k) > 1)
        .sort((a, b) => distinct(b) - distinct(a));
}

const mean = (values: number[]): number | null => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const finite = (v: any): v is number => typeof v === "number" && Number.isFinite(v);

/** The design points a measure is taken over: those of one role (e.g. "test"), or all of the latest step. */
function pointsOf(row: ExperimentResultSimSetDTO, role: string | null) {
    return row.designPoints.filter((d) => role === null || d.role === role);
}

/**
 * Measures the rows offer: the numbers of the optimiser's result (e.g. a paired experiment's effect and interval
 * bounds), then the design points' mean share, failing and working shares and metric means, per role (control, test)
 * when the design points have at most three roles, else averaged over the latest step's design points.
 */
export function resultMeasures(rows: ExperimentResultSimSetDTO[]): Measure[] {
    const measures: Measure[] = [];
    const resultKeys: string[] = [];
    for (const r of rows) for (const [k, v] of Object.entries(r.latestStep?.result ?? {})) if (finite(v) && !resultKeys.includes(k)) resultKeys.push(k);
    for (const k of resultKeys) measures.push({ id: `result.${k}`, label: `Effect: ${humanise(k)}` });
    for (const r of rows) {
        const ci = r.latestStep?.result?.ci95;
        if (Array.isArray(ci) && ci.length === 2 && !measures.some((m) => m.id === "result.ci95.0")) {
            measures.push({ id: "result.ci95.0", label: "Effect: 95% low" }, { id: "result.ci95.1", label: "Effect: 95% high" });
        }
    }
    const roles = [...new Set(rows.flatMap((r) => r.designPoints.map((d) => d.role)).filter((x): x is string => !!x))];
    const scopes: (string | null)[] = roles.length > 0 && roles.length <= 3 ? roles : [null];
    const metricIds = [...new Set(rows.flatMap((r) => r.designPoints.flatMap((d) => Object.keys(d.metrics ?? {}))))];
    for (const scope of scopes) {
        const prefix = scope === null ? "" : `${humanise(scope)}: `;
        const key = scope ?? "*";
        measures.push(
            { id: `dp.${key}.meanShare`, label: `${prefix}Mean share`, share: true },
            { id: `dp.${key}.failingShare`, label: `${prefix}Failing share`, share: true },
            { id: `dp.${key}.workingShare`, label: `${prefix}Working share`, share: true },
            { id: `dp.${key}.orgConfigs`, label: `${prefix}Org configs` }
        );
        for (const m of metricIds) {
            if (rows.some((r) => pointsOf(r, scope).some((d) => finite(d.metrics?.[m]?.mean)))) measures.push({ id: `dp.${key}.metric.${m}`, label: `${prefix}${humanise(m)}` });
        }
    }
    return measures;
}

/** The row's value of a measure (null when it has none). */
export function measureValue(row: ExperimentResultSimSetDTO, id: string): number | null {
    if (id.startsWith("result.")) {
        const path = id.slice("result.".length).split(".");
        let v: any = row.latestStep?.result;
        for (const p of path) v = v?.[p];
        return finite(v) ? v : null;
    }
    const [, role, ...rest] = id.split(".");
    const points = pointsOf(row, role === "*" ? null : role);
    if (rest[0] === "metric") return mean(points.map((d) => d.metrics?.[rest.slice(1).join(".")]?.mean).filter(finite));
    if (rest[0] === "orgConfigs") return points.length ? points.reduce((a, d) => a + (d.orgConfigs ?? 0), 0) : null;
    return mean(points.map((d) => (d as any)[rest[0]]).filter(finite));
}

/** A table of a measure over two settings (or one, with a single column): row and column values and the cells. */
export interface Pivot {
    rowValues: any[];
    colValues: any[];
    cells: (number | null)[][];
    min: number | null;
    max: number | null;
}

const sortValues = (values: any[]): any[] => {
    const unique = [...new Map(values.map((v) => [JSON.stringify(v), v])).values()];
    return unique.every((v) => typeof v === "number") ? unique.sort((a, b) => a - b) : unique.sort((a, b) => String(a).localeCompare(String(b)));
};

/** The measure by the row setting and the column setting (null for one column); several SimSets in a cell are averaged. */
export function pivot(rows: ExperimentResultSimSetDTO[], rowKey: string, colKey: string | null, measure: string): Pivot {
    const value = (r: ExperimentResultSimSetDTO, k: string | null) => (k === null ? "" : r.cell?.[k] ?? null);
    const rowValues = sortValues(rows.map((r) => value(r, rowKey)));
    const colValues = sortValues(rows.map((r) => value(r, colKey)));
    const key = (v: any) => JSON.stringify(v);
    const cells = rowValues.map((rv) =>
        colValues.map((cv) =>
            mean(
                rows
                    .filter((r) => key(value(r, rowKey)) === key(rv) && key(value(r, colKey)) === key(cv))
                    .map((r) => measureValue(r, measure))
                    .filter(finite)
            )
        )
    );
    const all = cells.flat().filter(finite);
    return { rowValues, colValues, cells, min: all.length ? Math.min(...all) : null, max: all.length ? Math.max(...all) : null };
}

/** A setting's value as text: numbers to 3 significant figures (exponent below 0.001). */
export function formatValue(v: any): string {
    if (v === null || v === undefined || v === "") return "-";
    if (typeof v === "number") return Math.abs(v) > 0 && Math.abs(v) < 0.001 ? v.toExponential(2) : Number(v.toPrecision(3)).toLocaleString();
    if (typeof v === "boolean") return v ? "yes" : "no";
    return String(v);
}

/** Rows as CSV: id, description, state, the cell's settings, then each measure. */
export function resultsCsv(rows: ExperimentResultSimSetDTO[], measures: Measure[]): string {
    const keys = cellKeys(rows);
    const esc = (v: any) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["simSetId", "description", "state", ...keys, ...measures.map((m) => m.label)];
    const lines = rows.map((r) => [r.id, r.description, r.state, ...keys.map((k) => r.cell?.[k]), ...measures.map((m) => measureValue(r, m.id))].map(esc).join(","));
    return [header.map(esc).join(","), ...lines].join("\n");
}

/** The message of a failed API request (the server's message, a list of problems joined, else the error's own). */
export function apiError(error: any): string {
    const candidates = [error?.error?.error?.message, error?.error?.message, error?.message, error];
    for (const c of candidates) {
        if (Array.isArray(c) && c.length) return c.join("; ");
        if (typeof c === "string" && c) return c;
    }
    return "The request failed";
}
