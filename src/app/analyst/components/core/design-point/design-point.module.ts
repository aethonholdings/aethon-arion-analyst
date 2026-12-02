import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { WidgetsModule } from "../../../widgets/widgets.module";
import { DesignPointDriversComponent } from "./drivers/design-point-drivers.component";

@NgModule({
    declarations: [DesignPointDriversComponent],
    imports: [CommonModule, FormsModule, WidgetsModule],
    exports: [DesignPointDriversComponent]
})
export class DesignPointModule {}
