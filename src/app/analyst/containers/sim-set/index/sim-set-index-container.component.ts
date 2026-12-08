import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { Router } from "@angular/router";
import { SimSetDTO } from "aethon-arion-pipeline";
import { catchError, map, mergeMap, Observable, of, tap } from "rxjs";
import { Views } from "src/app/analyst/constants/analyst.constants";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";

@Component({
    standalone: false,
    selector: "arion-sim-set-index-container",
    templateUrl: "./sim-set-index-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-index-container.component.scss"]
})
export class SimSetIndexContainerComponent implements OnInit {
    @Input() simSets$!: Observable<SimSetDTO[]>;
    /** Step progress by SimSet id, refreshed with the list. */
    progress$!: Observable<{ [simSetId: number]: any }>;
    refreshing: boolean = false;
    views = Views;
    breadcrumbs: Breadcrumb[] = [{ label: "SimSets" }];

    constructor(
        private analystService: AnalystService,
        private router: Router
    ) {}

    ngOnInit() {
        this.simSets$ = this.analystService.getRefeshTimer$().pipe(
            map(() => (this.refreshing = true)),
            mergeMap(() => this.analystService.getSimSets$()),
            tap(() => (this.refreshing = false))
        );
        this.progress$ = this.analystService.getRefeshTimer$().pipe(
            mergeMap(() => this.analystService.getProgress$().pipe(catchError(() => of(null)))),
            map((progress) => Object.fromEntries((progress?.simSets ?? []).filter((s) => s.stepProgress).map((s) => [s.id, s.stepProgress])))
        );
    }

    navigateToSimSet(id: number): void {
        this.router.navigate(["/sim-set", id]);
    }

    cloneSimSet(id: number): void {
        this.router.navigate(["/experiment/new/gradient-ascent"], {
            queryParams: { cloneId: id }
        });
    }

    createSimSim(): void {
        this.router.navigate(["/experiment/new"]);
    }
}
