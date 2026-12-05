import { formatParameter, ModelPresentation, ParameterPresentation } from "aethon-arion-pipeline";
import { presentationOf } from "./models";

/**
 * Presentation metadata by model name, from the registered model (Model.presentation). A model without one is shown
 * with raw parameter ids and plain values.
 */
export function presentationFor(modelName: string | undefined | null): ModelPresentation | null {
    return presentationOf(modelName);
}

export function parameterPresentation(modelName: string | undefined | null, id: string): ParameterPresentation | undefined {
    return presentationFor(modelName)?.parameters.find((p) => p.id === id);
}

/** A parameter's name for people, or its id. */
export function parameterLabel(modelName: string | undefined | null, id: string): string {
    return parameterPresentation(modelName, id)?.label ?? id;
}

/** A parameter value as text, following the model's presentation. */
export function formatValue(modelName: string | undefined | null, id: string, value: any): string {
    return formatParameter(value, parameterPresentation(modelName, id));
}

/** "Operating profit" for C1, else "Performance". */
export function performanceLabel(modelName: string | undefined | null): string {
    return presentationFor(modelName)?.performanceLabel ?? "Performance";
}
