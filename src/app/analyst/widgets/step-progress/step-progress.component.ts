import { Component, Input, ChangeDetectionStrategy } from "@angular/core";

/** The fields of a step progress estimate this widget reads (StepProgressDTO). */
export interface StepProgressView {
    stepCount: number;
    maxSteps: number | null;
    designPoints: number;
    convergedDesignPoints: number;
    fraction: number;
    remainingRuns: number;
    results?: number;
    worstCaseRuns: number;
    resultsPerMinute: number;
    etaMinutes: number | null;
    status: string;
}

/**
 * A SimSet's current step: step number, a progress bar with the estimated share done, design points converged, and
 * either the time left at the current rate or why it is not moving. `compact` fits a table cell.
 */
@Component({
    standalone: false,
    selector: "arion-step-progress",
    templateUrl: "./step-progress.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class StepProgressComponent {
    @Input() progress: StepProgressView | null | undefined;
    @Input() compact: boolean = false;

    get percent(): number {
        return Math.round(100 * Math.max(0, Math.min(1, this.progress?.fraction ?? 0)));
    }

    /** "12 min", "3.5 h", "2.1 days". */
    eta(minutes: number | null): string {
        if (minutes === null) return "–";
        if (minutes < 90) return `${minutes} min`;
        if (minutes < 48 * 60) return `${(minutes / 60).toFixed(1)} h`;
        return `${(minutes / 1440).toFixed(1)} days`;
    }

    /** One line on where the step stands. */
    statusText(p: StepProgressView): string {
        switch (p.status) {
            case "running":
                return p.etaMinutes !== null
                    ? `about ${this.eta(p.etaMinutes)} left at ${p.resultsPerMinute.toLocaleString()} results/min`
                    : `${p.resultsPerMinute.toLocaleString()} results/min`;
            case "waiting":
                return "Waiting: the fleet is working on other SimSets first (work is handed out oldest design point first)";
            case "idle":
                return "Idle: no node is taking work";
            case "pending":
                return "All design points converged; the next step is being prepared";
            case "completed":
                return "Completed";
            case "failed":
                return "Failed";
            default:
                return p.status;
        }
    }

    badge(status: string): string {
        return ({ running: "badge-success", waiting: "badge-warning", idle: "badge-ghost", pending: "badge-info", completed: "badge-ghost", failed: "badge-error" } as any)[status] ?? "badge-ghost";
    }
}
