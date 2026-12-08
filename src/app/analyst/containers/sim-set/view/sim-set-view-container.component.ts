import { isControlExperiment } from "../../experiment/control-experiment";
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { SimSetDTO, StateType } from "aethon-arion-pipeline";
import {
    EMPTY,
    Observable,
    Subject,
    catchError,
    filter,
    finalize,
    interval,
    map,
    merge,
    shareReplay,
    switchMap,
    takeUntil,
    tap,
    timer
} from "rxjs";
import { AnalystService, StepProgressDTO } from "src/app/analyst/services/analyst.service";

import { Views } from "src/app/analyst/constants/analyst.constants";
import { SpinnerService } from "src/app/root/components/spinner/spinner.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { shapeSimSet, ShapedStep } from "src/app/analyst/functions/sim-set-shape";

/** How often the SimSet page refreshes the current step's progress while the SimSet runs (ms). */
export const STEP_PROGRESS_MS = 30000;

@Component({
    standalone: false,
    selector: "arion-sim-set-view-container",
    templateUrl: "./sim-set-view-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-view-container.component.scss"]
})
export class SimSetViewContainerComponent implements OnInit, OnDestroy {
    @Input() simSet$!: Observable<SimSetDTO>;
    @Output() selected: EventEmitter<number> = new EventEmitter<number>();
    simSetId: number;
    simSetRefresh$!: Observable<SimSetDTO>;
    stepsData$!: Observable<ShapedStep[]>;
    /** Estimated progress of the current step, every STEP_PROGRESS_MS while the SimSet runs (and once when finished). */
    stepProgress$!: Observable<StepProgressDTO | null>;
    private progressLoaded = false;
    experiment = isControlExperiment;
    refreshing: boolean = false;
    views = Views;
    activeTab: string = "optimiser-steps";
    secondsUntilRefresh: number = 60;
    private destroy$ = new Subject<void>();
    private manualRefresh$ = new Subject<void>();
    /** Version of the SimSet last loaded; null before the first load. */
    private loadedVersion: string | null = null;
    /** The SimSet has completed or failed: its data no longer changes, so it is not polled. */
    finished: boolean = false;
    breadcrumbs: Breadcrumb[] = [];

    constructor(
        private activatedRoute: ActivatedRoute,
        private router: Router,
        private analystService: AnalystService,
        private spinnerService: SpinnerService
    ) {
        const tmp = this.activatedRoute.snapshot.paramMap.get("id");
        if (tmp) {
            this.simSetId = Number.parseInt(tmp);
        } else {
            throw new Error("No simSetId provided");
        }

        this.breadcrumbs = [{ label: "SimSets", route: ["/sim-set"] }, { label: `SimSet ${this.simSetId}` }];
    }

    ngOnInit() {
        // Countdown timer (updates every second)
        interval(1000)
            .pipe(takeUntil(this.destroy$))
            .subscribe(() => {
                this.secondsUntilRefresh = this.secondsUntilRefresh > 0 ? this.secondsUntilRefresh - 1 : 60;
            });

        // Auto-refresh timer (every 60 seconds)
        // auto refresh every 60 s plus manual refreshes; switchMap drops a stale in-flight request, errors are
        // contained so the refresh stream survives, and shareReplay makes every template subscriber share one request
        // Every minute (and on manual refresh): a finished SimSet is not polled at all; a running one is asked for its
        // version, and the summary (no org config tensors) is loaded only when the version changed. switchMap drops a
        // stale in-flight request, errors are contained so the refresh stream survives, and shareReplay makes every
        // template subscriber share one request.
        const load$ = () => {
            setTimeout(() => {
                this.refreshing = true;
                this.secondsUntilRefresh = 60;
            });
            this.spinnerService.show();
            return this.analystService.getSimSetSummary$(this.simSetId).pipe(
                tap((simSet) => {
                    // a SimSet of an experiment: the experiment in the breadcrumbs
                    const experimentId = (simSet as any).experimentId;
                    if (experimentId) this.breadcrumbs = [{ label: "Experiments", route: ["/experiment"] }, { label: `Experiment ${experimentId}`, route: ["/experiment", String(experimentId)] }, { label: `SimSet ${this.simSetId}` }];
                    this.loadedVersion = simSet.version ?? null;
                    this.finished = simSet.state === "completed" || simSet.state === "failed";
                }),
                catchError((error) => {
                    console.error(error);
                    return EMPTY;
                }),
                finalize(() => {
                    this.spinnerService.hide();
                    setTimeout(() => (this.refreshing = false));
                })
            );
        };
        this.simSetRefresh$ = merge(
            this.analystService.getRefeshTimer$().pipe(map(() => false)),
            this.manualRefresh$.pipe(map(() => true))
        ).pipe(
            filter((manual) => manual || this.loadedVersion === null || !this.finished),
            switchMap((manual) => {
                if (manual || this.loadedVersion === null) return load$();
                return this.analystService.getSimSetVersion$(this.simSetId).pipe(
                    switchMap((v) => (v.version === this.loadedVersion ? EMPTY : load$())),
                    catchError(() => EMPTY)
                );
            }),
            shareReplay({ bufferSize: 1, refCount: true }),
            takeUntil(this.destroy$)
        );

        this.stepProgress$ = merge(timer(0, STEP_PROGRESS_MS), this.manualRefresh$).pipe(
            filter(() => !this.finished || !this.progressLoaded),
            switchMap(() =>
                this.analystService.getSimSetStepProgress$(this.simSetId).pipe(
                    tap(() => (this.progressLoaded = true)),
                    catchError(() => EMPTY)
                )
            ),
            shareReplay({ bufferSize: 1, refCount: true }),
            takeUntil(this.destroy$)
        );

        // Process sim-set data for org-config view
        // steps, design points and replicates (shared with the SimSet's org config page)
        this.stepsData$ = this.simSetRefresh$.pipe(map((simSet) => shapeSimSet(simSet)));
    }

    ngOnDestroy() {
        this.destroy$.next();
        this.destroy$.complete();
    }

    manualRefresh() {
        this.secondsUntilRefresh = 60;
        this.manualRefresh$.next();
    }

    deleteSimSet() {
        this.analystService.deleteSimSet$(this.simSetId).subscribe(() => {
            this.router.navigate(["/sim-set"]);
        });
    }

    onSelect(optimiserStateId: number) {
        this.router.navigate(["/optimiser-state", optimiserStateId]);
    }
}
