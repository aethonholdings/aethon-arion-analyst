import { Injectable } from "@angular/core";
import {
    ConfiguratorParamData,
    ConfiguratorParamsDTO,
    ExperimentCreateDTO,
    ExperimentDTO,
    ExperimentPreview,
    OptimiserStateDTO,
    OrgConfigDTO,
    ResultDTO,
    SimConfigDTO,
    SimSetDTO,
    StateSpace,
    StateSpacePointDTO
} from "aethon-arion-pipeline";
import { Observable, catchError, concatMap, finalize, from, map, of, shareReplay, switchMap, timer } from "rxjs";

/** GET /arion/progress: a snapshot of the work in progress. */
export interface ProgressDTO {
    generatedAt: string;
    activity: {
        windowMinutes: number;
        dispatchedRuns: number;
        results: number;
        failedRuns: number;
        resultsPerMinute: number;
        resultsLastHour: number;
        inFlightRuns: number;
        activeInstances: number;
        averageRunMs?: number | null;
        /** When the last result was recorded, or null. */
        lastResultAt?: string | null;
    };
    nodes: {
        id: string;
        hostname: string | null;
        lastSeenAt: string | null;
        active: boolean;
        instances: number;
        results: number;
        revoked: boolean;
    }[];
    simSets: ProgressSimSetDTO[];
    processes?: ProgressProcessDTO[];
    expectedNodeVersion?: string | null;
    /** The current steps' remaining work and the measured result rate. */
    outlook?: ProgressOutlookDTO;
    /** The main server's disk (the database stops when it fills, and with it every node). */
    disk?: { freeBytes: number; totalBytes: number; warnBelowBytes: number } | null;
}

/** Estimated progress of a SimSet's current step (GET /arion/progress, GET /arion/progress/sim-set/:id). */
export interface StepProgressDTO {
    stepCount: number;
    maxSteps: number | null;
    designPoints: number;
    convergedDesignPoints: number;
    fraction: number;
    remainingRuns: number;
    /** Results counted in the step so far, all design points. */
    results?: number;
    maxOrgConfigs?: number;
    worstCaseRuns: number;
    resultsPerMinute: number;
    etaMinutes: number | null;
    status: "running" | "waiting" | "idle" | "pending" | "completed" | "failed";
    points: { convergenceTestId: number; converged: boolean; fraction: number; runs: number; expectedRuns: number; orgConfigs: number }[];
}

export interface ProgressOutlookDTO {
    /** Estimated runs the current steps still need (later optimiser steps not included). */
    remainingRuns: number;
    windowMinutes: number;
    resultsPerMinute: number;
    /** Fleet instances that posted results in the window. */
    instances: number;
    resultsPerInstanceMinute: number | null;
    minutesAtCurrentRate: number | null;
    /** Best results per minute over any window of the last day, and the instances that produced it. */
    bestResultsPerMinute: number | null;
    bestInstances: number | null;
}

/** A remote command for node processes (node plan step 3.1). */
export type NodeCommandType = "pause" | "resume" | "drain" | "restart" | "set-processes";
export type NodeCommandScope = "process" | "instance" | "fleet";

export interface NodeCommandDTO {
    id: number;
    type: NodeCommandType;
    scope: NodeCommandScope;
    target: string | null;
    args: any;
    createdAt: string;
    expiresAt: string;
    delivered: number;
    acknowledged: number;
    failed: number;
    lastFailure: string | null;
}

/** A node process as last reported by its heartbeat. */
export interface ProgressProcessDTO {
    id: string;
    machineId: string;
    instance: string | null;
    state: string;
    runId: number | null;
    simConfigId: number | null;
    clockTick: number | null;
    totalClockTicks: number | null;
    runStartedAt: string | null;
    completedRuns: number;
    failedRuns: number;
    averageRunMs: number | null;
    lastError: string | null;
    memoryMb: number | null;
    version: string | null;
    lastHeartbeatAt: string;
    silent: boolean;
    outdated: boolean;
}

export interface ProgressSimSetDTO {
    id: number;
    description: string;
    state: string;
    steps: number;
    currentStepId: number | null;
    currentStepStatus: string | null;
    currentStepPercentComplete: number | null;
    simConfigs: number;
    convergedSimConfigs: number;
    runningSimConfigs: number;
    failedSimConfigs: number;
    results: number;
    lastResultAt: string | null;
    /** Estimated progress of the current step. */
    stepProgress?: StepProgressDTO | null;
}

/** GET/PUT /arion/fleet: the node fleet (an AWS Auto Scaling group), when the server manages one. */
export interface FleetDTO {
    enabled: boolean;
    group?: string;
    desired?: number;
    min?: number;
    max?: number;
    counts?: { launching: number; building: number; running: number; stopping: number; pending: number };
    instances?: { id: string; type: string; state: string; phase: "launching" | "building" | "running" | "stopping"; availabilityZone?: string; launchTime?: string }[];
    lastError?: string | null;
    /** Auto-stop: after idleStopMinutes without work, or noResultStopMinutes without results while nothing simulates. */
    autoStop?: {
        idleStopMinutes: number;
        idleSince: string | null;
        stopsAt: string | null;
        lastStoppedAt: string | null;
        lastStopReason?: "idle" | "no-results" | null;
        noResultStopMinutes?: number;
        lastResultAt?: string | null;
        noResultStopsAt?: string | null;
    };
}

/**
 * GET /org-config/:id/draw-pin: the seed that regenerates an org config's random draws, the parameters that only
 * rescale them, its configurator parameters with that seed set (drawSeed), and the SimSet it came from; pinnable false
 * with a reason otherwise.
 */
export interface DrawPinDTO {
    orgConfigId: number;
    pinnable: boolean;
    reason: string | null;
    agentCount: number;
    replicate: number | null;
    drawSeed: number | null;
    /** Deprecated: same as drawSeed. */
    matrixSeed?: number | null;
    /** The parameters that only rescale the fixed draws (absent from servers before draw pinning was model-neutral). */
    rescalingParameters?: string[];
    modelName: string;
    configuratorName: string;
    configuratorParams: any;
    source: {
        simSetId: number;
        description: string;
        optimiserName: string;
        optimiserParams: any;
        simConfigParams: { id: number; days: number; randomStreamType: string };
    } | null;
}

/** A design point (convergence test): one parameter set under one set of simulation parameters (GET /design-point). */
export interface DesignPointDTO {
    id: number;
    state: string;
    converged: boolean;
    modelName: string;
    configuratorName: string;
    hash: string;
    configuratorParams: any;
    simConfigParams: { id: number; days: number; randomStreamType: string };
    agentCount: number;
    orgConfigs: number;
    runs: number;
    meanPerformance: number | null;
    sdPerformance: number | null;
    ceiling: number | null;
    meanShare: number | null;
    sdShare: number | null;
    failingShare: number | null;
    workingShare: number | null;
    /** The model's declared metrics (ModelPresentation.metrics) over the org configs that reported them; absent from older servers. */
    metrics?: { [metricId: string]: DesignPointMetricDTO };
    simSets: { id: number; description: string; steps: { stepCount: number; optimiserStateId: number }[] }[];
}

export interface DesignPointIndexDTO {
    failingBelow: number;
    workingAbove: number;
    designPoints: DesignPointDTO[];
}

/** One model metric over a design point's org configs: mean and spread of their means, and the share at or above its threshold. */
export interface DesignPointMetricDTO {
    mean: number | null;
    sd: number | null;
    orgConfigs: number;
    aboveShare: number | null;
}

export interface DesignPointViewDTO extends DesignPointDTO {
    failingBelow: number;
    workingAbove: number;
    orgConfigList: {
        orgConfigId: number;
        simConfigId: number;
        replicate: number | null;
        runCount: number;
        avgPerformance: number | null;
        stdDevPerformance: number | null;
        share: number | null;
        /** Mean of each metric over the org config's runs (absent from older servers). */
        metrics?: { [metricId: string]: number };
        state: string;
        converged: boolean;
    }[];
}

/** An experiment type the model offers (GET /experiment/types). */
export interface ExperimentTypeDTO {
    id: string;
    label: string;
    description: string;
    category: string;
    defaults: any | null;
}

/** One SimSet's outcome within an experiment (GET /experiment/:id/results). */
export interface ExperimentResultSimSetDTO {
    id: number;
    description: string;
    state: string;
    optimiserName: string;
    cell: { [key: string]: any } | null;
    latestStep: { optimiserStateId: number; stepCount: number; status: string; performance: number | null; result: any | null } | null;
    designPoints: (DesignPointDTO & { role: string | null })[];
}

export interface ExperimentResultsDTO {
    experiment: ExperimentDTO;
    simSets: ExperimentResultSimSetDTO[];
}

export interface OrgConfigSummaryDTO {
    agentCount: number;
    orgConfigCount: number;
    avgPerformance: number | null;
    bestPerformance: number | null;
    stdDevPerformance: number | null;
}
import { Paginated, PaginateQuery } from "aethon-paginate-types";
import { API, APIHost, APIRequestOptions } from "aethon-api-types";
import { environment } from "src/env/environment";
import * as openApi from "../swagger/swagger.json";
import { ApiService } from "src/app/root/services/api.service";
import { SpinnerService } from "src/app/root/components/spinner/spinner.service";
import { ProgressState } from "src/app/root/types/root.types";

@Injectable({
    providedIn: "root"
})
export class AnalystService {
    private _refreshTimer: Observable<number> = timer(0, 60000).pipe(shareReplay({ bufferSize: 1, refCount: true }));

    constructor(
        private apiService: ApiService,
        private spinnerService: SpinnerService
    ) {
        const host = AnalystService.apiHost(environment.host, window.location);
        const api = new API(host.protocol, host.name, openApi, host?.port, host?.basePath);
        this.apiService.setAPI(api);
    }

    /**
     * The API host: as configured, or, when the configured host name is empty, the address the analyst itself was
     * loaded from (the API served behind the same nginx, reachable however the browser reached the analyst, e.g. a
     * port forward).
     */
    static apiHost(configured: APIHost, location: Pick<Location, "protocol" | "hostname" | "port">): APIHost {
        if (configured?.name) return configured;
        return {
            ...configured,
            protocol: location.protocol.replace(":", "") as APIHost["protocol"],
            name: location.hostname,
            port: location.port ? Number(location.port) : undefined
        } as APIHost;
    }

    getRefeshTimer$(): Observable<number> {
        return this._refreshTimer;
    }

    getSimSets$(): Observable<SimSetDTO[]> {
        const operation: string = "SimSetController_index";
        return this.apiService.request$<SimSetDTO[]>(operation, {});
    }

    getSimSet$(id: number): Observable<SimSetDTO> {
        const operation: string = "SimSetController_view";
        const options: APIRequestOptions = { params: { id: id } };
        return this.apiService.request$<SimSetDTO>(operation, options);
    }

    /**
     * A SimSet without its org configs' agent tensors (GET /sim-set/:id/summary): every step, design point and sim
     * config, in the shape of getSimSet$, plus `version`. Served from the server's cache while the SimSet is unchanged.
     */
    getSimSetSummary$(id: number): Observable<SimSetDTO & { version: string }> {
        return this.apiService.request$<SimSetDTO & { version: string }>("SimSetController_summary", { params: { id } });
    }

    /** A stamp that changes whenever the SimSet's data changes (GET /sim-set/:id/version): cheap to poll. */
    getSimSetVersion$(id: number): Observable<{ id: number; state: string; version: string }> {
        return this.apiService.request$<{ id: number; state: string; version: string }>("SimSetController_version", { params: { id } });
    }

    createSimSet$(simSetDTO: SimSetDTO): Observable<SimSetDTO> {
        const operation: string = "SimSetController_create";
        const options: APIRequestOptions = { body: simSetDTO };
        return this.apiService.request$<SimSetDTO>(operation, options);
    }

    deleteSimSet$(id: number): Observable<void> {
        const operation: string = "SimSetController_delete";
        const options: APIRequestOptions = { params: { id: id } };
        return this.apiService.request$<void>(operation, options);
    }

    getOptimiserState$(id: number): Observable<OptimiserStateDTO<ConfiguratorParamData>> {
        const operation: string = "OptimiserStateController_view";
        const options: APIRequestOptions = { params: {id: id}};
        return this.apiService.request$<OptimiserStateDTO<ConfiguratorParamData>>(operation, options);
    }

    getSimSetSimConfigs$(simSetId: number, pageNumber: number = 1): Observable<Paginated<SimConfigDTO>> {
        const operation: string = "SimSetController_simConfigs";
        const options: APIRequestOptions = {
            params: { id: simSetId },
            query: { page: pageNumber, orderBy: [["avgPerformance", "DESC"]] } as PaginateQuery
        };
        return this.apiService.request$<Paginated<SimConfigDTO>>(operation, options);
    }

    getSimSetResultSet$(simSetId: number): Observable<ProgressState<ResultDTO[]>> {
        const operation: string = "SimSetController_results";
        const options: APIRequestOptions = { params: { id: simSetId } };
        return this.apiService.fetchAllPaginated$<ResultDTO[]>(operation, options);
    }

    getSimConfig$(id: number): Observable<SimConfigDTO> {
        const operation: string = "SimConfigController_view";
        const options: APIRequestOptions = { params: { id: id } };
        return this.apiService.request$<SimConfigDTO>(operation, options);
    }

    createSimConfig$(
        simSetId: number,
        orgConfigId: number,
        days: number = 100,
        randomStreamType: string = "random"
    ): Observable<SimConfigDTO> {
        const operation: string = "SimConfigController_create";
        const options: APIRequestOptions = { body: { simSetId: simSetId, orgConfigId, days, randomStreamType } };
        return this.apiService.request$<SimConfigDTO>(operation, options).pipe(
            map((response) => {
                return response;
            })
        );
    }

    getSimConfigResultSet$(simConfigId: number): Observable<ResultDTO[]> {
        const operation: string = "SimConfigController_results";
        const options: APIRequestOptions = { params: { id: simConfigId } };
        return this.apiService.request$<ResultDTO[]>(operation, options);
    }

    getResult$(id: number): Observable<ResultDTO> {
        const operation: string = "ResultController_view";
        const options: APIRequestOptions = { params: { id: id } };
        return this.apiService.request$<ResultDTO>(operation, options);
    }

    getOrgConfigSummary$(): Observable<OrgConfigSummaryDTO[]> {
        const operation: string = "OrgConfigController_summary";
        return this.apiService.request$<OrgConfigSummaryDTO[]>(operation, {});
    }

    getFleet$(): Observable<FleetDTO> {
        return this.apiService.request$<FleetDTO>("FleetController_get", {});
    }

    scaleFleet$(desired: number): Observable<FleetDTO> {
        return this.apiService.request$<FleetDTO>("FleetController_scale", { body: { desired } });
    }

    /** Queues a command for node processes (POST /arion/node/command). */
    sendNodeCommand$(type: NodeCommandType, scope: NodeCommandScope, target?: string, processes?: number): Observable<NodeCommandDTO> {
        const body: any = { type, scope };
        if (target !== undefined) body.target = target;
        if (processes !== undefined) body.processes = processes;
        return this.apiService.request$<NodeCommandDTO>("NodeController_command", { body });
    }

    /** The last day's node commands with their delivery counts. */
    getNodeCommands$(): Observable<NodeCommandDTO[]> {
        return this.apiService.request$<NodeCommandDTO[]>("NodeController_commands", {});
    }

    /** Estimated progress of one SimSet's current step (null before its first step exists). */
    getSimSetStepProgress$(id: number): Observable<StepProgressDTO | null> {
        return this.apiService.request$<StepProgressDTO | null>("ProgressController_simSet", { params: { id } });
    }

    getProgress$(): Observable<ProgressDTO> {
        return this.apiService.request$<ProgressDTO>("ProgressController_index", {});
    }

    /** The seed and settings to vary one org config's rescaling parameters on its own draws (see DrawPinDTO). */
    getOrgConfigDrawPin$(id: number): Observable<DrawPinDTO> {
        return this.apiService.request$<DrawPinDTO>("OrgConfigController_drawPin", { params: { id } });
    }

    /** The model's experiment types with their default parameters. */
    getExperimentTypes$(model: string): Observable<ExperimentTypeDTO[]> {
        return this.apiService.request$<ExperimentTypeDTO[]>("ExperimentController_types", { query: { model } as any });
    }

    /** Experiments, newest first, with state and progress. */
    getExperiments$(query: { modelName?: string; type?: string } = {}): Observable<ExperimentDTO[]> {
        return this.apiService.request$<ExperimentDTO[]>("ExperimentController_index", Object.keys(query).length ? { query: query as any } : {});
    }

    /** One experiment with its SimSets (each with its cell). */
    getExperiment$(id: number): Observable<ExperimentDTO> {
        return this.apiService.request$<ExperimentDTO>("ExperimentController_view", { params: { id } });
    }

    /** Each SimSet's latest step and that step's design points. */
    getExperimentResults$(id: number): Observable<ExperimentResultsDTO> {
        return this.apiService.request$<ExperimentResultsDTO>("ExperimentController_results", { params: { id } });
    }

    /** What creating the experiment would do (writes nothing). */
    previewExperiment$(dto: ExperimentCreateDTO): Observable<ExperimentPreview> {
        return this.apiService.request$<ExperimentPreview>("ExperimentController_preview", { body: dto });
    }

    /** Creates the experiment and all its SimSets in one transaction. */
    createExperiment$(dto: ExperimentCreateDTO): Observable<ExperimentDTO> {
        return this.apiService.request$<ExperimentDTO>("ExperimentController_create", { body: dto });
    }

    renameExperiment$(id: number, body: { name?: string; description?: string | null }): Observable<ExperimentDTO> {
        return this.apiService.request$<ExperimentDTO>("ExperimentController_patch", { params: { id }, body });
    }

    /** A new experiment of the same type, linked to the original, with new or the original's parameters. */
    duplicateExperiment$(id: number, body: { params?: any; name?: string; description?: string } = {}): Observable<ExperimentDTO> {
        return this.apiService.request$<ExperimentDTO>("ExperimentController_duplicate", { params: { id }, body });
    }

    /** Deletes the experiment and its SimSets. */
    deleteExperiment$(id: number): Observable<number> {
        return this.apiService.request$<number>("ExperimentController_delete", { params: { id } });
    }

    /** Every design point of a model with its outcomes (GET /design-point). */
    getDesignPoints$(model?: string): Observable<DesignPointIndexDTO> {
        return this.apiService.request$<DesignPointIndexDTO>("DesignPointController_index", model ? { query: { model } as any } : {});
    }

    /** One design point with its org configs (GET /design-point/:id). */
    getDesignPoint$(id: number): Observable<DesignPointViewDTO> {
        return this.apiService.request$<DesignPointViewDTO>("DesignPointController_view", { params: { id } });
    }

    getRunningOrgConfigs$(): Observable<OrgConfigDTO[]> {
        const operation: string = "OrgConfigController_running";
        return this.apiService.request$<OrgConfigDTO[]>(operation, {});
    }

    getOrgConfigsByAgentCount$(agentCount: number): Observable<OrgConfigDTO[]> {
        const operation: string = "OrgConfigController_byAgentCount";
        const options: APIRequestOptions = { params: { agentCount } };
        return this.apiService.request$<OrgConfigDTO[]>(operation, options);
    }

    getOrgConfigs$(query?: PaginateQuery): Observable<OrgConfigDTO[]> {
        const operation: string = "OrgConfigController_index";
        const options: APIRequestOptions = { query: query };
        return this.apiService.request$<OrgConfigDTO[]>(operation, options);
    }

    getOrgConfig$(id: number): Observable<OrgConfigDTO> {
        const operation: string = "OrgConfigController_view";
        const options: APIRequestOptions = { params: { id: id } };
        return this.apiService.request$<OrgConfigDTO>(operation, options);
    }

    createOrgConfig$<T extends ConfiguratorParamData>(
        configuratorParamsDTO: ConfiguratorParamsDTO<T>
    ): Observable<OrgConfigDTO> {
        const operation: string = "OrgConfigController_create";
        const options: APIRequestOptions = { body: configuratorParamsDTO };
        return this.apiService.request$<OrgConfigDTO>(operation, options);
    }

    deleteOrgConfig$(id: number): Observable<void> {
        const operation: string = "OrgConfigController_delete";
        const options: APIRequestOptions = { params: { id: id } };
        return this.apiService.request$<void>(operation, options);
    }

    getStateSpace$(resultId: number): Observable<StateSpace> {
        const operation = "StateSpaceController_index";
        const options: APIRequestOptions = { params: { id: resultId } };
        return this.apiService.request$<StateSpacePointDTO[]>(operation, options).pipe(
            map((stateSpaceDTO: StateSpacePointDTO[]) => {
                return new StateSpace(stateSpaceDTO);
            })
        );
    }

    generateConfigurationBatch$<T extends ConfiguratorParamData>(
        simSetId: number,
        configuratorParamsDTOs: ConfiguratorParamsDTO<T>[]
    ): Observable<SimConfigDTO> {
        let count = 0;
        const maxCount = configuratorParamsDTOs.length;
        return of(this.spinnerService.show()).pipe(
            switchMap(() => {
                return from(configuratorParamsDTOs);
            }),
            concatMap((configuratorParamsDTO) => {
                count++;
                this.spinnerService.updateProgress("Generating configuration " + count + " of " + maxCount);
                return this.createOrgConfig$(configuratorParamsDTO);
            }),
            concatMap((orgConfig) => {
                if (simSetId && orgConfig.id) {
                    return this.createSimConfig$(simSetId, orgConfig.id, 100, "random");
                } else {
                    throw new Error("SimSetId or OrgConfigId is missing");
                }
            }),
            finalize(() => {
                this.spinnerService.hide();
            }),
            catchError((error) => {
                console.error(error);
                this.spinnerService.hide();
                throw error;
            })
        );
    }

    getPercentComplete(simSet: SimSetDTO): string {
        return "n.a.";
    }
}
