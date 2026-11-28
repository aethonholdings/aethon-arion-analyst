import { isControlExperiment } from "../../experiment/control-experiment";
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { SimSetDTO, StateType } from "aethon-arion-pipeline";
import {
    EMPTY,
    Observable,
    Subject,
    catchError,
    finalize,
    interval,
    map,
    merge,
    shareReplay,
    switchMap,
    takeUntil
} from "rxjs";
import { AnalystService } from "src/app/analyst/services/analyst.service";

import { Views } from "src/app/analyst/constants/analyst.constants";
import { SpinnerService } from "src/app/root/components/spinner/spinner.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { shapeSimSet, ShapedStep } from "src/app/analyst/functions/sim-set-shape";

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
    experiment = isControlExperiment;
    refreshing: boolean = false;
    views = Views;
    activeTab: string = "optimiser-steps";
    secondsUntilRefresh: number = 60;
    private destroy$ = new Subject<void>();
    private manualRefresh$ = new Subject<void>();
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
        this.simSetRefresh$ = merge(this.analystService.getRefeshTimer$(), this.manualRefresh$).pipe(
            switchMap(() => {
                setTimeout(() => {
                    this.refreshing = true;
                    this.secondsUntilRefresh = 60;
                });
                this.spinnerService.show();
                return this.analystService.getSimSet$(this.simSetId).pipe(
                    catchError((error) => {
                        console.error(error);
                        return EMPTY;
                    }),
                    finalize(() => {
                        this.spinnerService.hide();
                        setTimeout(() => (this.refreshing = false));
                    })
                );
            }),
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
