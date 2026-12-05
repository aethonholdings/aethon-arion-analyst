import { DomainTypes, GradientAscentOptimiser, GradientAscentParameters, Model, SimSetDTO, getPath } from "aethon-arion-pipeline";
import { DrawPinDTO } from "../services/analyst.service";
import { modelFor, presentationOf } from "./models";

/** Iteration settings when the source SimSet was not a gradient ascent. */
export const DEFAULT_ITERATIONS = { learningRate: 0.001, tolerance: 0.001, max: 1000, maxStepFraction: 0.05 };

/** The name of a pinned SimSet: "Gains · org config 6223" (from the rescaling parameters' common prefix) or "Rescaling · org config 6223". */
export function drawPinSimSetName(orgConfigId: number, rescalingParameters: string[] = []): string {
    const prefixes = new Set(rescalingParameters.map((id) => id.split(".")[0]));
    const word = prefixes.size === 1 && rescalingParameters[0]?.includes(".") ? [...prefixes][0] : "Rescaling";
    return `${word.charAt(0).toUpperCase()}${word.slice(1)} · org config ${orgConfigId}`;
}

/** Whether the model's optimiser of that name is a gradient ascent. */
function isGradientAscent(model: Model | null, optimiserName: string | undefined): boolean {
    if (!model || !optimiserName) return false;
    try {
        return model.getOptimiser(optimiserName) instanceof GradientAscentOptimiser;
    } catch {
        return false;
    }
}

/** The parameters that only rescale the fixed draws: from the server's answer, else the model's configurator. */
export function rescalingParametersOf(pin: DrawPinDTO): string[] {
    if (pin.rescalingParameters?.length) return pin.rescalingParameters;
    try {
        return modelFor(pin.modelName)?.getConfigurator(pin.configuratorName).rescalingParameters ?? [];
    } catch {
        return [];
    }
}

/**
 * A gradient ascent SimSet that varies only the parameters that rescale one org config's random draws, on those draws:
 * it starts from the org config's settings with its drawSeed (so every design point regenerates the same draws,
 * rescaled), every other parameter fixed at the org config's value. Model-neutral: the rescaling parameters come from
 * the model's configurator and their default ranges from its presentation. A range is the source SimSet's where it
 * optimised the parameter, widened to the presentation's range and to the org config's value. Iterations come from
 * the source when it was a gradient ascent. Works for any model whose configurator can fix its draws.
 */
export function drawPinSimSetFor(pin: DrawPinDTO): SimSetDTO {
    if (!pin.pinnable || !pin.source) throw new Error(pin.reason ?? "The org config's draws cannot be fixed");
    const model = modelFor(pin.modelName);
    const rescaling = rescalingParametersOf(pin);
    if (rescaling.length === 0) throw new Error(`${pin.modelName}'s configurator declares no parameters that rescale its draws`);
    const presentation = presentationOf(pin.modelName);
    const gradient = isGradientAscent(model, pin.source.optimiserName) ? (pin.source.optimiserParams as GradientAscentParameters) : null;
    const optimiserName = gradient
        ? pin.source.optimiserName
        : model?.optimisers.find((o) => o instanceof GradientAscentOptimiser)?.name;
    if (!optimiserName) throw new Error(`${pin.modelName} has no gradient ascent optimiser`);
    const sourceSpace: GradientAscentParameters["parameterSpace"] = gradient?.parameterSpace ?? [];
    const rescaled = (id: string, sourceDomain: any) => {
        const value = Number(getPath(pin.configuratorParams, id));
        const presented = presentation?.parameters.find((p) => p.id === id)?.range;
        const range: any = sourceDomain?.optimise ? sourceDomain : presented ?? { min: value / 10, max: value * 10, derivativeStepSize: Math.abs(value) / 100 || 1e-6 };
        return {
            id,
            domain: {
                type: DomainTypes.CONTINUOUS,
                optimise: true,
                min: Math.min(range.min, presented?.min ?? range.min, value),
                max: Math.max(range.max, presented?.max ?? range.max, value),
                derivativeStepSize: range.derivativeStepSize
            }
        };
    };
    const parameterSpace = [
        ...sourceSpace.map(({ id, domain }) =>
            rescaling.includes(id) ? rescaled(id, domain) : { id, domain: { type: domain.type, optimise: false, default: getPath(pin.configuratorParams, id) } }
        ),
        ...rescaling.filter((id) => !sourceSpace.some((p) => p.id === id)).map((id) => rescaled(id, null))
    ] as GradientAscentParameters["parameterSpace"];
    const optimiserParams: GradientAscentParameters = {
        // the source's iteration settings, any it lacks (older SimSets: maxStepFraction) from the defaults
        iterations: { ...DEFAULT_ITERATIONS, ...(gradient?.iterations ?? {}) },
        init: { type: "defined", config: JSON.parse(JSON.stringify(pin.configuratorParams)) } as any,
        parameterSpace
    } as GradientAscentParameters;
    return {
        modelName: pin.modelName,
        optimiserName,
        configuratorName: pin.configuratorName,
        description: drawPinSimSetName(pin.orgConfigId, rescaling),
        simConfigParams: { ...pin.source.simConfigParams },
        optimiserParams,
        state: "pending"
    } as unknown as SimSetDTO;
}

/** The fixed parameters of a pinned SimSet with their values, for display: id -> value. */
export function fixedValues(simSet: SimSetDTO): { [id: string]: string } {
    const out: { [id: string]: string } = {};
    for (const p of (simSet.optimiserParams as GradientAscentParameters).parameterSpace) {
        if (!p.domain.optimise) out[p.id] = String((p.domain as any).default);
    }
    return out;
}
