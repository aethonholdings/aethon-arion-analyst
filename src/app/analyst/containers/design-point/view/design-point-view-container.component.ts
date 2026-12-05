import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { drawSeedOf, MetricPresentation, ParameterPresentation } from "aethon-arion-pipeline";
import { AnalystService, DesignPointViewDTO } from "src/app/analyst/services/analyst.service";
import { Breadcrumb } from "src/app/analyst/widgets/breadcrumbs/breadcrumbs.component";
import { formatValue, performanceLabel, presentationFor } from "src/app/analyst/functions/presentation";

/** One design point (/design-point/:id): its parameters, outcomes, the distribution of its org configs and the SimSets that used it. */
@Component({
    standalone: false,
    selector: "arion-design-point-view-container",
    templateUrl: "./design-point-view-container.component.html",
    changeDetection: ChangeDetectionStrategy.Eager
})
export class DesignPointViewContainerComponent implements OnInit {
    point: DesignPointViewDTO | null = null;
    error: string | null = null;
    breadcrumbs: Breadcrumb[] = [{ label: "Design points", route: ["/design-point"] }];
    /** Parameters grouped for display: group -> parameters. */
    groups: { group: string; parameters: { label: string; value: string; description?: string }[] }[] = [];
    shares: number[] = [];
    /** The model's declared metrics that this design point has values for. */
    metrics: MetricPresentation[] = [];

    constructor(
        private route: ActivatedRoute,
        private analystService: AnalystService
    ) {}

    ngOnInit(): void {
        const id = Number(this.route.snapshot.paramMap.get("id"));
        this.breadcrumbs = [{ label: "Design points", route: ["/design-point"] }, { label: `Design point ${id}` }];
        this.analystService.getDesignPoint$(id).subscribe({
            next: (point) => this.setPoint(point),
            error: (error) => (this.error = error?.error?.error?.message || error?.message || `Design point ${id} could not be loaded`)
        });
    }

    setPoint(point: DesignPointViewDTO): void {
        this.point = point;
        const presentation = presentationFor(point.modelName);
        const byGroup = new Map<string, { label: string; value: string; description?: string }[]>();
        for (const p of presentation?.parameters ?? ([] as ParameterPresentation[])) {
            const value = p.id.split(".").reduce((node: any, key) => (node == null ? undefined : node[key]), point.configuratorParams);
            if (value === undefined) continue;
            const group = p.group ?? "Other";
            byGroup.set(group, [...(byGroup.get(group) ?? []), { label: p.label, value: formatValue(point.modelName, p.id, value), description: p.description }]);
        }
        const seed = drawSeedOf(point.configuratorParams);
        if (seed !== undefined) {
            byGroup.set("Initialisation", [...(byGroup.get("Initialisation") ?? []), { label: "Draw seed", value: String(seed), description: "Random draws fixed to one org config's" }]);
        }
        this.metrics = (presentation?.metrics ?? []).filter((m) => point.metrics?.[m.id]);
        this.groups = [...byGroup.entries()].map(([group, parameters]) => ({ group, parameters }));
        this.shares = point.orgConfigList.filter((o) => o.share !== null).map((o) => 100 * (o.share as number));
    }

    get performanceLabel(): string {
        return performanceLabel(this.point?.modelName);
    }

    /** A metric value as text: a percentage for shares. */
    metricText(m: MetricPresentation, v: number | null | undefined): string {
        if (v === null || v === undefined || !Number.isFinite(v)) return "–";
        return m.share ? this.percent(v) : Number(v.toPrecision(3)).toString();
    }

    percent(v: number | null | undefined): string {
        return v === null || v === undefined ? "–" : `${(100 * v).toFixed(1)}%`;
    }
}
