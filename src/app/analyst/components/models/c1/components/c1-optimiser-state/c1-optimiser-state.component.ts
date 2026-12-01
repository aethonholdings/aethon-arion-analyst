import { Component, Input, OnChanges, ChangeDetectionStrategy } from "@angular/core";
import { C1ConfiguratorParamData } from "aethon-arion-c1";
import {
    ConfiguratorParamsDTO,
    DataPoint,
    GradientAscentOptimiserData,
    GradientAscentOutput,
    OptimiserStateDTO
} from "aethon-arion-pipeline";

@Component({
    standalone: false,
    selector: "arion-c1-optimiser-state",
    templateUrl: "./c1-optimiser-state.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./c1-optimiser-state.component.scss"]
})
export class C1OptimiserStateComponent implements OnChanges {
    @Input() optimiserState!: OptimiserStateDTO<GradientAscentOptimiserData<C1ConfiguratorParamData>>;
    x!: DataPoint<ConfiguratorParamsDTO<C1ConfiguratorParamData>, GradientAscentOutput> | undefined;
    del!: DataPoint<ConfiguratorParamsDTO<C1ConfiguratorParamData>, GradientAscentOutput>[] | undefined;
    agentCounts: number[] = [];

    // rebuilt on every input change: the container replaces optimiserState on each refresh
    ngOnChanges(): void {
        this.agentCounts = [];
        if (!this.optimiserState?.optimiserData?.dataPoints) return;
        for (let input of this.optimiserState.optimiserData.dataPoints) {
            let agentCount: number;
            input.data.inputs.data.spans > 1
                ? (agentCount =
                      (input.data.inputs.data.spans ** input.data.inputs.data.layers - 1) /
                      (input.data.inputs.data.spans - 1))
                : (agentCount = input.data.inputs.data.layers);
            this.agentCounts.push(agentCount);
        }
        this.x = this.optimiserState.optimiserData.dataPoints.find((dataPoint) => dataPoint.id === "x");
        this.del = this.optimiserState.optimiserData.dataPoints.filter((dataPoint) => dataPoint.id !== "x");
    }

    /**
     * Which side of x a gradient point lies on: "+δ" or "−δ" for numerical parameters (continuous: x ± derivative step;
     * discrete: x ± 1), from the sign of its input change; null for categorical alternatives, whose value row names them.
     */
    side(parameter: DataPoint<ConfiguratorParamsDTO<C1ConfiguratorParamData>, GradientAscentOutput>): string | null {
        const xDelta = parameter.data?.outputs?.xDelta;
        if (typeof xDelta !== "number" || xDelta === 0) return null;
        return xDelta > 0 ? "+δ" : "−δ";
    }
}
