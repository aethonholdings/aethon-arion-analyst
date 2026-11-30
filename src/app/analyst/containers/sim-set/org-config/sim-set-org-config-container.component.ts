import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { Observable, map, shareReplay } from "rxjs";
import { SimSetDTO } from "aethon-arion-pipeline";
import { shapeSimSet, ShapedStep } from "src/app/analyst/functions/sim-set-shape";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";

@Component({
    standalone: false,
    selector: "arion-sim-set-org-config-container",
    templateUrl: "./sim-set-org-config-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-org-config-container.component.scss"]
})
export class SimSetOrgConfigContainerComponent implements OnInit {
    simSetId: number;
    breadcrumbs: Breadcrumb[] = [];
    stepsData$!: Observable<ShapedStep[]>;
    simSet$!: Observable<SimSetDTO>;

    constructor(
        private activatedRoute: ActivatedRoute,
        private analystService: AnalystService
    ) {
        const tmp = this.activatedRoute.snapshot.paramMap.get("id");
        if (tmp) {
            this.simSetId = Number.parseInt(tmp);
        } else {
            throw new Error("No simSetId provided");
        }

        this.breadcrumbs = [
            { label: "SimSets", route: ["/sim-set"] },
            { label: `SimSet ${this.simSetId}`, route: ["/sim-set", this.simSetId.toString()] },
            { label: "OrgConfig Analysis" }
        ];
    }

    ngOnInit() {
        this.simSet$ = this.analystService.getSimSetSummary$(this.simSetId).pipe(shareReplay({ bufferSize: 1, refCount: true }));
        this.stepsData$ = this.simSet$.pipe(map((simSet) => shapeSimSet(simSet)));
    }
}
