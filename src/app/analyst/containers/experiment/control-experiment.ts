import { PairedExperimentOptimiser, PairedExperimentResult } from "aethon-arion-pipeline";
import { modelFor } from "../../functions/models";

/** Result of a paired experiment, as stored in its optimiser state (optimiserData.result). */
export type ControlExperimentResult = PairedExperimentResult;

/**
 * Whether a SimSet is a paired experiment (control and treatment arms): its model's optimiser of that name is a
 * PairedExperimentOptimiser (the generic one, or a model's fixed-intervention subclass such as C1's control experiment).
 */
export const isControlExperiment = (simSet: { modelName?: string; optimiserName?: string } | null | undefined): boolean => {
    const model = modelFor(simSet?.modelName);
    if (!model || !simSet?.optimiserName) return false;
    try {
        return model.getOptimiser(simSet.optimiserName) instanceof PairedExperimentOptimiser;
    } catch {
        return false;
    }
};
