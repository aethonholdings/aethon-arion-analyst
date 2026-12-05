import { getPath, ModelPresentation, withOverrides } from "aethon-arion-pipeline";

const flatten = require("flat");

/** One editable configurator setting on a model-neutral form. */
export interface ParameterField {
    id: string;
    label: string;
    description?: string;
    unit?: string;
    group: string;
    kind: "integer" | "number" | "select" | "boolean" | "text";
    options?: { value: string; label: string }[];
    value: any;
}

/**
 * The settings of configurator data as form fields, from the model's presentation (labels, groups, formats, category
 * names) in its order; settings the presentation does not list follow under "Other", by their raw ids. Fields in
 * `exclude` (e.g. those an intervention sets, or a seed) are left out. Model-neutral: any model, with or without a
 * presentation.
 */
export function parameterFields(presentation: ModelPresentation | null, data: any, exclude: string[] = []): ParameterField[] {
    const fields: ParameterField[] = [];
    const seen = new Set<string>();
    const excluded = (id: string) => exclude.some((e) => id === e || id.startsWith(e + "."));
    for (const p of presentation?.parameters ?? []) {
        const value = getPath(data, p.id);
        if (value === undefined || excluded(p.id) || (value !== null && typeof value === "object")) continue;
        seen.add(p.id);
        const options = p.values ? Object.entries(p.values).map(([v, label]) => ({ value: v, label })) : undefined;
        if (options && value !== null && !options.some((o) => o.value === String(value))) options.push({ value: String(value), label: String(value) });
        const kind: ParameterField["kind"] = options
            ? "select"
            : p.format === "boolean" || typeof value === "boolean"
              ? "boolean"
              : p.format === "integer"
                ? "integer"
                : p.format === "text"
                  ? "text"
                  : "number";
        fields.push({ id: p.id, label: p.label, description: p.description, unit: p.unit, group: p.group ?? "Settings", kind, options, value });
    }
    const leaves: { [id: string]: any } = flatten(data ?? {}, { safe: true });
    for (const [id, value] of Object.entries(leaves)) {
        if (seen.has(id) || excluded(id) || Array.isArray(value)) continue;
        const kind: ParameterField["kind"] = typeof value === "boolean" ? "boolean" : typeof value === "number" ? "number" : "text";
        fields.push({ id, label: id, group: "Other", kind, value });
    }
    return fields;
}

/** Fields grouped by heading, in first-appearance order. */
export function groupFields(fields: ParameterField[]): { group: string; fields: ParameterField[] }[] {
    const groups: { group: string; fields: ParameterField[] }[] = [];
    for (const f of fields) {
        let g = groups.find((x) => x.group === f.group);
        if (!g) groups.push((g = { group: f.group, fields: [] }));
        g.fields.push(f);
    }
    return groups;
}

/** The field's value as the configurator expects it (numbers from number inputs, booleans, text). */
export function fieldValue(field: ParameterField): any {
    if (field.kind === "integer" || field.kind === "number") return field.value === "" || field.value === null ? null : Number(field.value);
    if (field.kind === "boolean") return field.value === true || field.value === "true";
    return field.value;
}

/** The base data with the fields' values applied. */
export function applyFields(base: any, fields: ParameterField[]): any {
    return withOverrides(base, Object.fromEntries(fields.map((f) => [f.id, fieldValue(f)])));
}

/** Problems with the fields' values (numbers must be finite; integers whole). */
export function fieldProblems(fields: ParameterField[]): string[] {
    const problems: string[] = [];
    for (const f of fields) {
        const v = fieldValue(f);
        if ((f.kind === "number" || f.kind === "integer") && (v === null || !Number.isFinite(v))) problems.push(`${f.label} must be a number`);
        else if (f.kind === "integer" && !Number.isInteger(v)) problems.push(`${f.label} must be a whole number`);
    }
    return problems;
}
