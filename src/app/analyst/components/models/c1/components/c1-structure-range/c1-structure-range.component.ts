import { Component, ChangeDetectionStrategy } from "@angular/core";
import { Router } from "@angular/router";
import { SimSetDTO } from "aethon-arion-pipeline";
import { C1ModelName, C1OptimiserNames } from "aethon-arion-c1";
import { apiError } from "src/app/analyst/functions/experiments";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { ModelService } from "src/app/analyst/services/model.service";
import { c1GradientAscentDefaultOptimiserParams } from "src/app/analyst/components/models/c1/constants/analyst-c1.constants";
import { combinations, MAX_AGENTS, nameFor, simSetFor, StructureCombination, StructureRange } from "src/app/analyst/components/models/c1/functions/structure-range";

/**
 * C1's series form on the SimSet create page (ModelViews.simSetSeries), the "Spans × layers set": one gradient ascent SimSet per combination of spans and layers in a range, every
 * other setting shared, each named by its spans and layers. Combinations above MAX_AGENTS are not created.
 */
@Component({
    standalone: false,
    selector: "arion-c1-structure-range",
    templateUrl: "./c1-structure-range.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class C1StructureRangeComponent {
    /** The shared settings (C1 gradient ascent); spans and layers in it are replaced per combination. */
    simSet: SimSetDTO = {
        modelName: C1ModelName,
        optimiserName: C1OptimiserNames.GRADIENT_ASCENT,
        description: "",
        optimiserParams: c1GradientAscentDefaultOptimiserParams()
    } as SimSetDTO;
    prefix: string = "";
    range: StructureRange = { spansMin: 2, spansMax: 4, layersMin: 2, layersMax: 3 };
    errors: string[] = [];
    creating: boolean = false;
    /** Progress while creating: SimSets done, the total, and the one being created. */
    progress: { done: number; total: number; current: string } | null = null;
    readonly maxAgents = MAX_AGENTS;
    readonly locked = ["spans", "layers"];

    constructor(
        private analystService: AnalystService,
        private router: Router,
        private modelService: ModelService
    ) {}

    get combinations(): StructureCombination[] {
        return combinations(this.range);
    }

    get creatable(): StructureCombination[] {
        return this.combinations.filter((c) => !c.tooLarge);
    }

    name(c: StructureCombination): string {
        return nameFor(c.spans, c.layers, this.prefix);
    }

    /** Estimated database growth per optimiser step of all the SimSets created (MB). */
    get totalMbPerStep(): number {
        return Math.round(this.creatable.reduce((sum, c) => sum + c.bytesPerStep, 0) / 1e6);
    }

    /** Problems with one combination's SimSet, by the optimiser's own rules (empty when valid). */
    validate(simSet: SimSetDTO): string[] {
        const model = this.modelService.getModels().find((m) => m.name === simSet.modelName);
        if (!model) return [`Unknown model ${simSet.modelName}`];
        return model.getOptimiser(simSet.optimiserName as string).validateParameters(simSet.optimiserParams);
    }

    /** Creates the sweep as one experiment (all SimSets in one transaction) and opens it. */
    create(): void {
        this.errors = [];
        const todo = this.creatable;
        if (todo.length === 0) {
            this.errors = [`The ranges create no SimSet: check them (at most ${MAX_AGENTS} agents per SimSet)`];
            return;
        }
        for (const c of todo) {
            const problems = this.validate(simSetFor(this.simSet, c.spans, c.layers, this.prefix));
            if (problems.length > 0) {
                this.errors = problems.map((p) => `${this.name(c)}: ${p}`);
                return;
            }
        }
        this.creating = true;
        this.progress = { done: 0, total: todo.length, current: `${todo.length} SimSets` };
        this.analystService
            .createExperiment$({
                type: "c1-structure-sweep",
                modelName: C1ModelName,
                params: {
                    template: this.simSet,
                    spans: { min: this.range.spansMin, max: this.range.spansMax },
                    layers: { min: this.range.layersMin, max: this.range.layersMax },
                    prefix: this.prefix
                }
            })
            .subscribe({
                next: (e) => {
                    this.creating = false;
                    this.progress = null;
                    this.router.navigate(["/experiment", e.id]);
                },
                error: (error) => {
                    this.creating = false;
                    this.progress = null;
                    this.errors = [`Nothing was created: ${apiError(error)}`];
                }
            });
    }
}
