import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { ResultDTO } from "aethon-arion-pipeline";
import { modelViews } from "src/app/analyst/components/models/model-views";

@Component({
    standalone: false,
    selector: "arion-result-view",
    templateUrl: "./result-view.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./result-view.component.scss"]
})
export class ResultViewComponent implements OnInit {
    @Input() result!: ResultDTO;
    modelName: string | undefined;
    modelViews = modelViews;

    ngOnInit() {
        if (!this.result) throw new Error("Result DTO is required");
        this.modelName = this.result?.simConfig?.orgConfig?.configuratorParams.modelName;
        if (!this.modelName) throw new Error("Model name is required");
    }
}
