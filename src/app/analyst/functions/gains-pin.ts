import { DomainTypes, GradientAscentParameters, SimSetDTO } from "aethon-arion-pipeline";
import { C1_GAIN_IDS, C1OptimiserNames } from "aethon-arion-c1";
import { c1GradientAscentDefaultOptimiserParams } from "../components/models/c1/constants/analyst-c1.constants";
import { MatrixPinDTO } from "../services/analyst.service";

const flatten = require("flat");

/** Upper bound of the incentive gain range on fixed matrices: high enough for incentive to dominate any judgment draw. */
export const PINNED_INCENTIVE_MAX = 0.001;

/** The name of a gains SimSet: "Gains · org config 6223". */
export function gainsSimSetName(orgConfigId: number): string {
    return `Gains · org config ${orgConfigId}`;
}

/**
 * A gradient ascent SimSet that optimises only the gains of one org config, on its own matrices: it starts from the
 * org config's settings with its matrixSeed (so every design point regenerates the same random draws, scaled by the
 * gains), every other parameter fixed at the org config's value. Gain ranges come from the source SimSet where it
 * optimised them, else the defaults, widened to contain the org config's values; judgment may fall to 0 (no
 * judgment) and incentive rise to PINNED_INCENTIVE_MAX. Iterations come from the source when it was a gradient ascent.
 */
export function gainsSimSetFor(pin: MatrixPinDTO): SimSetDTO {
    if (!pin.pinnable || !pin.source) throw new Error(pin.reason ?? "The org config's matrices cannot be fixed");
    const defaults = c1GradientAscentDefaultOptimiserParams();
    const gradient = pin.source.optimiserName === C1OptimiserNames.GRADIENT_ASCENT ? (pin.source.optimiserParams as GradientAscentParameters) : null;
    const sourceDomains = new Map<string, any>((gradient?.parameterSpace ?? []).map((p) => [p.id, p.domain]));
    const values: { [id: string]: any } = flatten(pin.configuratorParams);
    const parameterSpace = defaults.parameterSpace.map(({ id, domain }) => {
        if (C1_GAIN_IDS.includes(id)) {
            const source = sourceDomains.get(id);
            const range: any = source?.optimise ? source : domain;
            const value = Number(values[id]);
            let min = Math.min(range.min, value);
            let max = Math.max(range.max, value);
            if (id === "gains.judgment") min = 0;
            if (id === "gains.incentive") max = Math.max(max, PINNED_INCENTIVE_MAX);
            return { id, domain: { type: DomainTypes.CONTINUOUS, optimise: true, min, max, derivativeStepSize: range.derivativeStepSize } };
        }
        return { id, domain: { type: domain.type, optimise: false, default: values[id] } };
    }) as GradientAscentParameters["parameterSpace"];
    const optimiserParams: GradientAscentParameters = {
        ...defaults,
        // the source's iteration settings, any it lacks (older SimSets: maxStepFraction) from the defaults
        iterations: { ...defaults.iterations, ...(gradient?.iterations ?? {}) },
        init: { type: "defined", config: JSON.parse(JSON.stringify(pin.configuratorParams)) } as any,
        parameterSpace
    };
    return {
        modelName: pin.modelName,
        optimiserName: C1OptimiserNames.GRADIENT_ASCENT,
        configuratorName: pin.configuratorName,
        description: gainsSimSetName(pin.orgConfigId),
        simConfigParams: { ...pin.source.simConfigParams },
        optimiserParams,
        state: "pending"
    } as unknown as SimSetDTO;
}

/** The fixed (non-gain) parameters of a gains SimSet with their values, for display: id -> value. */
export function fixedValues(simSet: SimSetDTO): { [id: string]: string } {
    const out: { [id: string]: string } = {};
    for (const p of (simSet.optimiserParams as GradientAscentParameters).parameterSpace) {
        if (!p.domain.optimise) out[p.id] = String((p.domain as any).default);
    }
    return out;
}
