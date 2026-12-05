import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { MetricPresentation, ModelPresentation, RegressorPresentation, regressorValue } from "aethon-arion-pipeline";
import { AnalystService, DesignPointDTO } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { presentationFor } from "src/app/analyst/functions/presentation";
import { modelNames } from "src/app/analyst/functions/models";
import { designPointsCsv, filterDesignPoints, outcomeValue, regressorsOf } from "src/app/analyst/functions/design-points";

/**
 * Design points (/design-point?model=<name>): every parameter set of a model run to convergence, with its org configs'
 * outcomes as shares of the performance ceiling and the model's metrics, the Drivers panel over the design points
 * shown, and a CSV export. Model-neutral: the parameter columns are the model's regression variables and the metric
 * columns its declared metrics (ModelPresentation).
 */
@Component({
    standalone: false,
    selector: "arion-design-point-index-container",
    templateUrl: "./design-point-index-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class DesignPointIndexContainerComponent implements OnInit {
    models: string[] = modelNames();
    modelName: string = this.models[0] ?? "";
    presentation: ModelPresentation | null = null;
    breadcrumbs: Breadcrumb[] = [{ label: "Design points" }];
    all: DesignPointDTO[] = [];
    shown: DesignPointDTO[] = [];
    regressors: RegressorPresentation[] = [];
    metrics: MetricPresentation[] = [];
    failingBelow = 0.1;
    workingAbove = 0.8;
    minOrgConfigs = 10;
    simSetId: number | null = null;
    simSets: { id: number; description: string }[] = [];
    loading = true;
    error: string | null = null;
    /** "id", "agentCount", "orgConfigs", an outcome id ("meanShare", "metric:recovery"…) or "reg:<regressor id>". */
    sortKey: string = "id";
    sortAscending = true;

    constructor(
        private analystService: AnalystService,
        private router: Router,
        private route: ActivatedRoute
    ) {}

    ngOnInit(): void {
        const requested = this.route.snapshot?.queryParamMap?.get("model");
        if (requested && this.models.includes(requested)) this.modelName = requested;
        this.load();
    }

    /** Loads the chosen model's design points. */
    load(): void {
        this.presentation = presentationFor(this.modelName);
        this.regressors = regressorsOf(this.presentation);
        this.metrics = this.presentation?.metrics ?? [];
        this.loading = true;
        this.error = null;
        this.analystService.getDesignPoints$(this.modelName).subscribe({
            next: (index) => {
                this.loading = false;
                this.all = index.designPoints;
                this.failingBelow = index.failingBelow;
                this.workingAbove = index.workingAbove;
                const simSets = new Map<number, string>();
                for (const p of this.all) for (const s of p.simSets) simSets.set(s.id, s.description);
                this.simSets = [...simSets.entries()].sort((a, b) => a[0] - b[0]).map(([id, description]) => ({ id, description }));
                if (this.simSetId !== null && !simSets.has(this.simSetId)) this.simSetId = null;
                this.applyFilter();
            },
            error: (error) => {
                this.loading = false;
                this.error = error?.error?.error?.message || error?.message || "The design points could not be loaded";
            }
        });
    }

    selectModel(): void {
        this.router.navigate([], { queryParams: { model: this.modelName }, replaceUrl: true });
        this.load();
    }

    applyFilter(): void {
        this.shown = this.sorted(filterDesignPoints(this.all, { modelName: this.modelName, minOrgConfigs: this.minOrgConfigs ?? 0, simSetId: this.simSetId }));
    }

    /** The parameter columns: the model's regression variables other than the agent count (a column of its own). */
    get parameterColumns(): RegressorPresentation[] {
        return this.regressors.filter((r) => r.id !== "agents");
    }

    /** A regression variable's raw value for a design point. */
    value(r: RegressorPresentation, p: DesignPointDTO): any {
        return regressorValue(r, p.configuratorParams, p.agentCount);
    }

    /** A raw value as text: scientific for log variables, short numbers otherwise, text for categories. */
    valueText(r: RegressorPresentation, v: any): string {
        if (v === null || v === undefined) return "–";
        if (r.transform === "categorical") return String(v);
        const n = Number(v);
        if (!Number.isFinite(n)) return "–";
        if (r.transform === "log10") return n.toExponential(2);
        return Number.isInteger(n) ? String(n) : Number(n.toPrecision(3)).toString();
    }

    metricText(m: MetricPresentation, p: DesignPointDTO): string {
        const v = outcomeValue(p, `metric:${m.id}`);
        if (v === null) return "–";
        return m.share ? this.percent(v) : Number(v.toPrecision(3)).toString();
    }

    sortBy(key: string): void {
        this.sortAscending = this.sortKey === key ? !this.sortAscending : key === "id";
        this.sortKey = key;
        this.shown = this.sorted(this.shown);
    }

    private sorted(points: DesignPointDTO[]): DesignPointDTO[] {
        const value = (p: DesignPointDTO): number => {
            let v: any;
            if (this.sortKey.startsWith("reg:")) {
                const r = this.regressors.find((x) => x.id === this.sortKey.slice(4));
                v = r ? Number(this.value(r, p)) : NaN;
            } else if (["id", "agentCount", "orgConfigs"].includes(this.sortKey)) v = (p as any)[this.sortKey];
            else v = outcomeValue(p, this.sortKey);
            return v === null || v === undefined || !Number.isFinite(v) ? -Infinity : v;
        };
        const sign = this.sortAscending ? 1 : -1;
        return [...points].sort((a, b) => sign * (value(a) - value(b)) || a.id - b.id);
    }

    sortMark(key: string): string {
        return this.sortKey === key ? (this.sortAscending ? " ▲" : " ▼") : "";
    }

    openDesignPoint(id: number): void {
        this.router.navigate(["/design-point", id]);
    }

    /** Downloads the design points shown as CSV. */
    downloadCsv(): void {
        const blob = new Blob([designPointsCsv(this.shown, this.regressors, this.presentation)], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `design-points-${this.modelName}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    percent(v: number | null): string {
        return v === null || v === undefined ? "–" : `${(100 * v).toFixed(1)}%`;
    }
}
