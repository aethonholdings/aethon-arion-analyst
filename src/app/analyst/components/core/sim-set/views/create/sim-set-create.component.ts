import { Component, EventEmitter, Input, OnInit, Output, ChangeDetectionStrategy } from "@angular/core";
import { SimSetDTO } from "aethon-arion-pipeline";
import { ModelService } from "src/app/analyst/services/model.service";
import { modelViews } from "src/app/analyst/components/models/model-views";

@Component({
    standalone: false,
    selector: "arion-sim-set-create",
    templateUrl: "./sim-set-create.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-create.component.scss"]
})
export class SimSetCreateComponent implements OnInit {
    @Input() simSet!: SimSetDTO;
    @Output() simSetChange: EventEmitter<SimSetDTO> = new EventEmitter<SimSetDTO>();
    models!: string[];
    modelViews = modelViews;
    onSimSetChange = (simSet: SimSetDTO) => this.simSetChange.emit(simSet);

    constructor(private modelService: ModelService) {}

    ngOnInit(): void {
        this.models = this.modelService.getModels().map((model) => model.name);
        if (this.models.length === 0) throw new Error("No models configured");
        if (!this.simSet.modelName || !this.models.includes(this.simSet.modelName)) this.simSet.modelName = this.models[0];
    }
}
