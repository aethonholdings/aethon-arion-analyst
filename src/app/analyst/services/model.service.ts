import { Injectable } from "@angular/core";
import { AgentSetReportData } from "../types/analyst.types";
import { Model, OrgConfigDTO } from "aethon-arion-pipeline";
import { MODELS, modelFor } from "../functions/models";

@Injectable({
    providedIn: "root"
})
export class ModelService {
    getModels(): Model[] {
        return MODELS;
    }

    /** The agent set's tensors, with the model's plant and reporting variable names and the gains when it has them. */
    getAgentSetReportData(orgConfig: OrgConfigDTO): AgentSetReportData {
        const agentSetReportData: AgentSetReportData = {} as AgentSetReportData;
        agentSetReportData.agentSetTensorsDTO = orgConfig.agentSet;
        const index = (modelFor(orgConfig.configuratorParams.modelName) as any)?.index;
        if (index?.plant?.variableNames && index?.reporting?.variableNames) {
            agentSetReportData.gains = orgConfig.configuratorParams.data?.gains;
            agentSetReportData.variableNames = { plant: index.plant.variableNames, reporting: index.reporting.variableNames };
        }
        return agentSetReportData;
    }
}
