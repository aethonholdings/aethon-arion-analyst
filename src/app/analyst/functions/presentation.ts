import { formatParameter, ModelPresentation, ParameterPresentation } from "aethon-arion-pipeline";
import { C1Presentation } from "aethon-arion-c1";

/**
 * Presentation metadata by model name (SimSet views step B0). Each model package supplies its own; a model without
 * one is shown with raw parameter ids and plain values.
 */
const PRESENTATIONS: { [modelName: string]: ModelPresentation } = {
    [C1Presentation.modelName]: C1Presentation
};

export function presentationFor(modelName: string | undefined | null): ModelPresentation | null {
    return (modelName && PRESENTATIONS[modelName]) || null;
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
