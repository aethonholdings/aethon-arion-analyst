import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { OrgConfigDTO } from "aethon-arion-pipeline";
import { modelViews } from "src/app/analyst/components/models/model-views";

@Component({
    standalone: false,
    selector: "arion-reporting",
    templateUrl: "./reporting.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./reporting.component.scss"]
})
export class ReportingComponent implements OnInit {
    @Input() orgConfig!: OrgConfigDTO;
    modelViews = modelViews;
    modelName: string | undefined;

    ngOnInit() {
        if (!this.orgConfig) throw new Error("OrgConfigDTO is required");
        this.modelName = this.orgConfig.configuratorParams.modelName;
        if (!this.modelName) throw new Error("Model name is required");
    }
}
