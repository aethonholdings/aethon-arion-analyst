import { Component, Input, OnChanges, SimpleChanges, ChangeDetectionStrategy } from "@angular/core";
import { Router } from "@angular/router";
import { designPercentiles, ShapedDesignPoint, ShapedReplicate, ShapedStep, RUN_CAP, SIGNIFICANT_Z } from "src/app/analyst/functions/sim-set-shape";
import { formatValue, parameterLabel, performanceLabel } from "src/app/analyst/functions/presentation";

/**
 * A SimSet's org configs by step and design point (SimSet views A1 to A4): each step lists its design points (the
 * centre first, then each parameter moved up and down) with their mean, the paired difference from the centre and
 * its standard error, and a percentile among all design points of the SimSet; the replicates (org configs) of a
 * design point fold out under it. The histogram shows the design point means of one step.
 */
@Component({
    standalone: false,
    selector: "arion-sim-set-org-config-view",
    templateUrl: "./sim-set-org-config-view.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-org-config-view.component.scss"]
})
export class SimSetOrgConfigViewComponent implements OnChanges {
    @Input() stepsData!: ShapedStep[];
    @Input() simSetId!: number;
    @Input() modelName: string | undefined;
    /** Estimated progress of the current step: each unconverged design point shows its share done. */
    @Input() stepProgress:
        | { stepCount: number; maxOrgConfigs?: number; points: { convergenceTestId: number; converged: boolean; fraction: number; runs?: number; orgConfigs?: number }[] }
        | null
        | undefined;
    /** Steps newest first. */
    steps: ShapedStep[] = [];
    percentiles = new Map<number, number | null>();
    /** Design points whose replicates are shown, by convergence test id. */
    open = new Set<number>();
    /** Step whose design point means the histogram shows (default: the latest). */
    histogramStep: number | null = null;
    histogramValues: number[] = [];
    capped: ShapedReplicate[] = [];
    readonly runCap = RUN_CAP;
    readonly significantZ = SIGNIFICANT_Z;

    constructor(private router: Router) {}

    ngOnChanges(changes: SimpleChanges) {
        if (changes["stepsData"] && this.stepsData) {
            this.steps = [...this.stepsData].sort((a, b) => b.stepCount - a.stepCount);
            this.percentiles = designPercentiles(this.stepsData);
            if (this.histogramStep === null || !this.steps.some((s) => s.stepCount === this.histogramStep)) {
                this.histogramStep = this.steps[0]?.stepCount ?? null;
            }
            this.selectHistogramStep(this.histogramStep);
        }
    }

    selectHistogramStep(stepCount: number | null): void {
        this.histogramStep = stepCount === null ? null : Number(stepCount);
        const step = this.steps.find((s) => s.stepCount === this.histogramStep);
        this.histogramValues = (step?.designPoints ?? []).filter((p) => p.mean !== null).map((p) => p.mean as number);
        this.capped = (step?.designPoints ?? []).flatMap((p) => p.replicates.filter((r) => r.atRunCap));
    }

    toggle(point: ShapedDesignPoint): void {
        this.open.has(point.convergenceTestId) ? this.open.delete(point.convergenceTestId) : this.open.add(point.convergenceTestId);
    }

    /** "Centre", "Incentive gain ↑", "Incentive gain ↓", or the data point id. */
    pointLabel(point: ShapedDesignPoint): string {
        if (point.role.kind === "reference") return point.role.id === "x" ? "Centre" : point.role.id === "control" ? "Control" : point.role.id;
        if (point.role.kind === "perturbed") {
            const arrow = point.role.direction === 1 ? " ↑" : point.role.direction === -1 ? " ↓" : "";
            return `${parameterLabel(this.modelName, point.role.id)}${arrow}`;
        }
        return point.role.id === "test" ? "Test" : point.role.id;
    }

    /** The moved parameter's value, e.g. "1.98e-5 per s"; empty for the centre. */
    pointValue(point: ShapedDesignPoint): string {
        return point.role.kind === "perturbed" ? formatValue(this.modelName, point.role.id, point.role.value) : "";
    }

    /** Estimated share done (0 to 100) of an unconverged design point of the current step, else null. */
    pointPercent(step: ShapedStep, point: ShapedDesignPoint): number | null {
        if (!this.stepProgress || step.stepCount !== this.stepProgress.stepCount) return null;
        const p = this.stepProgress.points.find((x) => x.convergenceTestId === point.convergenceTestId);
        return p && !p.converged ? Math.round(100 * p.fraction) : null;
    }

    /** "43,096 results · 108 of 200 org configs" for an unconverged design point of the current step, else null. */
    pointCounts(step: ShapedStep, point: ShapedDesignPoint): string | null {
        if (!this.stepProgress || step.stepCount !== this.stepProgress.stepCount) return null;
        const p = this.stepProgress.points.find((x) => x.convergenceTestId === point.convergenceTestId);
        if (!p || p.converged || p.runs === undefined) return null;
        const max = this.stepProgress.maxOrgConfigs ? ` of ${this.stepProgress.maxOrgConfigs.toLocaleString()}` : "";
        return `${p.runs.toLocaleString()} results · ${(p.orgConfigs ?? 0).toLocaleString()}${max} org configs`;
    }

    get performanceName(): string {
        return performanceLabel(this.modelName);
    }

    navigateToOptimiserState(id: number) {
        this.router.navigate(["/optimiser-state", id]);
    }

    navigateToDesignPoint(id: number) {
        this.router.navigate(["/design-point", id]);
    }

    navigateToOrgConfig(id: number) {
        this.router.navigate(["/org-config", id], { queryParams: { simSetId: this.simSetId } });
    }

    navigateToSimConfig(replicate: ShapedReplicate, step: ShapedStep) {
        this.router.navigate(["/sim-config", replicate.simConfigId], {
            queryParams: { simSetId: this.simSetId, orgConfigId: replicate.orgConfigId, optimiserStateId: step.optimiserStateId }
        });
    }

    trackStep(_i: number, step: ShapedStep): number {
        return step.optimiserStateId;
    }

    trackPoint(_i: number, point: ShapedDesignPoint): number {
        return point.convergenceTestId;
    }
}
