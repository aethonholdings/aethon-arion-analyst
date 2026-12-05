import { Type } from "@angular/core";
import { C1ModelName } from "aethon-arion-c1";
import { C1BoardComponent } from "./c1/components/c1-board/c1-board.component";
import { C1PlantComponent } from "./c1/components/c1-plant/c1-plant.component";
import { C1ReportingComponent } from "./c1/components/c1-reporting/c1-reporting.component";
import { C1ResultComponent } from "./c1/components/c1-result/c1-result.component";
import { C1ConfiguratorParamsComponent } from "./c1/components/c1-configurator-params/c1-configurator-params.component";
import { C1OptimiserStateComponent } from "./c1/components/c1-optimiser-state/c1-optimiser-state.component";
import { C1OptimiserStateTransitionsComponent } from "./c1/components/c1-optimiser-state-transitions/c1-optimiser-state-transitions.component";
import { C1SimSetComponent } from "./c1/components/c1-sim-set/c1-sim-set.component";
import { C1StructureRangeComponent } from "./c1/components/c1-structure-range/c1-structure-range.component";
import { C1GradientAscentOptimiserParamsComponent } from "./c1/components/c1-gradient-ascent-optimiser-params/c1-gradient-ascent-optimiser-params.component";

/**
 * A model's own view components, which the model-neutral pages host with *arionModelView. Each view takes the inputs
 * (and emits the outputs) named here; a model leaves out the views it has none for, and the host then shows nothing.
 */
export interface ModelViews {
    /** input configuratorParamsDTO */
    configuratorParams?: Type<any>;
    /** input boardDTO */
    board?: Type<any>;
    /** input plantDTO */
    plant?: Type<any>;
    /** input reportingDTO */
    reporting?: Type<any>;
    /** input resultDTO */
    result?: Type<any>;
    /** input optimiserState: the step table of an optimiser state */
    optimiserState?: Type<any>;
    /** input simSet, output selected (an optimiser state id): the steps of a SimSet */
    optimiserStateTransitions?: Type<any>;
    /** input simSet, output simSetChange: the model's part of the SimSet create form */
    simSetCreate?: Type<any>;
    /**
     * inputs gradientAscentParameters, lockedParameters, lockedValues, lockedLabel; output
     * gradientAscentParametersChange: the editor of a gradient ascent's parameter space (forms that build a SimSet)
     */
    gradientAscentParams?: Type<any>;
    /** No inputs: a form that creates a series of SimSets, offered as a tab of the SimSet create page under `label`. */
    simSetSeries?: { label: string; component: Type<any> };
}

const MODEL_VIEWS: { [modelName: string]: ModelViews } = {
    [C1ModelName]: {
        configuratorParams: C1ConfiguratorParamsComponent,
        board: C1BoardComponent,
        plant: C1PlantComponent,
        reporting: C1ReportingComponent,
        result: C1ResultComponent,
        optimiserState: C1OptimiserStateComponent,
        optimiserStateTransitions: C1OptimiserStateTransitionsComponent,
        simSetCreate: C1SimSetComponent,
        gradientAscentParams: C1GradientAscentOptimiserParamsComponent,
        simSetSeries: { label: "Spans × layers set", component: C1StructureRangeComponent }
    }
};

const NONE: ModelViews = {};

export function modelViews(modelName: string | undefined | null): ModelViews {
    return (modelName && MODEL_VIEWS[modelName]) || NONE;
}
