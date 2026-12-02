import { Component, EventEmitter, Input, OnChanges, Output, ChangeDetectionStrategy } from "@angular/core";
import { Chart, ChartConfiguration, LinearScale, PointElement, ScatterController, Tooltip, Legend } from "chart.js";

Chart.register(ScatterController, PointElement, LinearScale, Tooltip, Legend);

/** A point of the scatter chart: position, size (e.g. org configs), group (one colour per group) and a tooltip label. */
export interface ScatterPoint {
    x: number;
    y: number;
    weight: number;
    group: string;
    label: string;
    id: number;
}

const PALETTE = ["oklch(0.62 0.17 250)", "oklch(0.68 0.17 40)", "oklch(0.62 0.15 150)", "oklch(0.6 0.2 320)", "oklch(0.7 0.14 90)", "oklch(0.55 0.12 200)", "oklch(0.6 0.18 20)", "oklch(0.5 0.1 280)"];

/** Points coloured by group and sized by weight; clicking a point emits its id. */
@Component({
    standalone: false,
    selector: "arion-scatter-chart",
    template: `<div *ngIf="chartData" class="w-full" [style.height.px]="height">
        <canvas baseChart [data]="chartData" [options]="chartOptions" type="scatter"></canvas>
    </div>`,
    changeDetection: ChangeDetectionStrategy.Eager
})
export class ScatterChartComponent implements OnChanges {
    @Input() points: ScatterPoint[] = [];
    @Input() xLabel: string = "";
    @Input() yLabel: string = "";
    /** y values are shares, shown as percentages. */
    @Input() yPercent: boolean = false;
    @Input() height: number = 280;
    @Output() pointClick = new EventEmitter<number>();

    chartData?: ChartConfiguration<"scatter">["data"];
    chartOptions: ChartConfiguration<"scatter">["options"] = {};

    ngOnChanges(): void {
        const groups = [...new Set(this.points.map((p) => p.group))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const maxWeight = Math.max(1, ...this.points.map((p) => p.weight));
        this.chartData = this.points.length
            ? {
                  datasets: groups.map((group, g) => {
                      const own = this.points.filter((p) => p.group === group);
                      const color = PALETTE[g % PALETTE.length];
                      return {
                          label: group,
                          data: own.map((p) => ({ x: p.x, y: this.yPercent ? 100 * p.y : p.y })),
                          pointRadius: own.map((p) => 3 + 7 * Math.sqrt(p.weight / maxWeight)),
                          pointHoverRadius: own.map((p) => 5 + 7 * Math.sqrt(p.weight / maxWeight)),
                          backgroundColor: color.replace(")", " / 0.55)"),
                          borderColor: color,
                          borderWidth: 1,
                          meta: own
                      } as any;
                  })
              }
            : undefined;
        this.chartOptions = {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            onClick: (_event, elements) => {
                const e = elements[0];
                if (!e) return;
                const point = (this.chartData?.datasets[e.datasetIndex] as any)?.meta?.[e.index];
                if (point) this.pointClick.emit(point.id);
            },
            plugins: {
                legend: { display: groups.length > 1, position: "bottom" },
                tooltip: {
                    callbacks: {
                        label: (item) => (this.chartData?.datasets[item.datasetIndex] as any)?.meta?.[item.dataIndex]?.label ?? ""
                    }
                }
            },
            scales: {
                x: { type: "linear", title: { display: !!this.xLabel, text: this.xLabel }, grid: { color: "rgba(127,127,127,0.12)" } },
                y: { title: { display: !!this.yLabel, text: this.yPercent ? `${this.yLabel} (%)` : this.yLabel }, grid: { color: "rgba(127,127,127,0.12)" } }
            }
        };
    }
}
