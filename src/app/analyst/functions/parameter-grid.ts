import { ModelPresentation, ParameterPresentation, SimSetDTO, getPath, setPath } from "aethon-arion-pipeline";

/** Most SimSets one grid creates. */
export const MAX_GRID_SIMSETS = 100;

/** One axis of a grid: a parameter and the values it takes. */
export interface GridAxis {
    id: string;
    /** As typed: comma-separated values. */
    text: string;
}

export interface GridCell {
    /** Parameter id -> value, one per axis. */
    values: { [id: string]: any };
    name: string;
}

/** The parameters a grid can vary: the model's presented parameters that have a value in the template, else every field. */
export function gridParameters(presentation: ModelPresentation | null, template: SimSetDTO): ParameterPresentation[] {
    const config = templateConfig(template);
    const presented = (presentation?.parameters ?? []).filter((p) => {
        const v = getPath(config, p.id);
        return v === undefined || v === null || typeof v !== "object";
    });
    return presented.length ? presented : [];
}

/**
 * The configurator settings a SimSet's optimiser starts from: a paired experiment's config, or a gradient ascent's
 * defined starting configuration with its fixed parameter-space entries applied.
 */
export function templateConfig(simSet: SimSetDTO): any {
    const params: any = simSet.optimiserParams ?? {};
    if (params.config) return params.config;
    let config: any = params.init?.type === "defined" ? params.init.config ?? {} : {};
    for (const p of params.parameterSpace ?? []) {
        if (!p.domain?.optimise && p.domain?.default !== undefined) config = setPath(config, p.id, p.domain.default);
    }
    return config;
}

/** Parses an axis's values by the parameter's format: numbers for numeric formats, booleans, else text. */
export function axisValues(axis: GridAxis, parameter: ParameterPresentation | undefined): { values: any[]; problems: string[] } {
    const parts = axis.text.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
    const problems: string[] = [];
    const label = parameter?.label ?? axis.id;
    const values = parts.map((part) => {
        const format = parameter?.format;
        if (format === "boolean") {
            if (part !== "true" && part !== "false") problems.push(`${label}: "${part}" is not true or false`);
            return part === "true";
        }
        if (format === "integer" || format === "decimal" || format === "scientific" || format === "percent") {
            const n = Number(part);
            if (!Number.isFinite(n)) problems.push(`${label}: "${part}" is not a number`);
            else if (format === "integer" && !Number.isInteger(n)) problems.push(`${label}: "${part}" is not a whole number`);
            return n;
        }
        if (parameter?.values && !(part in parameter.values)) problems.push(`${label}: "${part}" is not one of ${Object.keys(parameter.values).join(", ")}`);
        return part;
    });
    if (values.length === 0) problems.push(`${label}: no values`);
    if (new Set(values.map((v) => JSON.stringify(v))).size !== values.length) problems.push(`${label}: a value is repeated`);
    return { values, problems };
}

/** Every combination of the axes' values, first axis slowest, each named "<prefix> · <label> <value> · …". */
export function gridCells(axes: { id: string; label: string; values: any[] }[], prefix: string): GridCell[] {
    let cells: { [id: string]: any }[] = [{}];
    for (const axis of axes) cells = cells.flatMap((c) => axis.values.map((v) => ({ ...c, [axis.id]: v })));
    if (axes.length === 0) return [];
    return cells.map((values) => {
        const parts = axes.map((a) => `${a.label} ${values[a.id]}`);
        const name = [prefix.trim(), ...parts].filter((s) => s).join(" · ");
        return { values, name };
    });
}

/**
 * The template SimSet with one cell's values applied, model- and optimiser-neutral: a paired experiment's config, or a
 * gradient ascent's parameter space (the entry fixed at the value; added when absent) and, when it starts from a
 * defined configuration, that configuration too. Every other setting is the template's.
 */
export function gridSimSetFor(template: SimSetDTO, cell: GridCell): SimSetDTO {
    const copy: any = JSON.parse(JSON.stringify(template));
    const params: any = copy.optimiserParams ?? {};
    for (const [id, value] of Object.entries(cell.values)) {
        if (params.config) params.config = setPath(params.config, id, value);
        if (Array.isArray(params.parameterSpace)) {
            const entry = params.parameterSpace.find((p: any) => p.id === id);
            const type = typeof value === "number" ? (Number.isInteger(value) && entry?.domain?.type !== "continuous" ? "discrete" : "continuous") : typeof value === "boolean" ? "boolean" : "categorical";
            if (entry) entry.domain = { type: entry.domain?.type ?? type, default: value, optimise: false };
            else params.parameterSpace.push({ id, domain: { type, default: value, optimise: false } });
        }
        if (params.init?.type === "defined" && params.init.config) params.init.config = setPath(params.init.config, id, value);
    }
    copy.optimiserParams = params;
    copy.description = cell.name;
    delete copy.id;
    delete copy.state;
    delete copy.optimiserStates;
    delete copy.currentOptimiserStateId;
    copy.state = "pending";
    return copy as SimSetDTO;
}
