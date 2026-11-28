import {
    Component,
    EventEmitter,
    Input,
    OnChanges,
    Output,
    SimpleChanges,
    ChangeDetectionStrategy
} from "@angular/core";
import { StateType } from "aethon-arion-pipeline";

export interface OrgConfigTableRow {
    stepCount?: number;
    optimiserStateId?: number;
    orgConfigId: number;
    configHash: string;
    state: StateType;
    simConfigs: Array<{
        id: number;
        avgPerformance: number | null;
        state: StateType;
    }>;
}

export interface OrgConfigTableStep {
    stepCount: number;
    optimiserStateId: number;
    rows: OrgConfigTableRow[];
    totalSimConfigs: number;
}

export interface SimConfigClickEvent {
    simConfigId: number;
    orgConfigId: number;
    optimiserStateId?: number;
}

/** Fewest org configs with a performance for which percentiles are shown. */
export const PERCENTILE_MINIMUM = 5;

export type SortColumn = "orgConfigId" | "state" | "avgPerformance" | "percentile";
export type SortDirection = "asc" | "desc";

@Component({
    standalone: false,
    selector: "arion-org-config-table",
    templateUrl: "./org-config-table.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./org-config-table.component.scss"]
})
export class OrgConfigTableComponent implements OnChanges {
    @Input() rows: OrgConfigTableRow[] = [];
    @Input() showStepColumn: boolean = false;
    @Input() showHistogram: boolean = true;
    @Input() initialSortColumn: SortColumn = "orgConfigId";
    @Input() initialSortDirection: SortDirection = "asc";
    @Output() orgConfigClick = new EventEmitter<number>();
    @Output() simConfigClick = new EventEmitter<SimConfigClickEvent>();
    @Output() stepClick = new EventEmitter<number>();
    @Output() sortChange = new EventEmitter<{ column: SortColumn; direction: SortDirection }>();

    performanceValues: number[] = [];
    steps: OrgConfigTableStep[] = [];
    sortedRows: OrgConfigTableRow[] = [];
    sortedSteps: OrgConfigTableStep[] = [];
    percentileMap: Map<number, number | null> = new Map();

    sortColumn: SortColumn = "orgConfigId";
    sortDirection: SortDirection = "asc";

    ngOnChanges(changes: SimpleChanges) {
        let needsSort = false;

        if (changes["initialSortColumn"] || changes["initialSortDirection"]) {
            this.sortColumn = this.initialSortColumn;
            this.sortDirection = this.initialSortDirection;
            needsSort = true;
        }

        if (changes["rows"]) {
            this.performanceValues = this.rows
                .flatMap((row) => row.simConfigs)
                .map((sc) => sc.avgPerformance)
                .filter((v): v is number => v !== null);

            if (this.showStepColumn) {
                this.buildSteps();
            }
            needsSort = true;
        }

        if (needsSort) {
            this.applySort();
        }
    }

    sortBy(column: SortColumn) {
        if (this.sortColumn === column) {
            this.sortDirection = this.sortDirection === "asc" ? "desc" : "asc";
        } else {
            this.sortColumn = column;
            this.sortDirection = "desc";
        }
        this.applySort();
        this.sortChange.emit({ column: this.sortColumn, direction: this.sortDirection });
    }

    onSimConfigClick(simConfigId: number, orgConfig: OrgConfigTableRow) {
        this.simConfigClick.emit({
            simConfigId,
            orgConfigId: orgConfig.orgConfigId,
            optimiserStateId: orgConfig.optimiserStateId
        });
    }

    private applySort() {
        this.percentileMap = new Map();

        if (this.showStepColumn) {
            this.sortedSteps = this.steps.map((step) => {
                const stepPercentiles = this.computePercentiles(step.rows);
                stepPercentiles.forEach((v, k) => this.percentileMap.set(k, v));
                return {
                    ...step,
                    rows: this.sortRows([...step.rows])
                };
            });
        } else {
            this.percentileMap = this.computePercentiles(this.rows);
            this.sortedRows = this.sortRows([...this.rows]);
        }
    }

    private computePercentiles(rows: OrgConfigTableRow[]): Map<number, number | null> {
        const map = new Map<number, number | null>();
        const entries = rows.map((row) => ({
            orgConfigId: row.orgConfigId,
            bestPerf: Math.max(...row.simConfigs.map((sc) => sc.avgPerformance ?? -Infinity))
        }));

        const validEntries = entries.filter((e) => e.bestPerf !== -Infinity);
        const total = validEntries.length;

        // mid-rank ((rank - 0.5) / n, ties sharing their average rank); none below PERCENTILE_MINIMUM entries, where a
        // percentile says little
        for (const { orgConfigId, bestPerf } of entries) {
            if (bestPerf === -Infinity || total < PERCENTILE_MINIMUM) {
                map.set(orgConfigId, null);
            } else {
                const below = validEntries.filter((e) => e.bestPerf < bestPerf).length;
                const equal = validEntries.filter((e) => e.bestPerf === bestPerf).length;
                map.set(orgConfigId, Math.round(((below + (equal + 1) / 2 - 0.5) / total) * 100));
            }
        }

        return map;
    }

    private sortRows(rows: OrgConfigTableRow[]): OrgConfigTableRow[] {
        const dir = this.sortDirection === "asc" ? 1 : -1;
        return rows.sort((a, b) => {
            switch (this.sortColumn) {
                case "orgConfigId":
                    return (a.orgConfigId - b.orgConfigId) * dir;
                case "state":
                    return a.state.localeCompare(b.state) * dir;
                case "avgPerformance":
                case "percentile": {
                    const aPerf = Math.max(...a.simConfigs.map((sc) => sc.avgPerformance ?? -Infinity));
                    const bPerf = Math.max(...b.simConfigs.map((sc) => sc.avgPerformance ?? -Infinity));
                    if (aPerf === -Infinity && bPerf === -Infinity) return 0;
                    if (aPerf === -Infinity) return 1;
                    if (bPerf === -Infinity) return -1;
                    return (aPerf - bPerf) * dir;
                }
                default:
                    return 0;
            }
        });
    }

    private buildSteps() {
        const stepMap = new Map<number, OrgConfigTableStep>();
        for (const row of this.rows) {
            const stepCount = row.stepCount ?? 0;
            if (!stepMap.has(stepCount)) {
                stepMap.set(stepCount, {
                    stepCount,
                    optimiserStateId: row.optimiserStateId ?? 0,
                    rows: [],
                    totalSimConfigs: 0
                });
            }
            const step = stepMap.get(stepCount)!;
            step.rows.push(row);
            step.totalSimConfigs += row.simConfigs.length;
        }
        this.steps = Array.from(stepMap.values());
    }
}
