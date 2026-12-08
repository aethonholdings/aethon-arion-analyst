import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { finalize } from "rxjs";
import { InterventionPresentation, PAIRED_EXPERIMENT_OPTIMISER } from "aethon-arion-pipeline";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { SpinnerService } from "src/app/root/components/spinner/spinner.service";
import { modelFor, modelNames, presentationOf } from "src/app/analyst/functions/models";
import { apiError } from "src/app/analyst/functions/experiments";
import { applyFields, fieldProblems, groupFields, ParameterField, parameterFields } from "src/app/analyst/functions/parameter-form";

/** The experiment's own settings; the configurator settings are the fields. */
export interface ExperimentForm {
    description: string;
    orgConfigs: number;
    days: number;
    intervention: string;
}

/**
 * Configures a paired experiment, for any model with interventions (ModelPresentation.interventions): the
 * configurator settings of an org config (or of an earlier experiment), edited, run as a control arm and a treatment
 * arm that differ only by the chosen intervention, with the chosen number of org configs each. The settings shown are
 * the model's presented parameters; any other setting is kept as it was in the source. Query parameters:
 * orgConfig=<id>, simSet=<id of an earlier experiment>, or model=<name> to start from the configurator's defaults.
 * Creates an experiment of type "paired" (one SimSet).
 */
@Component({
    standalone: false,
    selector: "arion-experiment-create-container",
    templateUrl: "./experiment-create-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class ExperimentCreateContainerComponent implements OnInit {
    form: ExperimentForm | null = null;
    fields: ParameterField[] = [];
    groups: { group: string; fields: ParameterField[] }[] = [];
    interventions: InterventionPresentation[] = [];
    modelName: string = "";
    source: string = "";
    error: string | null = null;
    submitting: boolean = false;
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }, { label: "Paired experiment" }];
    private _base: any = {};

    constructor(
        private route: ActivatedRoute,
        private router: Router,
        private analystService: AnalystService,
        private spinnerService: SpinnerService
    ) {}

    ngOnInit(): void {
        const query = this.route.snapshot.queryParamMap;
        const orgConfigId = query.get("orgConfig");
        const simSetId = query.get("simSet");
        if (orgConfigId) {
            this.analystService.getOrgConfig$(Number(orgConfigId)).subscribe({
                next: (orgConfig: any) => {
                    this.source = `OrgConfig ${orgConfig.id}`;
                    this._load(orgConfig.configuratorParams?.modelName, orgConfig.configuratorParams?.data, orgConfig.simConfigs?.[0]?.days, 100, undefined, `Paired experiment from OrgConfig ${orgConfig.id}`);
                },
                error: (error) => (this.error = `OrgConfig ${orgConfigId} could not be loaded: ${error?.message ?? error}`)
            });
        } else if (simSetId) {
            this.analystService.getSimSetSummary$(Number(simSetId)).subscribe({
                next: (simSet: any) => {
                    this.source = `SimSet ${simSet.id}`;
                    const params = simSet.optimiserParams ?? {};
                    // an earlier experiment's intervention: as stored, or the one its optimiser fixes (C1 control experiments)
                    let intervention: string | undefined = params.intervention;
                    if (!intervention) {
                        try {
                            intervention = (modelFor(simSet.modelName)?.getOptimiser(simSet.optimiserName) as any)?.intervention?.(params)?.id;
                        } catch {
                            intervention = undefined;
                        }
                    }
                    this._load(simSet.modelName, params.config, simSet.simConfigParams?.days, Math.min(2000, (params.orgConfigs ?? 50) * 2), intervention, simSet.description);
                },
                error: (error) => (this.error = `SimSet ${simSetId} could not be loaded: ${error?.message ?? error}`)
            });
        } else {
            // the model's configurator defaults
            const modelName = query.get("model") ?? modelNames()[0];
            let defaults: any = null;
            try {
                defaults = modelFor(modelName)?.getDefaultConfigurator().defaults() ?? null;
            } catch {
                defaults = null;
            }
            this.source = "the configurator's defaults";
            if (defaults) this._load(modelName, defaults, undefined, 30, undefined, `Paired experiment`);
            else this.error = "Open this page from an org config (Paired experiment) or from an earlier experiment.";
        }
    }

    /** The chosen intervention. */
    intervention(): InterventionPresentation | undefined {
        return this.interventions.find((i) => i.id === this.form?.intervention);
    }

    /** The configurator settings the experiment will run (source settings with the form's edits applied). */
    config(): any {
        return applyFields(this._base, this.fields);
    }

    /** Problems that prevent submission (empty when the form is valid), including the optimiser's own checks. */
    problems(): string[] {
        const f = this.form;
        if (!f) return [];
        const problems: string[] = [];
        if (!Number.isInteger(f.orgConfigs) || f.orgConfigs < 2 || f.orgConfigs > 2000) problems.push("Org configs per arm must be a whole number from 2 to 2,000");
        if (!Number.isInteger(f.days) || f.days < 1) problems.push("Days must be a whole number of at least 1");
        problems.push(...fieldProblems(this.fields));
        if (problems.length === 0) {
            try {
                problems.push(...(modelFor(this.modelName)?.getOptimiser(PAIRED_EXPERIMENT_OPTIMISER).validateParameters(this._params()) ?? []));
            } catch (error) {
                problems.push(`${this.modelName} does not run paired experiments`);
            }
        }
        return problems;
    }

    submit(): void {
        if (!this.form || this.problems().length > 0) return;
        this.submitting = true;
        this.spinnerService.show("Creating the experiment...");
        this.analystService
            .createExperiment$({
                type: "paired",
                modelName: this.modelName,
                name: this.form.description || undefined,
                params: { ...this._params(), days: this.form.days, randomStreamType: "random", description: this.form.description }
            })
            .pipe(
                finalize(() => {
                    this.submitting = false;
                    this.spinnerService.hide();
                })
            )
            .subscribe({
                next: (e) => this.router.navigate(["/experiment", e.id]),
                error: (error) => (this.error = `The experiment could not be created: ${apiError(error)}`)
            });
    }

    /** "board.controlStep: false → true" */
    settingsText(settings: { [id: string]: any }): string {
        return Object.entries(settings ?? {}).map(([id, v]) => `${this.fieldLabel(id)} ${JSON.stringify(v)}`).join(", ");
    }

    fieldLabel(id: string): string {
        return presentationOf(this.modelName)?.parameters.find((p) => p.id === id)?.label ?? id;
    }

    private _params() {
        const f = this.form as ExperimentForm;
        return { config: this.config(), orgConfigs: f.orgConfigs, intervention: f.intervention };
    }

    private _load(modelName: string | undefined, data: any, days: number | undefined, orgConfigs: number, intervention: string | undefined, description: string): void {
        if (!data) {
            this.error = `${this.source} has no configurator settings`;
            return;
        }
        const presentation = presentationOf(modelName);
        this.interventions = presentation?.interventions ?? [];
        if (!modelName || this.interventions.length === 0) {
            this.error = `${modelName ?? "This model"} declares no interventions to run a paired experiment with`;
            return;
        }
        this.modelName = modelName;
        this._base = JSON.parse(JSON.stringify(data));
        // the intervention sets its own parameters in each arm; a fixed seed is not a setting to edit
        const exclude = [...new Set(this.interventions.flatMap((i) => [...Object.keys(i.control), ...Object.keys(i.treatment)])), "drawSeed", "matrixSeed"];
        this.fields = parameterFields(presentation, data, exclude);
        this.groups = groupFields(this.fields);
        this.form = {
            description,
            orgConfigs,
            days: days ?? 100,
            intervention: this.interventions.some((i) => i.id === intervention) ? (intervention as string) : this.interventions[0].id
        };
    }
}
