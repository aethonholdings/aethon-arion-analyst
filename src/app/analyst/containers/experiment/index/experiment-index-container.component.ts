import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { Subscription, switchMap } from "rxjs";
import { ExperimentDTO } from "aethon-arion-pipeline";
import { AnalystService } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { modelNames } from "src/app/analyst/functions/models";

/** Every experiment, newest first, with its state and progress; refreshed every minute. */
@Component({
    standalone: false,
    selector: "arion-experiment-index-container",
    templateUrl: "./experiment-index-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class ExperimentIndexContainerComponent implements OnInit, OnDestroy {
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments" }];
    models: string[] = modelNames();
    modelName: string | null = null;
    experiments: ExperimentDTO[] = [];
    labels: { [type: string]: string } = {};
    loading: boolean = true;
    error: string | null = null;
    private _subscription?: Subscription;

    constructor(private analystService: AnalystService) {}

    ngOnInit(): void {
        for (const m of this.models) this.analystService.getExperimentTypes$(m).subscribe({ next: (types) => types.forEach((t) => (this.labels[t.id] = t.label)), error: () => undefined });
        this.load();
    }

    ngOnDestroy(): void {
        this._subscription?.unsubscribe();
    }

    load(): void {
        this._subscription?.unsubscribe();
        this._subscription = this.analystService
            .getRefeshTimer$()
            .pipe(switchMap(() => this.analystService.getExperiments$(this.modelName ? { modelName: this.modelName } : {})))
            .subscribe({
                next: (experiments) => {
                    this.experiments = experiments;
                    this.loading = false;
                    this.error = null;
                },
                error: (error) => {
                    this.loading = false;
                    this.error = `Experiments could not be loaded: ${error?.message ?? error}`;
                }
            });
    }

    /** Share of the SimSets finished (completed or failed). */
    done(e: ExperimentDTO): number {
        const p = e.progress;
        return p && p.simSets > 0 ? (p.completed + p.failed) / p.simSets : 0;
    }
}
