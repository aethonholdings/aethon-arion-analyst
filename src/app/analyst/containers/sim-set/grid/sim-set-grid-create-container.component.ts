import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { apiError } from "src/app/analyst/functions/experiments";
import { ParameterPresentation, SimSetDTO, getPath } from "aethon-arion-pipeline";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { modelFor, presentationOf } from "src/app/analyst/functions/models";
import { formatValue } from "src/app/analyst/functions/presentation";
import { axisValues, GridAxis, GridCell, gridCells, gridParameters, gridSimSetFor, MAX_GRID_SIMSETS, templateConfig } from "src/app/analyst/functions/parameter-grid";

/**
 * Parameter grid (/experiment/new/grid?from=<SimSet id>; without one, pick the template SimSet): one SimSet per combination of values of up to three parameters,
 * every other setting copied from a template SimSet. Any model and any optimiser: a paired experiment's
 * configuration or a gradient ascent's parameter space takes the values. Typical use: a grid of paired experiments
 * over organisation parameters, to see how the response to an intervention depends on them (Design points page).
 */
@Component({
    standalone: false,
    selector: "arion-sim-set-grid-create-container",
    templateUrl: "./sim-set-grid-create-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class SimSetGridCreateContainerComponent implements OnInit {
    template: SimSetDTO | null = null;
    parameters: ParameterPresentation[] = [];
    axes: GridAxis[] = [];
    prefix: string = "";
    error: string | null = null;
    errors: string[] = [];
    creating: boolean = false;
    progress: { done: number; total: number; current: string } | null = null;
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }, { label: "Parameter grid" }];
    /** Without ?from: the SimSets to choose the template from. */
    simSets: { id: number; description: string; modelName: string }[] | null = null;
    readonly maxSimSets = MAX_GRID_SIMSETS;
    readonly maxAxes = 3;

    constructor(
        private route: ActivatedRoute,
        private router: Router,
        private analystService: AnalystService
    ) {}

    ngOnInit(): void {
        const from = this.route.snapshot.queryParamMap.get("from");
        if (!from) {
            this.analystService.getSimSets$().subscribe({
                next: (simSets: any[]) => (this.simSets = simSets.map((s) => ({ id: s.id, description: s.description, modelName: s.modelName }))),
                error: (error) => (this.error = `SimSets could not be loaded: ${apiError(error)}`)
            });
            return;
        }
        this.analystService.getSimSetSummary$(Number(from)).subscribe({
            next: (simSet: any) => this.setTemplate(simSet),
            error: (error) => (this.error = `SimSet ${from} could not be loaded: ${error?.message ?? error}`)
        });
    }

    setTemplate(simSet: any): void {
        this.template = {
            modelName: simSet.modelName,
            optimiserName: simSet.optimiserName,
            configuratorName: simSet.configuratorName,
            description: simSet.description,
            simConfigParams: simSet.simConfigParams ? { days: simSet.simConfigParams.days, randomStreamType: simSet.simConfigParams.randomStreamType } : undefined,
            optimiserParams: JSON.parse(JSON.stringify(simSet.optimiserParams ?? {}))
        } as SimSetDTO;
        this.breadcrumbs = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }, { label: `Parameter grid from SimSet ${simSet.id}` }];
        this.parameters = gridParameters(presentationOf(simSet.modelName), this.template);
        if (this.parameters.length === 0) {
            this.error = `${simSet.modelName} presents no parameters to vary`;
            return;
        }
        this.prefix = simSet.description ?? "";
        this.addAxis();
    }

    /** Opens the grid with the chosen SimSet as its template. */
    pick(id: number | null): void {
        if (id === null) return;
        this.simSets = null;
        this.router.navigate([], { queryParams: { from: id }, replaceUrl: true });
        this.analystService.getSimSetSummary$(id).subscribe({
            next: (simSet: any) => this.setTemplate(simSet),
            error: (error) => (this.error = `SimSet ${id} could not be loaded: ${apiError(error)}`)
        });
    }

    addAxis(): void {
        const used = new Set(this.axes.map((a) => a.id));
        const next = this.parameters.find((p) => !used.has(p.id));
        if (next && this.axes.length < this.maxAxes) this.axes.push({ id: next.id, text: this.currentText(next.id) });
    }

    removeAxis(i: number): void {
        this.axes.splice(i, 1);
    }

    /** The template's value of a parameter, as the starting text of an axis. */
    currentText(id: string): string {
        const v = getPath(templateConfig(this.template as SimSetDTO), id);
        return v === undefined || v === null ? "" : String(v);
    }

    onParameterChange(axis: GridAxis): void {
        axis.text = this.currentText(axis.id);
    }

    parameter(id: string): ParameterPresentation | undefined {
        return this.parameters.find((p) => p.id === id);
    }

    /** The template's value of a parameter, formatted. */
    templateValue(id: string): string {
        return formatValue(this.template?.modelName, id, getPath(templateConfig(this.template as SimSetDTO), id));
    }

    get parsed(): { axes: { id: string; label: string; values: any[] }[]; problems: string[] } {
        const problems: string[] = [];
        const axes = this.axes.map((a) => {
            const p = this.parameter(a.id);
            const r = axisValues(a, p);
            problems.push(...r.problems);
            return { id: a.id, label: p?.label ?? a.id, values: r.values };
        });
        if (new Set(this.axes.map((a) => a.id)).size !== this.axes.length) problems.push("A parameter is on two axes");
        return { axes, problems };
    }

    get cells(): GridCell[] {
        const { axes, problems } = this.parsed;
        return problems.length ? [] : gridCells(axes, this.prefix);
    }

    /** Problems that prevent creation: values, size, and each SimSet by its optimiser's own rules. */
    problems(): string[] {
        if (!this.template) return [];
        const { problems } = this.parsed;
        if (problems.length) return problems;
        const cells = this.cells;
        if (cells.length === 0) return ["Add a parameter with at least one value"];
        if (cells.length > MAX_GRID_SIMSETS) return [`${cells.length} SimSets: at most ${MAX_GRID_SIMSETS} per grid`];
        let optimiser: any;
        try {
            optimiser = modelFor(this.template.modelName)?.getOptimiser(this.template.optimiserName as string);
        } catch {
            return [`Unknown optimiser ${this.template.optimiserName}`];
        }
        if (!optimiser) return [`Unknown model ${this.template.modelName}`];
        for (const c of cells) {
            const errors: string[] = optimiser.validateParameters(gridSimSetFor(this.template, c).optimiserParams);
            if (errors.length) return errors.map((e) => `${c.name}: ${e}`);
        }
        return [];
    }

    /** Creates the grid as one experiment (all SimSets in one transaction) and opens it. */
    create(): void {
        this.errors = this.problems();
        if (this.errors.length > 0 || !this.template) return;
        const template = this.template;
        const { axes } = this.parsed;
        this.creating = true;
        this.progress = { done: 0, total: this.cells.length, current: `${this.cells.length} SimSets` };
        this.analystService
            .createExperiment$({
                type: "grid",
                modelName: template.modelName,
                params: { template, blocks: [{ axes: axes.map((a) => ({ id: a.id, values: a.values, label: a.label })) }], prefix: this.prefix },
                name: this.prefix.trim() || undefined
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
