import { Component, EventEmitter, Input, OnChanges, Output, ChangeDetectionStrategy } from "@angular/core";
import { ModelPresentation, RegressorPresentation } from "aethon-arion-pipeline";
import { DesignPointDTO } from "src/app/analyst/services/analyst.service";
import {
    DesignPointOutcome,
    DriverRow,
    MAX_VIF,
    multiple,
    MultipleAnalysis,
    OutcomeDefinition,
    outcomeDefinition,
    outcomesFor,
    outcomeValue,
    outcomeWeight,
    transformedValue,
    univariate
} from "src/app/analyst/functions/design-points";
import { ScatterPoint } from "src/app/analyst/widgets/scatter-chart/scatter-chart.component";

/**
 * "Drivers of performance": which parameters go with a design point outcome across the design points shown. Each
 * variable on its own (slope, Spearman ρ, R²), then all chosen variables together (coefficients, intervals, VIF),
 * with warnings, and a scatter of the outcome against one variable. Associations only: design points come from
 * optimiser paths, not a planned experiment.
 */
@Component({
    standalone: false,
    selector: "arion-design-point-drivers",
    templateUrl: "./design-point-drivers.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class DesignPointDriversComponent implements OnChanges {
    @Input() points: DesignPointDTO[] = [];
    @Input() regressors: RegressorPresentation[] = [];
    @Input() failingBelow: number = 0.1;
    @Input() workingAbove: number = 0.8;
    /** The model's presentation: its metrics are offered as outcomes too. */
    @Input() presentation: ModelPresentation | null = null;
    @Output() designPointClick = new EventEmitter<number>();

    outcomes: OutcomeDefinition[] = outcomesFor(null);
    readonly maxVif = MAX_VIF;
    outcome: DesignPointOutcome = "failingShare";
    selected: string[] = [];
    interactionA: string = "";
    interactionB: string = "";
    scatterX: string = "";
    rows: DriverRow[] = [];
    model: MultipleAnalysis | null = null;
    scatter: ScatterPoint[] = [];
    private _regressorKey = "";

    ngOnChanges(): void {
        this.outcomes = outcomesFor(this.presentation);
        if (!this.outcomes.some((o) => o.id === this.outcome)) this.outcome = "failingShare";
        const key = this.regressors.map((r) => r.id).join(",");
        if (key !== this._regressorKey) {
            this._regressorKey = key;
            this.selected = this.regressors.filter((r) => r.defaultInModel !== false).map((r) => r.id);
            this.scatterX = "";
        }
        this.recompute();
    }

    get numericRegressors(): RegressorPresentation[] {
        return this.regressors.filter((r) => r.transform !== "categorical");
    }

    get outcomeLabel(): string {
        return outcomeDefinition(this.outcome, this.presentation).label;
    }

    get outcomeDescription(): string {
        if (this.outcome === "failingShare") return `Share of org configs below ${Math.round(100 * this.failingBelow)}% of the performance ceiling`;
        if (this.outcome === "workingShare") return `Share of org configs above ${Math.round(100 * this.workingAbove)}% of the performance ceiling`;
        return outcomeDefinition(this.outcome, this.presentation).description;
    }

    /** Values of the outcome are shares (shown as percentages). */
    get outcomePercent(): boolean {
        return outcomeDefinition(this.outcome, this.presentation).percent;
    }

    /** An outcome value as text: a percentage for shares, else a number. */
    outcomeText(v: number | null | undefined): string {
        return this.outcomePercent ? this.percent(v) : this.number(v);
    }

    get proportion(): boolean {
        return outcomeDefinition(this.outcome, this.presentation).kind === "proportion";
    }

    get orgConfigTotal(): number {
        return (this.model?.design.points ?? []).reduce((s, p) => s + outcomeWeight(p, this.outcome), 0);
    }

    isSelected(id: string): boolean {
        return this.selected.includes(id);
    }

    toggle(id: string): void {
        this.selected = this.isSelected(id) ? this.selected.filter((s) => s !== id) : [...this.selected, id];
        this.recompute();
    }

    recompute(): void {
        this.rows = univariate(this.points, this.regressors, this.outcome);
        const interaction: [string, string] | null = this.interactionA && this.interactionB && this.interactionA !== this.interactionB ? [this.interactionA, this.interactionB] : null;
        this.model = multiple(this.points, this.regressors, this.selected, this.outcome, interaction);
        if (!this.scatterX || !this.numericRegressors.some((r) => r.id === this.scatterX)) {
            this.scatterX = this.rows.find((r) => r.transform !== "categorical" && r.r2 !== null)?.regressorId ?? this.numericRegressors[0]?.id ?? "";
        }
        this.buildScatter();
    }

    buildScatter(): void {
        const regressor = this.regressors.find((r) => r.id === this.scatterX);
        if (!regressor) {
            this.scatter = [];
            return;
        }
        this.scatter = this.points
            .map((p) => ({ p, x: transformedValue(regressor, p), y: outcomeValue(p, this.outcome) }))
            .filter(({ x, y }) => Number.isFinite(x) && y !== null && Number.isFinite(y))
            .map(({ p, x, y }) => ({
                x,
                y: y as number,
                weight: outcomeWeight(p, this.outcome),
                group: `${p.agentCount} agent${p.agentCount === 1 ? "" : "s"}`,
                id: p.id,
                label: `Design point ${p.id}: ${this.outcomeLabel} ${this.outcomeText(y)} · ${outcomeWeight(p, this.outcome)} org configs · ${regressor.label} ${regressor.transform === "log10" ? this.number(10 ** x) : this.number(x)}`
            }));
    }

    get scatterXLabel(): string {
        const r = this.regressors.find((x) => x.id === this.scatterX);
        return r ? (r.transform === "log10" ? `log10 ${r.label}` : r.label) : "";
    }

    /** "0.123", "1.2e-5", "–". */
    number(v: number | null | undefined, digits: number = 3): string {
        if (v === null || v === undefined || !Number.isFinite(v)) return "–";
        if (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5)) return v.toExponential(digits - 1);
        return Number(v.toPrecision(digits)).toString();
    }

    percent(v: number | null | undefined): string {
        return v === null || v === undefined || !Number.isFinite(v) ? "–" : `${(100 * v).toFixed(1)}%`;
    }

    pValue(p: number | null | undefined): string {
        if (p === null || p === undefined || !Number.isFinite(p)) return "–";
        return p < 0.001 ? "< 0.001" : p.toFixed(3);
    }

    significant(p: number | null | undefined): boolean {
        return p !== null && p !== undefined && p < 0.05;
    }

    vifOf(index: number): number | null {
        return this.model?.vif[index] ?? null;
    }
}
