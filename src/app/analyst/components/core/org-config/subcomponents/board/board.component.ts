import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { OrgConfigDTO } from "aethon-arion-pipeline";
import { modelViews } from "src/app/analyst/components/models/model-views";

@Component({
    standalone: false,
    selector: "arion-board",
    templateUrl: "./board.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./board.component.scss"]
})
export class BoardComponent implements OnInit {
    @Input() orgConfig!: OrgConfigDTO;
    modelViews = modelViews;
    modelName: string | undefined;

    ngOnInit(): void {
        if (!this.orgConfig) throw new Error("Org config is not defined");
        this.modelName = this.orgConfig.configuratorParams.modelName;
        if (!this.modelName) throw new Error("Model name is not defined");
    }
}
