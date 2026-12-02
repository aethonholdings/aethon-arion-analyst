import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { Router } from "@angular/router";
import { RegressorPresentation } from "aethon-arion-pipeline";
import { AnalystService, DesignPointDTO } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { presentationFor } from "src/app/analyst/functions/presentation";
import { designPointsCsv, filterDesignPoints, regressorsOf } from "src/app/analyst/functions/design-points";
import { regressorValue } from "aethon-arion-pipeline";

type SortKey = "id" | "agentCount" | "ratio" | "orgConfigs" | "meanShare" | "failingShare" | "workingShare";

/**
 * Design points (/design-point): every parameter set run to convergence, with its org configs' outcomes as shares of
 * the performance ceiling, the Drivers of performance panel over the design points shown, and a CSV export.
 */
@Component({
    standalone: false,
    selector: "arion-design-point-index-container",
    templateUrl: "./design-point-index-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class DesignPointIndexContainerComponent implements OnInit {
    readonly modelName = "C1";
    breadcrumbs: Breadcrumb[] = [{ label: "Design points" }];
    all: DesignPointDTO[] = [];
    shown: DesignPointDTO[] = [];
    regressors: RegressorPresentation[] = regressorsOf(presentationFor("C1"));
    failingBelow = 0.1;
    workingAbove = 0.8;
    minOrgConfigs = 10;
    simSetId: number | null = null;
    simSets: { id: number; description: string }[] = [];
    loading = true;
    error: string | null = null;
    sortKey: SortKey = "id";
    sortAscending = true;

    constructor(
        private analystService: AnalystService,
        private router: Router
    ) {}

    ngOnInit(): void {
        this.analystService.getDesignPoints$(this.modelName).subscribe({
            next: (index) => {
                this.loading = false;
                this.all = index.designPoints;
                this.failingBelow = index.failingBelow;
                this.workingAbove = index.workingAbove;
                const simSets = new Map<number, string>();
                for (const p of this.all) for (const s of p.simSets) simSets.set(s.id, s.description);
                this.simSets = [...simSets.entries()].sort((a, b) => a[0] - b[0]).map(([id, description]) => ({ id, description }));
                this.applyFilter();
            },
            error: (error) => {
                this.loading = false;
                this.error = error?.error?.error?.message || error?.message || "The design points could not be loaded";
            }
        });
    }

    applyFilter(): void {
        this.shown = this.sorted(filterDesignPoints(this.all, { modelName: this.modelName, minOrgConfigs: this.minOrgConfigs ?? 0, simSetId: this.simSetId }));
    }

    ratio(p: DesignPointDTO): number {
        const r = this.regressors.find((x) => x.id === "judgmentIncentiveRatio");
        return r ? Number(regressorValue(r, p.configuratorParams, p.agentCount)) : NaN;
    }

    sortBy(key: SortKey): void {
        this.sortAscending = this.sortKey === key ? !this.sortAscending : key === "id";
        this.sortKey = key;
        this.shown = this.sorted(this.shown);
    }

    private sorted(points: DesignPointDTO[]): DesignPointDTO[] {
        const value = (p: DesignPointDTO): number => {
            const v = this.sortKey === "ratio" ? this.ratio(p) : (p as any)[this.sortKey];
            return v === null || v === undefined || !Number.isFinite(v) ? -Infinity : v;
        };
        const sign = this.sortAscending ? 1 : -1;
        return [...points].sort((a, b) => sign * (value(a) - value(b)) || a.id - b.id);
    }

    sortMark(key: SortKey): string {
        return this.sortKey === key ? (this.sortAscending ? " ▲" : " ▼") : "";
    }

    openDesignPoint(id: number): void {
        this.router.navigate(["/design-point", id]);
    }

    /** Downloads the design points shown as CSV. */
    downloadCsv(): void {
        const blob = new Blob([designPointsCsv(this.shown, this.regressors)], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "design-points.csv";
        a.click();
        URL.revokeObjectURL(url);
    }

    percent(v: number | null): string {
        return v === null || v === undefined ? "–" : `${(100 * v).toFixed(1)}%`;
    }

    scientific(v: any): string {
        const n = Number(v);
        return Number.isFinite(n) ? n.toExponential(2) : "–";
    }
}
