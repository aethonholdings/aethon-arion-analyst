import { SimSetDTO } from "aethon-arion-pipeline";

/**
 * Creating a set of SimSets over a range of spans and layers: one SimSet per combination, identical otherwise.
 *
 * Bounds (2026-11-30 assessment): an org config stores about 28 bytes x agents^2 (the influence tensor holds every
 * pair of agents) and a run takes roughly agents^2 time, so above about 160 agents a SimSet's database growth
 * (210 org configs a step) and run time outgrow the deployment. Combinations above MAX_AGENTS are not created.
 */
export const MAX_AGENTS = 160;
/** Stored bytes of one org config per agent squared (measured on SimSets 5 and 7). */
export const ORG_CONFIG_BYTES_PER_AGENT_SQUARED = 28;
/** New org configs per optimiser step: 30 per design point, about 7 design points. */
export const ORG_CONFIGS_PER_STEP = 210;

export interface StructureRange {
    spansMin: number;
    spansMax: number;
    layersMin: number;
    layersMax: number;
}

export interface StructureCombination {
    spans: number;
    layers: number;
    agents: number;
    /** Database growth per optimiser step (bytes), estimated. */
    bytesPerStep: number;
    /** Above MAX_AGENTS: not created. */
    tooLarge: boolean;
}

/** Agents of a C1 organisation: (S^L - 1) / (S - 1), or L for a span of 1 (both graph types). */
export function agentCount(spans: number, layers: number): number {
    return spans === 1 ? layers : (Math.pow(spans, layers) - 1) / (spans - 1);
}

/** Every combination in the range, spans then layers ascending; empty when the range is invalid. */
export function combinations(range: StructureRange): StructureCombination[] {
    const ok = (v: number) => Number.isInteger(v) && v >= 1;
    if (![range.spansMin, range.spansMax, range.layersMin, range.layersMax].every(ok)) return [];
    if (range.spansMin > range.spansMax || range.layersMin > range.layersMax) return [];
    const result: StructureCombination[] = [];
    for (let spans = range.spansMin; spans <= range.spansMax; spans++) {
        for (let layers = range.layersMin; layers <= range.layersMax; layers++) {
            const agents = agentCount(spans, layers);
            result.push({
                spans,
                layers,
                agents,
                bytesPerStep: ORG_CONFIGS_PER_STEP * ORG_CONFIG_BYTES_PER_AGENT_SQUARED * agents * agents,
                tooLarge: agents > MAX_AGENTS
            });
        }
    }
    return result;
}

/** The generated name of a combination's SimSet: "Span 3 · Layers 4", after the prefix when there is one. */
export function nameFor(spans: number, layers: number, prefix?: string): string {
    const name = `Span ${spans} · Layers ${layers}`;
    return prefix && prefix.trim() ? `${prefix.trim()} · ${name}` : name;
}

/**
 * The SimSet for one combination: a deep copy of the form's SimSet with spans and layers fixed at the combination's
 * values (not optimised), named by nameFor.
 */
export function simSetFor(simSet: SimSetDTO, spans: number, layers: number, prefix?: string): SimSetDTO {
    const copy: any = JSON.parse(JSON.stringify(simSet));
    const space: any[] = copy.optimiserParams?.parameterSpace ?? [];
    for (const [id, value] of [["spans", spans], ["layers", layers]] as [string, number][]) {
        const entry = space.find((p) => p.id === id);
        if (entry) {
            // fixed, as a non-optimised parameter is stored (type and value only): no bounds that could contradict it
            entry.domain = { type: entry.domain?.type ?? "discrete", default: value, optimise: false };
        } else {
            space.push({ id, domain: { type: "discrete", default: value, optimise: false } });
        }
    }
    if (copy.optimiserParams) copy.optimiserParams.parameterSpace = space;
    copy.description = nameFor(spans, layers, prefix);
    return copy as SimSetDTO;
}

/** The form's current spans and layers (parameter space defaults), for the range's starting values. */
export function currentStructure(simSet: SimSetDTO): { spans: number; layers: number } {
    const space: any[] = (simSet.optimiserParams as any)?.parameterSpace ?? [];
    const value = (id: string, fallback: number) => {
        const v = space.find((p) => p.id === id)?.domain?.default;
        return Number.isInteger(v) ? v : fallback;
    };
    return { spans: value("spans", 3), layers: value("layers", 2) };
}

/** Whether the form's SimSet has spans and layers in its parameter space (C1 gradient ascent). */
export function supportsStructureRange(simSet: SimSetDTO): boolean {
    const space: any[] = (simSet.optimiserParams as any)?.parameterSpace ?? [];
    return space.some((p) => p.id === "spans") && space.some((p) => p.id === "layers");
}
