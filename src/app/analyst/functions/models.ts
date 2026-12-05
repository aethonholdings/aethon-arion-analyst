import { Model, ModelPresentation } from "aethon-arion-pipeline";
import { C1 } from "aethon-arion-c1";

/**
 * The models the analyst knows, in display order: the one place a model package is registered. Presentation metadata
 * (labels, formats, ceilings, regressors, interventions, metrics) comes from each model's `presentation`; model views
 * are registered in components/models/model-views.ts.
 */
export const MODELS: Model[] = [C1 as unknown as Model];

export function modelFor(modelName: string | undefined | null): Model | null {
    return (modelName && MODELS.find((m) => m.name === modelName)) || null;
}

export function modelNames(): string[] {
    return MODELS.map((m) => m.name);
}

export function presentationOf(modelName: string | undefined | null): ModelPresentation | null {
    return modelFor(modelName)?.presentation ?? null;
}
