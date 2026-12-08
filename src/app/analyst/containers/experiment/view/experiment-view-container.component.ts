import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subscription, switchMap } from "rxjs";
import { ExperimentDTO } from "aethon-arion-pipeline";
import { AnalystService, ExperimentResultSimSetDTO } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { apiError, cellKeys, varyingKeys, experimentRoute, formatValue, Measure, measureValue, Pivot, pivot, resultMeasures, resultsCsv } from "src/app/analyst/functions/experiments";

type Tab = "simSets" | "results" | "params";

/**
 * One experiment: its state and progress, its SimSets with the setting values each stands for (its cell), the
 * results of their latest steps as a table and as a heatmap over one or two settings, and its parameters. Rename,
 * duplicate (edit the parameters, or repeat them) and delete with its SimSets.
 */
@Component({
    standalone: false,
    selector: "arion-experiment-view-container",
    templateUrl: "./experiment-view-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class ExperimentViewContainerComponent implements OnInit, OnDestroy {
    id: number = 0;
    experiment: ExperimentDTO | null = null;
    typeLabel: string = "";
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments", route: ["/experiment"] }];
    tab: Tab = "simSets";
    keys: string[] = [];
    error: string | null = null;
    busy: boolean = false;
    // results
    rows: ExperimentResultSimSetDTO[] = [];
    measures: Measure[] = [];
    resultsLoading: boolean = false;
    rowKey: string | null = null;
    colKey: string | null = null;
    measure: string | null = null;
    table: Pivot | null = null;
    readonly format = formatValue;
    private _subscription?: Subscription;

    constructor(
        private route: ActivatedRoute,
        private router: Router,
        private analystService: AnalystService
    ) {}

    ngOnInit(): void {
        this._subscription = this.route.paramMap
            .pipe(
                switchMap((params) => {
                    this.id = Number(params.get("id"));
                    this.tab = (this.route.snapshot.queryParamMap.get("tab") as Tab) ?? "simSets";
                    return this.analystService.getRefeshTimer$().pipe(switchMap(() => this.analystService.getExperiment$(this.id)));
                })
            )
            .subscribe({
                next: (e) => {
                    const first = !this.experiment || this.experiment.id !== e.id;
                    this.experiment = e;
                    this.keys = cellKeys(e.simSets ?? []);
                    this.breadcrumbs = [{ label: "Experiments", route: ["/experiment"] }, { label: `${e.id} · ${e.name}` }];
                    if (first) {
                        this.analystService.getExperimentTypes$(e.modelName).subscribe({ next: (types) => (this.typeLabel = types.find((t) => t.id === e.type)?.label ?? e.type), error: () => (this.typeLabel = e.type) });
                        if (this.tab === "results") this.loadResults();
                    }
                    this.error = null;
                },
                error: (error) => (this.error = `Experiment ${this.id} could not be loaded: ${apiError(error)}`)
            });
    }

    ngOnDestroy(): void {
        this._subscription?.unsubscribe();
    }

    select(tab: Tab): void {
        this.tab = tab;
        this.router.navigate([], { queryParams: { tab: tab === "simSets" ? null : tab }, queryParamsHandling: "merge", replaceUrl: true });
        if (tab === "results" && this.rows.length === 0) this.loadResults();
    }

    loadResults(): void {
        this.resultsLoading = true;
        this.analystService.getExperimentResults$(this.id).subscribe({
            next: (r) => {
                this.rows = r.simSets;
                this.measures = resultMeasures(this.rows);
                // default rows and columns: the settings that vary, most values first
                const keys = cellKeys(this.rows);
                const varying = varyingKeys(this.rows);
                this.rowKey = this.rowKey && keys.includes(this.rowKey) ? this.rowKey : varying[0] ?? keys[0] ?? null;
                this.colKey = this.colKey && keys.includes(this.colKey) ? this.colKey : varying[1] ?? null;
                // default: a paired experiment's effect, else the first measure
                const preferred = this.measures.find((m) => m.id === "result.delta") ?? this.measures[0];
                this.measure = this.measure && this.measures.some((m) => m.id === this.measure) ? this.measure : preferred?.id ?? null;
                this.pivotChanged();
                this.resultsLoading = false;
            },
            error: (error) => {
                this.resultsLoading = false;
                this.error = `Results could not be loaded: ${apiError(error)}`;
            }
        });
    }

    pivotChanged(): void {
        this.table = this.rowKey && this.measure ? pivot(this.rows, this.rowKey, this.colKey === this.rowKey ? null : this.colKey, this.measure) : null;
    }

    value(row: ExperimentResultSimSetDTO, m: Measure): string {
        const v = measureValue(row, m.id);
        return v === null ? "-" : m.share ? `${(v * 100).toFixed(1)}%` : formatValue(v);
    }

    measureLabel(id: string | null): string {
        return this.measures.find((m) => m.id === id)?.label ?? "";
    }

    pivotText(v: number | null): string {
        if (v === null) return "-";
        return this.measures.find((m) => m.id === this.measure)?.share ? `${(v * 100).toFixed(1)}%` : formatValue(v);
    }

    /** Cell background: the value's place between the table's minimum and maximum, as primary colour opacity. */
    heat(v: number | null): string {
        if (v === null || !this.table || this.table.min === null || this.table.max === null) return "transparent";
        const t = this.table.max === this.table.min ? 0.5 : (v - this.table.min) / (this.table.max - this.table.min);
        return `color-mix(in oklab, var(--color-primary, oklch(0.6 0.15 250)) ${Math.round(10 + 60 * t)}%, transparent)`;
    }

    downloadCsv(): void {
        const blob = new Blob([resultsCsv(this.rows, this.measures)], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `experiment-${this.id}-results.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    done(): number {
        const p = this.experiment?.progress;
        return p && p.simSets > 0 ? (p.completed + p.failed) / p.simSets : 0;
    }

    paramsText(): string {
        return JSON.stringify(this.experiment?.params ?? {}, null, 2);
    }

    rename(): void {
        const e = this.experiment;
        if (!e) return;
        const name = window.prompt("Experiment name", e.name);
        if (name === null || name.trim() === "" || name.trim() === e.name) return;
        this.analystService.renameExperiment$(this.id, { name: name.trim() }).subscribe({
            next: (updated) => (this.experiment = { ...e, name: updated.name }),
            error: (error) => (this.error = `The experiment could not be renamed: ${apiError(error)}`)
        });
    }

    /** Opens the generic parameters page with this experiment's parameters (types configured there), else repeats it. */
    duplicate(): void {
        const e = this.experiment;
        if (!e) return;
        // types without a form of their own are configured on the generic page, which takes ?from=
        if (experimentRoute(e.type, e.modelName).route.length === 2) {
            this.router.navigate(["/experiment/new", e.type], { queryParams: { from: e.id } });
            return;
        }
        if (!window.confirm(`Create a new experiment with the same parameters (${e.simSets?.length ?? 0} SimSets)?`)) return;
        this.busy = true;
        this.analystService.duplicateExperiment$(this.id).subscribe({
            next: (copy) => {
                this.busy = false;
                this.router.navigate(["/experiment", copy.id]);
            },
            error: (error) => {
                this.busy = false;
                this.error = `The experiment could not be duplicated: ${apiError(error)}`;
            }
        });
    }

    delete(): void {
        const e = this.experiment;
        if (!e) return;
        if (!window.confirm(`Delete experiment ${e.id} and its ${e.simSets?.length ?? 0} SimSets with all their results? This cannot be undone.`)) return;
        this.busy = true;
        this.analystService.deleteExperiment$(this.id).subscribe({
            next: () => this.router.navigate(["/experiment"]),
            error: (error) => {
                this.busy = false;
                this.error = `The experiment could not be deleted: ${apiError(error)}`;
            }
        });
    }
}
