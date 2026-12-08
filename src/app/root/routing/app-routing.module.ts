import { NgModule, inject } from "@angular/core";
import { Router, RouterModule, Routes } from "@angular/router";
import { OptimiserStateViewContainerComponent } from "src/app/analyst/containers/optimiser-state/view/optimiser-state-view-container.component";
import { ResultViewContainerComponent } from "src/app/analyst/containers/result/view/result-view-container.component";
import { SimConfigViewContainerComponent } from "src/app/analyst/containers/sim-config/view/sim-config-view-container.component";
import { SimSetCreateContainerComponent } from "src/app/analyst/containers/sim-set/create/sim-set-create-container.component";
import { SimSetIndexContainerComponent } from "src/app/analyst/containers/sim-set/index/sim-set-index-container.component";
import { SimSetViewContainerComponent } from "src/app/analyst/containers/sim-set/view/sim-set-view-container.component";
import { OrgConfigViewContainerComponent } from "src/app/analyst/containers/org-config/view/org-config-view-container.component";
import { OrgConfigIndexContainerComponent } from "src/app/analyst/containers/org-config/index/org-config-index-container.component";
import { ExperimentCreateContainerComponent } from "src/app/analyst/containers/experiment/experiment-create-container.component";
import { MonitorContainerComponent } from "src/app/analyst/containers/monitor/monitor-container.component";
import { DesignPointIndexContainerComponent } from "src/app/analyst/containers/design-point/index/design-point-index-container.component";
import { DesignPointViewContainerComponent } from "src/app/analyst/containers/design-point/view/design-point-view-container.component";
import { SimSetGridCreateContainerComponent } from "src/app/analyst/containers/sim-set/grid/sim-set-grid-create-container.component";
import { ExperimentIndexContainerComponent } from "src/app/analyst/containers/experiment/index/experiment-index-container.component";
import { ExperimentCatalogueContainerComponent } from "src/app/analyst/containers/experiment/catalogue/experiment-catalogue-container.component";
import { ExperimentParamsContainerComponent } from "src/app/analyst/containers/experiment/params/experiment-params-container.component";
import { ExperimentViewContainerComponent } from "src/app/analyst/containers/experiment/view/experiment-view-container.component";
import { SimSetOrgConfigContainerComponent } from "src/app/analyst/containers/sim-set/org-config/sim-set-org-config-container.component";

const routes: Routes = [
    {
        path: "sim-set",
        children: [
            // creation moved to Experiments; old links keep working (query parameters are kept)
            { path: "create", redirectTo: ({ queryParams }) => inject(Router).createUrlTree(["/experiment/new", queryParams["pinOrgConfig"] ? "fixed-draws" : "gradient-ascent"], { queryParams }) },
            { path: "grid", redirectTo: ({ queryParams }) => inject(Router).createUrlTree(["/experiment/new/grid"], { queryParams }) },
            { path: ":id/org-config", component: SimSetOrgConfigContainerComponent },
            { path: ":id", component: SimSetViewContainerComponent },
            { path: "", component: SimSetIndexContainerComponent }
        ]
    },
    {
        path: "optimiser-state",
        children: [
            { path: ":id", component: OptimiserStateViewContainerComponent }
        ]
    },
    {
        path: "sim-config",
        children: [{ path: ":id", component: SimConfigViewContainerComponent }]
    },
    {
        path: "result",
        children: [{ path: ":id", component: ResultViewContainerComponent }]
    },
    {
        path: "org-config",
        children: [
            { path: ":id", component: OrgConfigViewContainerComponent },
            { path: "", component: OrgConfigIndexContainerComponent }
        ]
    },
    {
        path: "design-point",
        children: [
            { path: ":id", component: DesignPointViewContainerComponent },
            { path: "", component: DesignPointIndexContainerComponent }
        ]
    },
    { path: "monitor", component: MonitorContainerComponent },
    {
        path: "experiment",
        children: [
            // each type with a form of its own; every other type on the generic parameters page
            { path: "new/gradient-ascent", component: SimSetCreateContainerComponent },
            { path: "new/fixed-draws", component: SimSetCreateContainerComponent },
            { path: "new/paired", component: ExperimentCreateContainerComponent },
            { path: "new/grid", component: SimSetGridCreateContainerComponent },
            { path: "new/:type", component: ExperimentParamsContainerComponent },
            // before Experiments, /experiment/new was the paired experiment form (?orgConfig= or ?simSet=)
            { path: "new", component: ExperimentCatalogueContainerComponent },
            { path: ":id", component: ExperimentViewContainerComponent },
            { path: "", component: ExperimentIndexContainerComponent }
        ]
    },
    { path: "", redirectTo: "monitor", pathMatch: "full" } // Default route: the Monitor
];

@NgModule({
    imports: [RouterModule.forRoot(routes)],
    exports: [RouterModule]
})
export class AppRoutingModule {}
