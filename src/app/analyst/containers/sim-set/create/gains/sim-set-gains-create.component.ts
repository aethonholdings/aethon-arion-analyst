import { Component, ChangeDetectionStrategy, Input, OnChanges } from "@angular/core";
import { Router } from "@angular/router";
import { SimSetDTO } from "aethon-arion-pipeline";
import { C1_GAIN_IDS } from "aethon-arion-c1";
import { AnalystService, MatrixPinDTO } from "src/app/analyst/services/analyst.service";
import { ModelService } from "src/app/analyst/services/model.service";
import { fixedValues, gainsSimSetFor } from "src/app/analyst/functions/gains-pin";

/**
 * The "Optimise gains" form (/sim-set/create?pinOrgConfig=<id>): a gradient ascent SimSet that changes only the gains
 * of one org config, on its own random matrices (fixed by its matrixSeed); every other setting is the org config's
 * and locked. Each design point then runs that one organisation, its matrices scaled by the point's gains.
 */
@Component({
    standalone: false,
    selector: "arion-sim-set-gains-create",
    templateUrl: "./sim-set-gains-create.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class SimSetGainsCreateComponent implements OnChanges {
    @Input() orgConfigId!: number;
    pin: MatrixPinDTO | null = null;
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
        this.analystService.getOrgConfigMatrixPin$(this.orgConfigId).subscribe({
            next: (pin) => this.setPin(pin),
            error: (error) => {
                this.loading = false;
                this.loadError = `Org config ${this.orgConfigId} could not be loaded: ${error?.error?.error?.message || error?.message || error}`;
            }
        });
    }

    /** Builds the form from the server's answer (the SimSet only when the matrices can be fixed). */
    setPin(pin: MatrixPinDTO): void {
        this.loading = false;
        this.pin = pin;
        this.simSet = pin.pinnable ? gainsSimSetFor(pin) : null;
        if (this.simSet) {
            this.lockedValues = fixedValues(this.simSet);
            this.locked = Object.keys(this.lockedValues).filter((id) => !C1_GAIN_IDS.includes(id));
        }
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
        this.analystService.createSimSet$(this.simSet).subscribe({
            next: (created) => {
                this.creating = false;
                this.router.navigate(["/sim-set", created.id]);
            },
            error: (error) => {
                this.creating = false;
                this.errors = [error?.error?.error?.message || error?.message || "SimSet creation failed"];
            }
        });
    }
}
