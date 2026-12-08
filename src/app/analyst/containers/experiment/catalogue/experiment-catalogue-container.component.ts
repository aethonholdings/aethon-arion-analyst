import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { AnalystService, ExperimentTypeDTO } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { modelNames } from "src/app/analyst/functions/models";
import { CATEGORY_LABELS, experimentRoute } from "src/app/analyst/functions/experiments";

/** The experiment types a model offers, by category; each opens its configuration page. */
@Component({
    standalone: false,
    selector: "arion-experiment-catalogue-container",
    templateUrl: "./experiment-catalogue-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class ExperimentCatalogueContainerComponent implements OnInit {
    breadcrumbs: Breadcrumb[] = [{ label: "Experiments", route: ["/experiment"] }, { label: "New" }];
    models: string[] = modelNames();
    modelName: string = this.models[0] ?? "";
    categories: { id: string; label: string; types: (ExperimentTypeDTO & { link: ReturnType<typeof experimentRoute> })[] }[] = [];
    loading: boolean = true;
    error: string | null = null;

    constructor(
        private route: ActivatedRoute,
        private router: Router,
        private analystService: AnalystService
    ) {}

    ngOnInit(): void {
        // links from before Experiments: /experiment/new was the paired experiment form
        const query = this.route.snapshot.queryParamMap;
        if (query.get("orgConfig") || query.get("simSet")) {
            this.router.navigate(["/experiment/new/paired"], { queryParamsHandling: "preserve", replaceUrl: true });
            return;
        }
        const requested = this.route.snapshot.queryParamMap.get("model");
        if (requested && this.models.includes(requested)) this.modelName = requested;
        this.load();
    }

    load(): void {
        this.loading = true;
        this.analystService.getExperimentTypes$(this.modelName).subscribe({
            next: (types) => {
                const ids = [...new Set(types.map((t) => t.category))];
                this.categories = ids.map((id) => ({
                    id,
                    label: CATEGORY_LABELS[id] ?? id,
                    types: types.filter((t) => t.category === id).map((t) => ({ ...t, link: experimentRoute(t.id, this.modelName) }))
                }));
                this.loading = false;
                this.error = null;
            },
            error: (error) => {
                this.loading = false;
                this.error = `Experiment types could not be loaded: ${error?.message ?? error}`;
            }
        });
    }
}
