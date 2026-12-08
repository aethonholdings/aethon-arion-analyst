import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { Subject, Subscription, catchError, debounceTime, finalize, of, switchMap } from "rxjs";
import { ExperimentPreview } from "aethon-arion-pipeline";
import { AnalystService, ExperimentTypeDTO } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { SpinnerService } from "src/app/root/components/spinner/spinner.service";
import { modelNames } from "src/app/analyst/functions/models";
import { apiError, applyParamFields, groupParamFields, ParamField, paramFields } from "src/app/analyst/functions/experiments";

/**
 * Configures any experiment type from its parameters: starts from the type's defaults (or, with ?from=<experiment
 * id>, from an earlier experiment's parameters, which then becomes the new one's parent), shows the server's preview
 * (SimSets, problems, notes, estimated cost) as the parameters change, and creates the experiment and all its SimSets
 * in one request. Route: /experiment/new/:type?model=<model>.
 */
@Component({
    standalone: false,
    selector: "arion-experiment-params-container",
    templateUrl: "./experiment-params-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class ExperimentParamsContainerComponent implements OnInit, OnDestroy {
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments", route: ["/experiment"] }, { label: "New", route: ["/experiment/new"] }];
    modelName: string = modelNames()[0] ?? "";
    type: ExperimentTypeDTO | null = null;
    name: string = "";
    description: string = "";
    parentExperimentId: number | null = null;
    fields: ParamField[] = [];
    groups: { group: string; label: string; fields: ParamField[] }[] = [];
    json: boolean = false;
    jsonText: string = "";
    preview: ExperimentPreview | null = null;
    previewing: boolean = false;
    error: string | null = null;
    submitting: boolean = false;
    showAll: boolean = false;
    private _base: any = {};
    private _changes = new Subject<void>();
    private _subscription?: Subscription;

    constructor(
        private route: ActivatedRoute,
        private router: Router,
        private analystService: AnalystService,
        private spinnerService: SpinnerService
    ) {}

    ngOnInit(): void {
        const typeId = this.route.snapshot.paramMap.get("type") as string;
        const query = this.route.snapshot.queryParamMap;
        const from = query.get("from");
        if (query.get("model")) this.modelName = query.get("model") as string;
        this._subscription = this._changes
            .pipe(
                debounceTime(400),
                switchMap(() => {
                    const params = this.params();
                    if (!this.type || params.problems.length > 0) return of(null);
                    this.previewing = true;
                    return this.analystService.previewExperiment$({ type: this.type.id, modelName: this.modelName, params: params.params }).pipe(
                        catchError((error) => of({ items: [], problems: [apiError(error)], notes: [], estimate: null } as any)),
                        finalize(() => (this.previewing = false))
                    );
                })
            )
            .subscribe((preview) => (this.preview = preview));
        if (from) {
            this.analystService.getExperiment$(Number(from)).subscribe({
                next: (e) => {
                    this.modelName = e.modelName;
                    this.parentExperimentId = e.id ?? null;
                    this.name = `${e.name} (2)`;
                    this.description = e.description ?? "";
                    this._loadType(e.type, e.params);
                },
                error: (error) => (this.error = `Experiment ${from} could not be loaded: ${error?.message ?? error}`)
            });
        } else this._loadType(typeId, null);
    }

    ngOnDestroy(): void {
        this._subscription?.unsubscribe();
    }

    /** The parameters from the form (or the JSON text) and what could not be read. */
    params(): { params: any; problems: string[] } {
        if (this.json) {
            try {
                return { params: JSON.parse(this.jsonText), problems: [] };
            } catch {
                return { params: null, problems: ["The parameters are not valid JSON"] };
            }
        }
        return applyParamFields(this._base, this.fields);
    }

    changed(): void {
        this._changes.next();
    }

    /** Switches between the form and the JSON text, carrying the current parameters over. */
    toggleJson(): void {
        const current = this.params();
        if (current.problems.length > 0) return;
        this.json = !this.json;
        if (this.json) this.jsonText = JSON.stringify(current.params, null, 2);
        else this._setParams(current.params);
        this.changed();
    }

    resetDefaults(): void {
        if (this.type?.defaults) this._setParams(this.type.defaults);
        this.changed();
    }

    problems(): string[] {
        const own = this.params().problems;
        return own.length > 0 ? own : this.preview?.problems ?? [];
    }

    canCreate(): boolean {
        return !!this.preview && !this.previewing && this.problems().length === 0 && (this.preview.items?.length ?? 0) > 0 && !this.submitting;
    }

    create(): void {
        if (!this.canCreate() || !this.type) return;
        this.submitting = true;
        this.spinnerService.show(`Creating ${this.preview?.items.length} SimSets...`);
        this.analystService
            .createExperiment$({
                type: this.type.id,
                modelName: this.modelName,
                params: this.params().params,
                name: this.name.trim() || undefined,
                description: this.description.trim() || undefined,
                parentExperimentId: this.parentExperimentId ?? undefined
            })
            .pipe(
                finalize(() => {
                    this.submitting = false;
                    this.spinnerService.hide();
                })
            )
            .subscribe({
                next: (e) => this.router.navigate(["/experiment", e.id]),
                error: (error) => (this.error = `The experiment could not be created: ${apiError(error)}`)
            });
    }

    hours(seconds: number | null | undefined): string {
        if (seconds === null || seconds === undefined) return "unknown";
        return seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;
    }

    megabytes(bytes: number | null | undefined): string {
        if (bytes === null || bytes === undefined) return "unknown";
        return bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(2)} GB`;
    }

    cellText(cell: { [k: string]: any } | null): string {
        return Object.entries(cell ?? {}).map(([k, v]) => `${k} ${typeof v === "number" ? Number(v.toPrecision(3)) : v}`).join(", ");
    }

    private _loadType(typeId: string, params: any | null): void {
        this.analystService.getExperimentTypes$(this.modelName).subscribe({
            next: (types) => {
                this.type = types.find((t) => t.id === typeId) ?? null;
                if (!this.type) {
                    this.error = `${this.modelName} has no experiment type "${typeId}"`;
                    return;
                }
                this.breadcrumbs = [...this.breadcrumbs.slice(0, 2), { label: this.type.label }];
                const start = params ?? this.type.defaults;
                if (!start) {
                    this.error = `${this.type.label} has no default parameters: open it from its own page`;
                    return;
                }
                this._setParams(start);
                this.changed();
            },
            error: (error) => (this.error = `Experiment types could not be loaded: ${error?.message ?? error}`)
        });
    }

    private _setParams(params: any): void {
        this._base = JSON.parse(JSON.stringify(params));
        this.fields = paramFields(this._base);
        this.groups = groupParamFields(this.fields);
        this.jsonText = JSON.stringify(this._base, null, 2);
    }
}
