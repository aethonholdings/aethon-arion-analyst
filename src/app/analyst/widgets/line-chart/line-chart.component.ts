import { Component, Input, OnChanges, ChangeDetectionStrategy } from "@angular/core";
import { Chart, ChartConfiguration, LineController, LineElement, PointElement, LinearScale, Tooltip } from "chart.js";

Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip);

/** One series over a numeric x axis (e.g. performance by optimiser step), with a hover tooltip per point. */
@Component({
    standalone: false,
    selector: "arion-line-chart",
    template: `<div *ngIf="chartData" class="w-full" [style.height.px]="height">
        <canvas baseChart [data]="chartData" [options]="chartOptions" type="line"></canvas>
    </div>`,
    changeDetection: ChangeDetectionStrategy.Eager
})
export class LineChartComponent implements OnChanges {
    @Input() points: { x: number; y: number }[] = [];
    @Input() xLabel: string = "";
    @Input() yLabel: string = "";
    @Input() height: number = 220;

    chartData?: ChartConfiguration<"line">["data"];
    chartOptions: ChartConfiguration<"line">["options"] = {};

    ngOnChanges() {
        const color = "oklch(0.65 0.15 250)";
        this.chartData = this.points.length
            ? {
                  datasets: [
                      {
                          label: this.yLabel,
                          data: this.points,
                          borderColor: color,
                          backgroundColor: color,
                          borderWidth: 2,
                          pointRadius: this.points.length > 40 ? 0 : 3,
                          pointHoverRadius: 6,
                          pointHitRadius: 12,
                          tension: 0
                      }
                  ]
              }
            : undefined;
        this.chartOptions = {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "nearest", axis: "x", intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    displayColors: false,
                    callbacks: {
                        title: (items) => `${this.xLabel} ${items[0]?.parsed.x}`,
                        label: (item) => `${this.yLabel}: ${Number(item.parsed.y).toLocaleString(undefined, { maximumFractionDigits: 1 })}`
                    }
                }
            },
            scales: {
                x: { type: "linear", min: this.points[0]?.x, max: this.points[this.points.length - 1]?.x, title: { display: !!this.xLabel, text: this.xLabel }, ticks: { precision: 0 }, grid: { display: false } },
                y: { title: { display: !!this.yLabel, text: this.yLabel }, grid: { color: "rgba(127,127,127,0.15)" } }
            }
        };
    }
}
