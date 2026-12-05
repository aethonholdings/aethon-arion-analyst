import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from "@angular/core";
import { modelViews } from "src/app/analyst/components/models/model-views";
import { SimSetDTO } from "aethon-arion-pipeline";

@Component({
    standalone: false,
    selector: "arion-sim-set-state-transition",
    templateUrl: "./sim-set-state-transitions.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./sim-set-state-transitions.component.scss"]
})
export class SimSetStateTransitionsComponent {
    @Input() simSet!: SimSetDTO;
    @Output() selected: EventEmitter<number> = new EventEmitter<number>();
    modelViews = modelViews;
    onSelected = (optimiserStateId: number) => this.onSelect(optimiserStateId);

    onSelect(optimiserStateId: number) {
        this.selected.emit(optimiserStateId);
    }
}
