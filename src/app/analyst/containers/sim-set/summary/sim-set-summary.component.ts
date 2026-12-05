import { presentationFor } from "src/app/analyst/functions/presentation";
import { Component, Input, OnChanges, ChangeDetectionStrategy } from "@angular/core";
import { SimSetDTO } from "aethon-arion-pipeline";
import { ShapedStep } from "src/app/analyst/functions/sim-set-shape";
import { performanceLabel } from "src/app/analyst/functions/presentation";
import {
    fixedSettings,
    optimiserSettings,
    Outcome,
    outcome,
    ParameterFound,
    parametersFound,
    plainName,
    Setting,
    SettingGroup,
    simulationSettings,
    StopReason,
    stopReason,
    SummaryKind,
    summaryKind
} from "src/app/analyst/functions/summary";

/**
 * The SimSet Summary tab (SimSet views B0 to B5). A host: the header, settings and technical sections are shared;
 * the outcome block depends on the model and optimiser (`summaryKind`): gradient ascent (improvement, stop reason,
 * performance by step, parameters found), control experiment (the paired effect of the control step), or none for a
 * model or optimiser without one (generic).
 */
@Component({
    standalone: false,
    selector: "arion-sim-set-summary",
    templateUrl: "./sim-set-summary.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class SimSetSummaryComponent implements OnChanges {
    @Input() simSet!: SimSetDTO;
    @Input() steps: ShapedStep[] = [];

    kind: SummaryKind = "generic";
    stop: StopReason | null = null;
    result: Outcome | null = null;
    found: ParameterFound[] = [];
    fixed: SettingGroup[] = [];
    optimiser: Setting[] = [];
    simulation: Setting[] = [];
    chartPoints: { x: number; y: number }[] = [];
    performanceName = "Performance";
    optimiserName = "–";
    configuratorName = "–";
    started: Date | null = null;
    finished: Date | null = null;

    ngOnChanges(): void {
        if (!this.simSet) return;
        const s = this.simSet;
        this.kind = summaryKind(s);
        this.performanceName = performanceLabel(s.modelName);
        this.optimiserName = plainName(s.optimiserName, s.modelName);
        this.configuratorName = plainName(s.configuratorName, s.modelName);
        this.stop = stopReason(s, this.steps);
        this.result = this.kind === "gradient-ascent" ? outcome(this.steps) : null;
        this.chartPoints = (this.result?.series ?? []).map((p) => ({ x: p.stepCount, y: p.performance }));
        this.found = this.kind === "gradient-ascent" ? parametersFound(s, this.steps) : [];
        this.fixed = fixedSettings(s, this.steps);
        this.optimiser = optimiserSettings(s);
        this.simulation = simulationSettings(s);
        const states: any[] = s.optimiserStates ?? [];
        const times = (key: "start" | "end") => states.map((o) => (o[key] ? new Date(o[key]).getTime() : NaN)).filter((t) => !isNaN(t));
        this.started = times("start").length ? new Date(Math.min(...times("start"))) : null;
        this.finished = s.state === "completed" && times("end").length ? new Date(Math.max(...times("end"))) : null;
    }

    /** The paired experiment's intervention: as stored with its state, else the board control step (C1 experiments before the generic one). */
    get interventionLabel(): string {
        const p: any = this.simSet?.optimiserParams ?? {};
        const stored = (this.simSet?.optimiserStates?.[0] as any)?.optimiserData?.intervention?.label;
        return stored ?? (p.intervention ? presentationFor(this.simSet?.modelName)?.interventions?.find((i) => i.id === p.intervention)?.label ?? p.intervention : "Board control step");
    }

    /** The paired experiment's result, from its single optimiser state. */
    get experiment(): any {
        return (this.simSet?.optimiserStates?.[0] as any)?.optimiserData?.result ?? null;
    }

    get maxSteps(): number | null {
        return (this.simSet?.optimiserParams as any)?.iterations?.max ?? null;
    }

    /** "2 h 15 min", "14 min", "45 s". */
    elapsed(): string {
        if (!this.started) return "–";
        const end = this.finished ?? new Date();
        const s = Math.max(0, Math.round((end.getTime() - this.started.getTime()) / 1000));
        if (s < 60) return `${s} s`;
        if (s < 3600) return `${Math.round(s / 60)} min`;
        return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
    }

    percent(value: number | null, digits: number = 2): string {
        return value === null ? "–" : `${value > 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;
    }
}
