import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { SimSetDTO } from "aethon-arion-pipeline";
import { Views } from "src/app/analyst/constants/analyst.constants";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { ModelService } from "src/app/analyst/services/model.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { modelViews } from "src/app/analyst/components/models/model-views";
import { modelNames } from "src/app/analyst/functions/models";
import { apiError } from "src/app/analyst/functions/experiments";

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
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }, { label: "Gradient ascent" }];
    isCloning: boolean = false;
    errors: string[] = [];
    creating: boolean = false;
    /** "single": the SimSet form; "range": a model's series form (ModelViews.simSetSeries; ?tab=range). */
    activeTab: "single" | "range" = "single";
    /** The models' series forms, one tab each. */
    series: { modelName: string; label: string }[] = modelNames()
        .filter((m) => modelViews(m).simSetSeries)
        .map((m) => ({ modelName: m, label: modelViews(m).simSetSeries!.label }));
    seriesModel: string | null = this.series[0]?.modelName ?? null;
    /** ?pinOrgConfig=<id>: the form that varies only the rescaling parameters of that org config, on its own draws. */
    pinOrgConfigId: number | null = null;

    constructor(
        private analystService: AnalystService,
        private router: Router,
        private activatedRoute: ActivatedRoute,
        private modelService: ModelService
    ) {}

    ngOnInit() {
        const cloneId = this.activatedRoute.snapshot.queryParamMap.get("cloneId");
        const pin = this.activatedRoute.snapshot.queryParamMap.get("pinOrgConfig");
        if (pin && Number.isInteger(Number(pin))) {
            this.pinOrgConfigId = Number(pin);
            this.breadcrumbs = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }, { label: `Fixed draws of org config ${pin}` }];
            return;
        }
        if (!cloneId && this.activatedRoute.snapshot.queryParamMap.get("tab") === "range" && this.series.length > 0) this.activeTab = "range";

        if (cloneId) {
            this.isCloning = true;
            this.breadcrumbs = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }, { label: `Clone SimSet ${cloneId}` }];

            // Load the simSet to clone
            // the summary carries the settings without the org config tensors
            this.analystService.getSimSetSummary$(Number(cloneId)).subscribe((simSet) => {
                // Remove the ID so it creates a new one, and the results and version, which a new SimSet has none of
                const { id, optimiserStates, version, currentOptimiserStateId, experimentId, cell, ...simSetWithoutId } = simSet as any;

                // Update description to indicate it's a clone
                this.simSet = {
                    ...simSetWithoutId,
                    description: `Clone of SimSet ${cloneId}: ${simSet.description || ""}`,
                    state: "pending" // Reset state
                } as SimSetDTO;
            });
        }
    }

    /** The chosen model's series form. */
    get seriesComponent(): any {
        return this.seriesModel ? modelViews(this.seriesModel).simSetSeries?.component ?? null : null;
    }

    selectSeries(modelName: string): void {
        this.seriesModel = modelName;
        this.selectTab("range");
    }

    selectTab(tab: "single" | "range"): void {
        this.activeTab = tab;
        this.router.navigate([], { queryParams: { tab: tab === "range" ? "range" : null }, queryParamsHandling: "merge", replaceUrl: true });
    }

    createSimSet(): void {
        // validate with the same optimiser rules the server applies, before submitting
        this.errors = this.validate();
        if (this.errors.length > 0) return;
        this.creating = true;
        // a single gradient ascent is an experiment of one SimSet
        this.analystService
            .createExperiment$({ type: "gradient-ascent", modelName: this.simSet.modelName, params: { simSet: this.simSet }, name: this.simSet.description || undefined })
            .subscribe({
                next: (e) => {
                    this.creating = false;
                    this.router.navigate(["/experiment", e.id]);
                },
                error: (error) => {
                    this.creating = false;
                    this.errors = [apiError(error)];
                }
            });
    }

    /** Problems with the current optimiser parameters (empty when valid). */
    validate(): string[] {
        const model = this.modelService.getModels().find((m) => m.name === this.simSet.modelName);
        if (!model) return [`Unknown model ${this.simSet.modelName}`];
        const optimiser = this.simSet.optimiserName
            ? model.getOptimiser(this.simSet.optimiserName)
            : model.getDefaultOptimiser();
        return optimiser.validateParameters(this.simSet.optimiserParams);
    }
}
