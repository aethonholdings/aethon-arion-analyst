import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { SimSetDTO } from "aethon-arion-pipeline";
import { catchError, concatMap, from, map, of, toArray } from "rxjs";
import {
    combinations,
    currentStructure,
    MAX_AGENTS,
    simSetFor,
    StructureCombination,
    StructureRange,
    supportsStructureRange
} from "src/app/analyst/functions/structure-range";
import { Views } from "src/app/analyst/constants/analyst.constants";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { ModelService } from "src/app/analyst/services/model.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";

@Component({
    standalone: false,
    selector: "arion-sim-set-create-container",
    templateUrl: "./sim-set-create-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-create-container.component.scss"]
})
export class SimSetCreateContainerComponent implements OnInit {
    simSet: SimSetDTO = {} as SimSetDTO;
    views = Views;
    breadcrumbs: Breadcrumb[] = [{ label: "SimSets", route: ["/sim-set"] }, { label: "Create New SimSet" }];
    isCloning: boolean = false;
    errors: string[] = [];
    /** Create one SimSet per combination of spans and layers in a range instead of a single SimSet. */
    rangeOn: boolean = false;
    range: StructureRange | null = null;
    creating: boolean = false;
    readonly maxAgents = MAX_AGENTS;

    constructor(
        private analystService: AnalystService,
        private router: Router,
        private activatedRoute: ActivatedRoute,
        private modelService: ModelService
    ) {}

    ngOnInit() {
        const cloneId = this.activatedRoute.snapshot.queryParamMap.get("cloneId");

        if (cloneId) {
            this.isCloning = true;
            this.breadcrumbs = [{ label: "SimSets", route: ["/sim-set"] }, { label: `Clone SimSet ${cloneId}` }];

            // Load the simSet to clone
            // the summary carries the settings without the org config tensors
            this.analystService.getSimSetSummary$(Number(cloneId)).subscribe((simSet) => {
                // Remove the ID so it creates a new one, and the results and version, which a new SimSet has none of
                const { id, optimiserStates, version, currentOptimiserStateId, ...simSetWithoutId } = simSet as any;

                // Update description to indicate it's a clone
                this.simSet = {
                    ...simSetWithoutId,
                    description: `Clone of SimSet ${cloneId}: ${simSet.description || ""}`,
                    state: "pending" // Reset state
                } as SimSetDTO;
            });
        }
    }

    /** Whether the range option applies (the model's parameter space has spans and layers). */
    get rangeAvailable(): boolean {
        return supportsStructureRange(this.simSet);
    }

    toggleRange(on: boolean): void {
        this.rangeOn = on;
        if (on && !this.range) {
            const current = currentStructure(this.simSet);
            this.range = { spansMin: current.spans, spansMax: current.spans, layersMin: current.layers, layersMax: current.layers };
        }
    }

    /** The combinations the range creates (and those too large to create). */
    get combinations(): StructureCombination[] {
        return this.range ? combinations(this.range) : [];
    }

    get creatable(): StructureCombination[] {
        return this.combinations.filter((c) => !c.tooLarge);
    }

    /** Estimated database growth per optimiser step of all the SimSets the range creates (MB). */
    get totalMbPerStep(): number {
        return Math.round(this.creatable.reduce((sum, c) => sum + c.bytesPerStep, 0) / 1e6);
    }

    createSimSet(): void {
        if (this.rangeOn) {
            this.createRange();
            return;
        }
        // validate with the same optimiser rules the server applies, before submitting
        this.errors = this.validate();
        if (this.errors.length > 0) return;
        this.analystService.createSimSet$(this.simSet).subscribe({
            next: (response) => this.router.navigate(["/sim-set", response.id]),
            error: (error) =>
                (this.errors = [error?.error?.error?.message || error?.message || "SimSet creation failed"])
        });
    }

    /**
     * Creates one SimSet per combination of spans and layers in the range (combinations above MAX_AGENTS are left
     * out), one after another; opens the SimSet list when all were created, else lists the ones that failed.
     */
    createRange(): void {
        this.errors = [];
        const todo = this.creatable;
        if (todo.length === 0) {
            this.errors = [`The range creates no SimSet: check the bounds (at most ${MAX_AGENTS} agents per SimSet)`];
            return;
        }
        for (const c of todo) {
            const problems = this.validate(simSetFor(this.simSet, c.spans, c.layers));
            if (problems.length > 0) {
                this.errors = problems.map((p) => `span ${c.spans}, layers ${c.layers}: ${p}`);
                return;
            }
        }
        this.creating = true;
        from(todo)
            .pipe(
                concatMap((c) =>
                    this.analystService.createSimSet$(simSetFor(this.simSet, c.spans, c.layers)).pipe(
                        map(() => null as string | null),
                        catchError((error) =>
                            of(`span ${c.spans}, layers ${c.layers}: ${error?.error?.error?.message || error?.message || "creation failed"}`)
                        )
                    )
                ),
                toArray()
            )
            .subscribe((outcomes) => {
                this.creating = false;
                const failed = outcomes.filter((o): o is string => o !== null);
                if (failed.length === 0) {
                    this.router.navigate(["/sim-set"]);
                } else {
                    this.errors = [`${todo.length - failed.length} of ${todo.length} SimSets created; these failed:`, ...failed];
                }
            });
    }

    /** Problems with the current optimiser parameters (empty when valid). */
    validate(simSet: SimSetDTO = this.simSet): string[] {
        const model = this.modelService.getModels().find((m) => m.name === simSet.modelName);
        if (!model) return [`Unknown model ${simSet.modelName}`];
        const optimiser = simSet.optimiserName ? model.getOptimiser(simSet.optimiserName) : model.getDefaultOptimiser();
        return optimiser.validateParameters(simSet.optimiserParams);
    }
}
