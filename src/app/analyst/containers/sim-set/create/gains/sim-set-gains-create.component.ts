import { Component, ChangeDetectionStrategy, Input, OnChanges } from "@angular/core";
import { apiError } from "src/app/analyst/functions/experiments";
import { Router } from "@angular/router";
import { SimSetDTO } from "aethon-arion-pipeline";
import { AnalystService, DrawPinDTO } from "src/app/analyst/services/analyst.service";
import { ModelService } from "src/app/analyst/services/model.service";
import { drawPinSimSetFor, fixedValues, rescalingParametersOf } from "src/app/analyst/functions/draw-pin";
import { parameterLabel } from "src/app/analyst/functions/presentation";
import { modelViews } from "src/app/analyst/components/models/model-views";

/**
 * The fixed-draws form (/experiment/new/fixed-draws?pinOrgConfig=<id>), for any model whose configurator can fix its draws: a
 * gradient ascent SimSet that changes only the parameters that rescale one org config's random draws (C1: the gains),
 * on those draws (fixed by its drawSeed); every other setting is the org config's and locked. Each design point then
 * runs that one organisation, its draws rescaled. The parameter space editor is the model's own view
 * (ModelViews.gradientAscentParams), with a plain range table for models without one.
 */
@Component({
    standalone: false,
    selector: "arion-sim-set-gains-create",
    templateUrl: "./sim-set-gains-create.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class SimSetGainsCreateComponent implements OnChanges {
    @Input() orgConfigId!: number;
    pin: DrawPinDTO | null = null;
    rescaling: string[] = [];
    modelViews = modelViews;
    onParametersChange = (parameters: any) => {
        if (this.simSet) this.simSet.optimiserParams = parameters;
    };
    simSet: SimSetDTO | null = null;
    loading: boolean = false;
    loadError: string | null = null;
    errors: string[] = [];
    creating: boolean = false;
    locked: string[] = [];
    lockedValues: { [id: string]: string } = {};

    constructor(
        private analystService: AnalystService,
        private router: Router,
        private modelService: ModelService
    ) {}

    ngOnChanges(): void {
        if (this.orgConfigId === undefined || this.orgConfigId === null) return;
        this.loading = true;
        this.loadError = null;
        this.analystService.getOrgConfigDrawPin$(this.orgConfigId).subscribe({
            next: (pin) => this.setPin(pin),
            error: (error) => {
                this.loading = false;
                this.loadError = `Org config ${this.orgConfigId} could not be loaded: ${error?.error?.error?.message || error?.message || error}`;
            }
        });
    }

    /** Builds the form from the server's answer (the SimSet only when the draws can be fixed). */
    setPin(pin: DrawPinDTO): void {
        this.loading = false;
        this.pin = pin;
        this.rescaling = rescalingParametersOf(pin);
        this.simSet = null;
        if (!pin.pinnable) return;
        try {
            this.simSet = drawPinSimSetFor(pin);
        } catch (error) {
            this.loadError = (error as Error).message;
            return;
        }
        this.lockedValues = fixedValues(this.simSet);
        this.locked = Object.keys(this.lockedValues).filter((id) => !this.rescaling.includes(id));
    }

    /** "Influence gain, Judgment gain and Incentive gain" */
    rescalingLabels(): string {
        const labels = this.rescaling.map((id) => parameterLabel(this.pin?.modelName, id));
        return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}` : labels.join("");
    }

    /** The optimised entries of the parameter space (the plain editor for models without their own). */
    optimised(): any[] {
        return ((this.simSet?.optimiserParams as any)?.parameterSpace ?? []).filter((p: any) => p.domain.optimise);
    }

    label(id: string): string {
        return parameterLabel(this.pin?.modelName, id);
    }

    /** Problems with the SimSet by the optimiser's own rules (empty when valid). */
    validate(): string[] {
        if (!this.simSet) return ["Nothing to create"];
        const model = this.modelService.getModels().find((m) => m.name === this.simSet!.modelName);
        if (!model) return [`Unknown model ${this.simSet.modelName}`];
        return model.getOptimiser(this.simSet.optimiserName as string).validateParameters(this.simSet.optimiserParams);
    }

    create(): void {
        this.errors = this.validate();
        if (this.errors.length > 0 || !this.simSet) return;
        this.creating = true;
        const simSet = this.simSet;
        this.analystService
            .createExperiment$({ type: "fixed-draws", modelName: simSet.modelName, params: { simSet }, name: simSet.description || undefined })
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
}
