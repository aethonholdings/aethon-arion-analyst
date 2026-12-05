import { Subject, of, throwError } from "rxjs";
import { SimSetViewContainerComponent } from "./sim-set/view/sim-set-view-container.component";
import { C1StructureRangeComponent } from "../components/models/c1/components/c1-structure-range/c1-structure-range.component";
import { OptimiserStateViewContainerComponent } from "./optimiser-state/view/optimiser-state-view-container.component";
import { OrgConfigIndexContainerComponent } from "./org-config/index/org-config-index-container.component";
import { SimSetCreateContainerComponent } from "./sim-set/create/sim-set-create-container.component";
import { OptimiserStateViewComponent } from "../components/core/optimiser-state/view/optimiser-state-view.component";
import { C1, C1Presentation } from "aethon-arion-c1";
import { ExperimentCreateContainerComponent } from "./experiment/experiment-create-container.component";
import { ControlExperimentResultComponent } from "./experiment/control-experiment-result.component";
import { MonitorContainerComponent, MONITOR_REFRESH_MS } from "./monitor/monitor-container.component";
import { SimConfigViewContainerComponent } from "./sim-config/view/sim-config-view-container.component";
import { discardPeriodicTasks, fakeAsync, tick } from "@angular/core/testing";
import { c1GradientAscentDefaultOptimiserParams } from "../components/models/c1/constants/analyst-c1.constants";
import { SimSetGainsCreateComponent } from "./sim-set/create/gains/sim-set-gains-create.component";
import { pinFixture } from "../functions/draw-pin.spec";
import { SimSetGridCreateContainerComponent } from "./sim-set/grid/sim-set-grid-create-container.component";
import { DesignPointDriversComponent } from "../components/core/design-point/drivers/design-point-drivers.component";
import { DesignPointIndexContainerComponent } from "./design-point/index/design-point-index-container.component";
import { designPoint } from "../functions/design-points.spec";

const route = (id = "5") => ({ snapshot: { paramMap: { get: () => id }, queryParamMap: { get: () => null } } }) as any;
const spinner = () => jasmine.createSpyObj("SpinnerService", ["show", "hide"]);
const router = () => jasmine.createSpyObj("Router", ["navigate"]);

describe("SimSetViewContainerComponent refresh", () => {
    const setup = (state: string = "running") => {
        const timer = new Subject<number>();
        const calls = { summary: 0, version: 0 };
        let version = "v1", fail = false;
        const service: any = {
            getRefeshTimer$: () => timer,
            getSimSetSummary$: () => {
                calls.summary++;
                return fail ? throwError(() => new Error("404")) : of({ id: 5, state, version, optimiserStates: [] });
            },
            getSimSetVersion$: () => {
                calls.version++;
                return fail ? throwError(() => new Error("404")) : of({ id: 5, state, version });
            }
        };
        const sp = spinner();
        const c = new SimSetViewContainerComponent(route(), router(), service, sp);
        c.ngOnInit();
        const seen: any[] = [], steps: any[] = [];
        c.simSetRefresh$.subscribe((s) => seen.push(s));
        c.stepsData$.subscribe((s) => steps.push(s));
        return { c, timer, calls, seen, steps, sp, setVersion: (v: string) => (version = v), setFail: (f: boolean) => (fail = f) };
    };

    it("loads the summary once, then only checks the version, reloading when it changes; survives errors", () => {
        const t = setup("running");
        t.timer.next(0);
        expect(t.calls).toEqual({ summary: 1, version: 0 }); // two template subscriptions, one request
        expect(t.seen.length).toBe(1);
        expect(t.steps).toEqual([[]]);
        t.timer.next(1); // unchanged: a version check, no reload
        expect(t.calls).toEqual({ summary: 1, version: 1 });
        expect(t.seen.length).toBe(1);
        t.setVersion("v2");
        t.timer.next(2); // changed: reloaded
        expect(t.calls).toEqual({ summary: 2, version: 2 });
        expect(t.seen.length).toBe(2);
        t.c.manualRefresh(); // manual: always reloads
        expect(t.calls.summary).toBe(3);
        t.setFail(true);
        t.timer.next(3);
        t.setFail(false);
        t.setVersion("v3");
        t.timer.next(4); // the stream is still alive after the error
        expect(t.calls.summary).toBe(4);
        expect(t.sp.show).toHaveBeenCalledTimes(t.calls.summary);
        expect(t.sp.hide).toHaveBeenCalledTimes(t.calls.summary);
        t.c.ngOnDestroy();
    });

    it("does not poll a finished SimSet, but reloads it on request", () => {
        const t = setup("completed");
        t.timer.next(0);
        expect(t.c.finished).toBeTrue();
        t.timer.next(1);
        t.timer.next(2);
        expect(t.calls).toEqual({ summary: 1, version: 0 });
        t.c.manualRefresh();
        expect(t.calls).toEqual({ summary: 2, version: 0 });
        t.c.ngOnDestroy();
    });
});

describe("OptimiserStateViewContainerComponent refresh", () => {
    it("shares the state between the view and the breadcrumbs and re-fetches on manual refresh", () => {
        const timer = new Subject<number>();
        let calls = 0;
        const service: any = { getRefeshTimer$: () => timer, getOptimiserState$: () => { calls++; return of({ id: 9, simSet: { id: 2 } }); } };
        const c = new OptimiserStateViewContainerComponent(route("9"), service, spinner(), router());
        c.ngOnInit();
        const crumbs: any[] = [];
        c.optimiserState$.subscribe();
        c.breadcrumbs$.subscribe((b) => crumbs.push(b));
        timer.next(0);
        expect(calls).toBe(1);
        expect(crumbs[0][1].label).toBe("SimSet 2");
        c.manualRefresh();
        expect(calls).toBe(2);
        c.ngOnDestroy();
    });
});

describe("OrgConfigIndexContainerComponent", () => {
    it("shows the rows of the latest selection even when an older response arrives last", () => {
        const timer = new Subject<number>();
        const responses: { [n: number]: Subject<any[]> } = { 13: new Subject(), 5: new Subject() };
        const service: any = {
            getRefeshTimer$: () => timer,
            getRunningOrgConfigs$: () => of([]),
            getOrgConfigSummary$: () => of([]),
            getOrgConfigsByAgentCount$: (n: number) => responses[n]
        };
        const sp = spinner();
        const c = new OrgConfigIndexContainerComponent(service, router(), route(), sp);
        c.ngOnInit();
        const tables: any[][] = [];
        c.tableRows$.subscribe((rows) => tables.push(rows));
        timer.next(0);
        c.selectAgentCount(13);
        c.selectAgentCount(5);
        responses[5].next([{ id: 50, simConfigs: [] }]);
        responses[13].next([{ id: 130, simConfigs: [] }]); // stale: must be ignored
        expect(tables[tables.length - 1].map((r) => r.orgConfigId)).toEqual([50]);
        expect(sp.hide).toHaveBeenCalled();
    });
});

describe("SimSetCreateContainerComponent", () => {
    const make = () => {
        const service: any = jasmine.createSpyObj("AnalystService", ["createSimSet$", "getSimSetSummary$"]);
        service.createSimSet$.and.returnValue(of({ id: 12 }));
        const r = router();
        const models: any = { getModels: () => [C1] };
        const c = new SimSetCreateContainerComponent(service, r, route() as any, models);
        return { c, service, r };
    };
    it("blocks submission and shows the validation errors for an invalid parameter space", () => {
        const { c, service } = make();
        const params = c1GradientAscentDefaultOptimiserParams();
        (params.parameterSpace[0].domain as any).min = 10; // spans min above max
        c.simSet = { modelName: "C1", optimiserParams: params } as any;
        c.createSimSet();
        expect(service.createSimSet$).not.toHaveBeenCalled();
        expect(c.errors.length).toBeGreaterThan(0);
    });
    it("submits a valid SimSet and navigates to it", () => {
        const { c, service, r } = make();
        c.simSet = { modelName: "C1", optimiserParams: c1GradientAscentDefaultOptimiserParams() } as any;
        c.createSimSet();
        expect(service.createSimSet$).toHaveBeenCalled();
        expect(r.navigate).toHaveBeenCalledWith(["/sim-set", 12]);
    });
    it("shows it is creating until the server answers", () => {
        const { c, service } = make();
        const answer = new Subject<any>();
        service.createSimSet$.and.returnValue(answer);
        c.simSet = { modelName: "C1", optimiserParams: c1GradientAscentDefaultOptimiserParams() } as any;
        c.createSimSet();
        expect(c.creating).toBeTrue();
        answer.next({ id: 3 }); answer.complete();
        expect(c.creating).toBeFalse();
    });
    it("shows the server's error message when creation fails", () => {
        const { c, service } = make();
        service.createSimSet$.and.returnValue(throwError(() => ({ error: { error: { message: "Invalid optimiser parameters: x" } } })));
        c.simSet = { modelName: "C1", optimiserParams: c1GradientAscentDefaultOptimiserParams() } as any;
        c.createSimSet();
        expect(c.errors).toEqual(["Invalid optimiser parameters: x"]);
    });
});

describe("OptimiserStateViewComponent", () => {
    const state = (avg: number) =>
        ({ convergenceTests: [{ configuratorParams: { hash: "abcdef123" }, simConfigs: [{ id: 1, orgConfigId: 7, avgPerformance: avg, state: "completed" }] }] }) as any;
    it("rebuilds its rows when the optimiser state input changes", () => {
        const c = new OptimiserStateViewComponent(router());
        c.optimiserState = state(10);
        c.ngOnChanges();
        expect(c.orgConfigRows[0].simConfigs[0].avgPerformance).toBe(10);
        c.optimiserState = state(20);
        c.ngOnChanges();
        expect(c.orgConfigRows.length).toBe(1);
        expect(c.orgConfigRows[0].simConfigs[0].avgPerformance).toBe(20);
        expect(c.orgConfigRows[0].configHash).toBe("abcdef12");
    });
});

describe("MonitorContainerComponent", () => {
    const progress = (results: number): any => ({
        generatedAt: "2026-01-01T00:10:00.000Z",
        activity: { windowMinutes: 5, dispatchedRuns: 10, results, failedRuns: 0, resultsPerMinute: results / 5, resultsLastHour: 99, inFlightRuns: 4, activeInstances: 4 },
        nodes: [],
        simSets: []
    });

    it("refreshes every 10 s and on demand, and keeps going after a failed request", fakeAsync(() => {
        let calls = 0, fail = false;
        const service: any = { getProgress$: () => { calls++; return fail ? throwError(() => new Error("down")) : of(progress(calls)); } };
        const c = new MonitorContainerComponent(service);
        c.ngOnInit();
        const seen: any[] = [];
        const sub = c.progress$.subscribe((p) => seen.push(p));
        tick(0);
        expect(calls).toBe(1); // first load straight away
        fail = true;
        c.refresh();
        expect(c.error).toBe("down");
        fail = false;
        c.refresh();
        expect(c.error).toBeNull();
        expect(seen.map((p) => p.activity.results)).toEqual([1, 3]);
        tick(MONITOR_REFRESH_MS);
        expect(calls).toBe(4);
        sub.unsubscribe();
        c.ngOnDestroy();
        discardPeriodicTasks();
    }));

    it("formats convergence, ages and machine ids", () => {
        const c = new MonitorContainerComponent({} as any);
        expect(c.convergedPercent({ simConfigs: 30, convergedSimConfigs: 13 } as any)).toBe(43);
        expect(c.convergedPercent({ simConfigs: 0, convergedSimConfigs: 0 } as any)).toBe(0);
        const now = "2026-01-01T12:00:00.000Z";
        expect(c.ago(null, now)).toBe("never");
        expect(c.ago("2026-01-01T11:59:48.000Z", now)).toBe("12 s ago");
        expect(c.ago("2026-01-01T11:56:00.000Z", now)).toBe("4 min ago");
        expect(c.ago("2026-01-01T09:00:00.000Z", now)).toBe("3 h ago");
        expect(c.shortId("aws-fleet")).toBe("aws-fleet");
        expect(c.shortId("a0a011aeb8aa6aa058232c58143fe66cdd80f55cda6c7e1005e9079b92a53b4d")).toBe("a0a011aeb8aa…");
    });
});

describe("ExperimentCreateContainerComponent", () => {
    const orgConfig = {
        id: 7,
        simConfigs: [{ days: 5 }],
        configuratorParams: {
            data: {
                spans: 3, layers: 2, graph: "top-down", actionStateProbability: 0.85, hybridNoise: 0.5,
                gains: { influence: 0.00005, judgment: 0.00004, incentive: 0.00009 },
                matrixInit: { influence: "random", judgment: "random", incentive: "purposeful" },
                reporting: { unitPrice: 1, unitPayroll: 1 },
                board: { controlStep: true }
            }
        }
    };
    const create = (query: { [k: string]: string }, service: any) => {
        const route: any = { snapshot: { queryParamMap: { get: (k: string) => query[k] ?? null } } };
        return new ExperimentCreateContainerComponent(route, router(), service, spinner());
    };

    const field = (c: ExperimentCreateContainerComponent, id: string) => c.fields.find((f) => f.id === id)!;

    it("pre-fills from an org config with the model's presented settings, keeps unshown ones and leaves the intervention's to the arms", () => {
        const c = create({ orgConfig: "7" }, { getOrgConfig$: () => of({ ...orgConfig, configuratorParams: { modelName: "C1", ...orgConfig.configuratorParams } }) });
        c.ngOnInit();
        expect(c.source).toBe("OrgConfig 7");
        expect(c.modelName).toBe("C1");
        expect(c.form!.days).toBe(5);
        expect(c.form!.orgConfigs).toBe(100);
        expect(c.form!.intervention).toBe("board.controlStep");
        expect(c.interventions.map((i) => i.id)).toEqual(["board.controlStep"]);
        expect(c.fields.some((f) => f.id === "board.controlStep")).toBeFalse(); // set by the intervention in each arm
        expect(field(c, "graph").kind).toBe("select");
        expect(field(c, "spans").kind).toBe("integer");
        field(c, "gains.influence").value = 0.00001;
        field(c, "matrixInit.influence").value = "purposeful";
        const config = c.config();
        expect(config.gains).toEqual({ influence: 0.00001, judgment: 0.00004, incentive: 0.00009 });
        expect(config.matrixInit.influence).toBe("purposeful");
        expect(config.hybridNoise).toBe(0.5);
        expect(c.problems()).toEqual([]);
    });

    it("refuses a model without interventions", () => {
        const c = create({ orgConfig: "7" }, { getOrgConfig$: () => of({ ...orgConfig, configuratorParams: { modelName: "Other", ...orgConfig.configuratorParams } }) });
        c.ngOnInit();
        expect(c.form).toBeNull();
        expect(c.error).toContain("declares no interventions");
    });

    it("submits a control experiment SimSet and reports invalid input", () => {
        let body: any = null;
        const service: any = { getOrgConfig$: () => of({ ...orgConfig, configuratorParams: { modelName: "C1", ...orgConfig.configuratorParams } }), createSimSet$: (b: any) => { body = b; return of({ id: 42 }); } };
        const c = create({ orgConfig: "7" }, service);
        c.ngOnInit();
        c.form!.orgConfigs = 1;
        expect(c.problems().length).toBe(1);
        c.submit();
        expect(body).toBeNull(); // not submitted while invalid
        c.form!.orgConfigs = 200;
        c.submit();
        expect(body.modelName).toBe("C1");
        expect(body.optimiserName).toBe("PairedExperimentOptimiser");
        expect(body.optimiserParams.orgConfigs).toBe(200);
        expect(body.optimiserParams.intervention).toBe("board.controlStep");
        expect(body.simConfigParams).toEqual({ days: 5, randomStreamType: "random" });
    });

    it("doubles the org configs when re-running an earlier experiment", () => {
        // an experiment made before the generic one: C1's control experiment, its intervention fixed by the optimiser
        const simSet = { id: 3, modelName: "C1", optimiserName: "C1ControlExperimentOptimiser", description: "exp", simConfigParams: { days: 2 }, optimiserParams: { orgConfigs: 60, config: orgConfig.configuratorParams.data } };
        const c = create({ simSet: "3" }, { getSimSetSummary$: () => of(simSet) });
        c.ngOnInit();
        expect(c.source).toBe("SimSet 3");
        expect(c.form!.orgConfigs).toBe(120);
        expect(c.form!.intervention).toBe("board.controlStep");
    });
});

describe("ControlExperimentResultComponent", () => {
    it("states whether the step has a detectable effect", () => {
        const c = new ControlExperimentResultComponent();
        const base = { control: 200, test: 160, standardError: 2.5, relativeDelta: -0.2, pairs: 8, testBetter: 0, controlBetter: 8, ties: 0 };
        expect(c.verdict({ ...base, delta: -40, ci95: [-44.9, -35.1], significant: true })).toContain("lowers performance by 40.00");
        expect(c.verdict({ ...base, delta: 1, ci95: [-3.9, 5.9], significant: false })).toContain("No detectable effect");
    });
});

describe("MonitorContainerComponent fleet scaling", () => {
    const fleet = { enabled: true, group: "arion-nodes", desired: 2, min: 0, max: 8, instances: [] };
    const setup = () => {
        const calls: number[] = [];
        const service: any = {
            getProgress$: () => of(null),
            scaleFleet$: (n: number) => { calls.push(n); return of({ ...fleet, desired: n }); }
        };
        return { c: new MonitorContainerComponent(service), calls };
    };

    it("scales after confirmation and states the start-up delay", () => {
        const { c, calls } = setup();
        c.ngOnInit();
        let asked = "";
        c.scaleFleet(fleet, 4, (m) => { asked = m; return true; });
        expect(asked).toContain("Run 4 node instances (now 2)");
        expect(calls).toEqual([4]);
        expect(c.fleetTarget).toBe(4);
        expect(c.fleetMessage).toContain("5 minutes");
        c.scaleFleet(fleet, 0, (m) => { asked = m; return true; });
        expect(asked).toContain("Stop every node instance");
        expect(calls).toEqual([4, 0]);
        c.ngOnDestroy();
    });

    it("does nothing without confirmation, for the current size, or out of range", () => {
        const { c, calls } = setup();
        c.scaleFleet(fleet, 3, () => false);
        c.scaleFleet(fleet, 2, () => true);
        c.scaleFleet(fleet, 9, () => true);
        c.scaleFleet(fleet, -1, () => true);
        c.scaleFleet({ enabled: false }, 1, () => true);
        expect(calls).toEqual([]);
    });
});

describe("MonitorContainerComponent fleet scaling, unchanged fleet", () => {
    it("reports a change the fleet does not show instead of success", () => {
        const fleet = { enabled: true, group: "arion-nodes", desired: 0, min: 0, max: 8, instances: [] };
        const service: any = { getProgress$: () => of(null), scaleFleet$: () => of({ ...fleet, desired: 0 }) };
        const c = new MonitorContainerComponent(service);
        c.scaleFleet(fleet, 3, () => true);
        expect(c.fleetMessage).toContain("was not changed");
        expect(c.fleetTarget).toBe(0);
    });
});

describe("API definition (swagger.json)", () => {
    it("uses only methods the API client sends as such (it turns any other method, e.g. PUT, into GET)", () => {
        const spec: any = require("../swagger/swagger.json");
        const methods = new Set<string>();
        for (const path of Object.keys(spec.paths)) for (const method of Object.keys(spec.paths[path])) methods.add(method.toLowerCase());
        for (const method of methods) expect(["get", "post", "patch", "delete"]).toContain(method);
        expect(spec.paths["/arion/fleet/scale"].post.operationId).toBe("FleetController_scale");
    });
});

describe("MonitorContainerComponent processes", () => {
    const proc = (id: string, instance: string | null, extra: any = {}): any => ({
        id, machineId: id.split(":")[0], instance, state: "idle", runId: null, simConfigId: null, clockTick: null, totalClockTicks: null,
        runStartedAt: null, completedRuns: 0, failedRuns: 0, averageRunMs: null, lastError: null, memoryMb: null, version: null,
        lastHeartbeatAt: "2026-01-01T00:00:00Z", silent: false, outdated: false, ...extra
    });
    const c = new MonitorContainerComponent({} as any);

    it("groups processes under their instance, fleet instances first, by process index", () => {
        const fleet: any = { enabled: true, instances: [{ id: "i-1", phase: "running" }] };
        const groups = c.processGroups([proc("m:mini:p9", "mini"), proc("f:i-1:10", "i-1"), proc("f:i-1:2", "i-1"), proc("x", null)], fleet);
        expect(groups.map((g) => [g.instance, g.phase, g.processes.map((p) => c.processIndex(p))])).toEqual([
            ["i-1", "running", ["2", "10"]],
            ["mini", null, ["p9"]],
            ["x", null, ["x"]]
        ]);
        expect(c.processGroups(undefined, null)).toEqual([]);
    });

    it("shows run progress and durations", () => {
        expect(c.runPercent(proc("a", null, { clockTick: 1440, totalClockTicks: 5760 }))).toBe(25);
        expect(c.runPercent(proc("a", null))).toBeNull();
        expect([c.duration(null), c.duration(41000), c.duration(192000), c.duration(5400000)]).toEqual(["–", "41 s", "3.2 min", "1.5 h"]);
        expect([c.duration(0), c.duration(167), c.duration(999.6), c.duration(2294), c.duration(9949)]).toEqual(["0 ms", "167 ms", "1000 ms", "2.3 s", "9.9 s"]);
    });
});

describe("MonitorContainerComponent remote commands and fleet outlook", () => {
    const setup = () => {
        const calls: any[] = [];
        const service: any = {
            getProgress$: () => of(null),
            sendNodeCommand$: (...args: any[]) => {
                calls.push(args);
                return of({ id: 7, type: args[0], scope: args[1], target: args[2] ?? null, delivered: 0, acknowledged: 0, failed: 0 });
            }
        };
        return { c: new MonitorContainerComponent(service), calls };
    };

    it("queues pause and resume of one process or instance at once, and asks first for the rest", () => {
        const { c, calls } = setup();
        const asked: string[] = [];
        const confirm = (m: string) => (asked.push(m), true);
        c.sendCommand("pause", "process", "m:i-1:0", undefined, confirm);
        c.sendCommand("resume", "instance", "i-1", undefined, confirm);
        expect(asked).toEqual([]);
        c.sendCommand("drain", "instance", "i-1", undefined, confirm);
        c.sendCommand("restart", "fleet", undefined, undefined, confirm);
        c.sendCommand("pause", "fleet", undefined, undefined, confirm);
        c.sendCommand("set-processes", "instance", "i-1", 2, confirm);
        expect(asked[0]).toContain("Drain the processes of i-1");
        expect(asked[1]).toContain("Restart every node process");
        expect(asked[2]).toContain("Pause every node process");
        expect(asked[3]).toContain("Run 2 node processes on i-1");
        expect(calls).toEqual([
            ["pause", "process", "m:i-1:0", undefined],
            ["resume", "instance", "i-1", undefined],
            ["drain", "instance", "i-1", undefined],
            ["restart", "fleet", undefined, undefined],
            ["pause", "fleet", undefined, undefined],
            ["set-processes", "instance", "i-1", 2]
        ]);
        expect(c.commandMessage).toContain("Command 7 (set-processes) queued");
        // declined: nothing sent
        c.sendCommand("restart", "process", "m:i-1:0", undefined, () => false);
        expect(calls.length).toBe(6);
    });

    it("counts down the idle auto-stop and formats times to finish", () => {
        const { c } = setup();
        const now = "2026-11-28T12:00:00.000Z";
        const fleet: any = { enabled: true, desired: 2, autoStop: { idleStopMinutes: 15, idleSince: "2026-11-28T11:50:00.000Z", stopsAt: "2026-11-28T12:05:00.000Z", lastStoppedAt: null } };
        expect(c.autoStopMinutes(fleet, now)).toBe(5);
        expect(c.autoStopMinutes({ ...fleet, desired: 0 }, now)).toBeNull();
        expect(c.autoStopMinutes({ ...fleet, autoStop: { ...fleet.autoStop, stopsAt: null } }, now)).toBeNull();
        expect([null, 45, 155, 927, 3000].map((m) => c.eta(m))).toEqual(["–", "45 min", "2 h 35 min", "15 h", "about 2 days"]);
        // the no-results warning reads the progress' last result and the fleet's instances
        const progress: any = { generatedAt: now, activity: { lastResultAt: "2026-11-28T11:45:00.000Z" }, outlook: { remainingRuns: 1000, resultsPerMinute: 20, resultsPerInstanceMinute: 10, bestResultsPerMinute: null, bestInstances: null } };
        const up: any = { ...fleet, max: 8, instances: [{ id: "i-1", phase: "building", launchTime: "2026-11-28T11:30:00.000Z" }], autoStop: { ...fleet.autoStop, noResultStopsAt: "2026-11-28T12:05:00.000Z" } };
        expect(c.noResults(progress, up)).toEqual({ instances: 1, minutes: 15 });
        expect(c.noResultStopMinutes(up, now)).toBe(5);
        expect(c.fullFleet(progress, up)).toEqual({ instances: 8, resultsPerMinute: 80, minutes: 13, capped: false });
        expect(c.fullFleet(progress, null)).toBeNull();
        // the server's disk: a warning below its level
        expect(c.diskLow({ ...progress, disk: { freeBytes: 1.5 * 1024 ** 3, totalBytes: 19 * 1024 ** 3, warnBelowBytes: 2 * 1024 ** 3 } })).toBeTrue();
        expect(c.diskLow({ ...progress, disk: { freeBytes: 9.4 * 1024 ** 3, totalBytes: 19 * 1024 ** 3, warnBelowBytes: 2 * 1024 ** 3 } })).toBeFalse();
        expect(c.diskLow({ ...progress, disk: null })).toBeFalse();
        expect([c.bytes(9.4 * 1024 ** 3), c.bytes(850 * 1024 ** 2), c.bytes(null)]).toEqual(["9.4 GB", "850 MB", "–"]);
    });

    it("finds the command endpoints in the API definition", () => {
        const spec: any = require("../swagger/swagger.json");
        expect(spec.paths["/arion/node/command"].post.operationId).toBe("NodeController_command");
        expect(spec.paths["/arion/node/command"].get.operationId).toBe("NodeController_commands");
    });
});

describe("SimConfigViewContainerComponent org config tab", () => {
    it("loads the org config once, when its tab is first opened, and keeps the SimSet context for its page", () => {
        const route: any = {
            snapshot: {
                paramMap: { get: () => "4310" },
                queryParamMap: { get: (k: string) => ({ simSetId: "5", optimiserStateId: "58", orgConfigId: "4310" } as any)[k] ?? null }
            }
        };
        const loaded: number[] = [];
        const service: any = { getSimConfig$: () => of({ id: 4310, orgConfigId: 4310 }), getOrgConfig$: (id: number) => (loaded.push(id), of({ id })) };
        const c = new SimConfigViewContainerComponent(route, service, {} as any);
        expect(c.orgConfig$).toBeUndefined();
        c.getOrgConfig$(4310);
        c.getOrgConfig$(4310);
        expect(loaded).toEqual([4310]);
        expect(c.orgConfigQueryParams()).toEqual({ simSetId: "5", optimiserStateId: "58" });
    });
});

describe("C1StructureRangeComponent (spans × layers set)", () => {
    const make = () => {
        const service: any = jasmine.createSpyObj("AnalystService", ["createSimSet$"]);
        service.createSimSet$.and.returnValue(of({ id: 1 }));
        const r = router();
        const c = new C1StructureRangeComponent(service, r, { getModels: () => [C1] } as any);
        return { c, service, r };
    };

    it("creates one named SimSet per combination, spans and layers fixed, other settings shared, large ones left out", () => {
        const { c, service, r } = make();
        c.range = { spansMin: 4, spansMax: 5, layersMin: 3, layersMax: 5 };
        c.prefix = "F, I purposeful";
        expect(c.combinations.length).toBe(6);
        expect(c.creatable.map((x) => c.name(x))).toEqual([
            "F, I purposeful · Span 4 · Layers 3",
            "F, I purposeful · Span 4 · Layers 4",
            "F, I purposeful · Span 5 · Layers 3",
            "F, I purposeful · Span 5 · Layers 4"
        ]);
        c.create();
        const sent = service.createSimSet$.calls.allArgs().map((a: any[]) => a[0]);
        expect(sent.map((x: any) => x.description)).toEqual(c.creatable.map((x) => c.name(x)));
        const fixed = (x: any, id: string) => x.optimiserParams.parameterSpace.find((p: any) => p.id === id).domain;
        expect(fixed(sent[1], "spans")).toEqual({ type: "discrete", default: 4, optimise: false });
        expect(fixed(sent[1], "layers")).toEqual({ type: "discrete", default: 4, optimise: false });
        expect(sent.every((x: any) => x.modelName === "C1" && x.optimiserName === "C1GradientAscentOptimiser")).toBeTrue();
        expect(fixed(sent[0], "gains.incentive")).toEqual(fixed(c.simSet, "gains.incentive"));
        expect(r.navigate).toHaveBeenCalledWith(["/sim-set"]);
    });

    it("lists the combinations that failed and keeps the ones created", () => {
        const { c, service, r } = make();
        let n = 0;
        service.createSimSet$.and.callFake(() => (++n === 2 ? throwError(() => ({ message: "boom" })) : of({ id: n })));
        c.range = { spansMin: 2, spansMax: 3, layersMin: 2, layersMax: 2 };
        c.create();
        expect(c.errors).toEqual(["1 of 2 SimSets created; these failed:", "Span 3 · Layers 2: boom"]);
        expect(r.navigate).not.toHaveBeenCalled();
    });

    it("shows progress while creating: how many are done and which one is being created", () => {
        const { c, service } = make();
        const pending: Subject<any>[] = [];
        service.createSimSet$.and.callFake(() => {
            const s = new Subject<any>();
            pending.push(s);
            return s;
        });
        c.range = { spansMin: 2, spansMax: 4, layersMin: 2, layersMax: 2 };
        c.create();
        expect(c.creating).toBeTrue();
        expect(c.progress).toEqual({ done: 0, total: 3, current: "Span 2 · Layers 2" });
        pending[0].next({ id: 1 }); pending[0].complete();
        expect(c.progress).toEqual({ done: 1, total: 3, current: "Span 3 · Layers 2" });
        pending[1].next({ id: 2 }); pending[1].complete();
        pending[2].next({ id: 3 }); pending[2].complete();
        expect(c.creating).toBeFalse();
        expect(c.progress).toBeNull();
    });

    it("creates nothing for an empty or oversized range", () => {
        const { c, service } = make();
        c.range = { spansMin: 5, spansMax: 5, layersMin: 5, layersMax: 6 };
        c.create();
        expect(service.createSimSet$).not.toHaveBeenCalled();
        expect(c.errors[0]).toContain("create no SimSet");
    });
});

describe("SimSetCreateContainerComponent tabs", () => {
    const withQuery = (q: any) => ({ snapshot: { paramMap: { get: () => null }, queryParamMap: { get: (k: string) => q[k] ?? null } } }) as any;
    const service: any = jasmine.createSpyObj("AnalystService", ["createSimSet$", "getSimSetSummary$"]);
    service.getSimSetSummary$.and.returnValue(of({ id: 2, description: "x", optimiserParams: {} }));

    it("opens the single SimSet form by default and when cloning, the set form with ?tab=range", () => {
        const a = new SimSetCreateContainerComponent(service, router(), withQuery({}), { getModels: () => [C1] } as any);
        a.ngOnInit();
        expect(a.activeTab).toBe("single");
        const b = new SimSetCreateContainerComponent(service, router(), withQuery({ tab: "range" }), { getModels: () => [C1] } as any);
        b.ngOnInit();
        expect(b.activeTab).toBe("range");
        const c = new SimSetCreateContainerComponent(service, router(), withQuery({ tab: "range", cloneId: "2" }), { getModels: () => [C1] } as any);
        c.ngOnInit();
        expect(c.activeTab).toBe("single");
    });
});

describe("SimSetGainsCreateComponent (optimise on one org config's fixed draws)", () => {
    const make = (pin: any) => {
        const service: any = jasmine.createSpyObj("AnalystService", ["getOrgConfigDrawPin$", "createSimSet$"]);
        service.getOrgConfigDrawPin$.and.returnValue(of(pin));
        service.createSimSet$.and.returnValue(of({ id: 77 }));
        const r = router();
        const c = new SimSetGainsCreateComponent(service, r, { getModels: () => [C1] } as any);
        c.orgConfigId = pin.orgConfigId;
        c.ngOnChanges();
        return { c, service, r };
    };

    it("loads the org config's pin, locks every setting but the rescaling parameters, and creates the SimSet", () => {
        const { c, service, r } = make(pinFixture());
        expect(service.getOrgConfigDrawPin$).toHaveBeenCalledWith(6223);
        expect(c.rescalingLabels()).toBe("Influence gain, Judgment gain and Incentive gain");
        expect(c.locked).toContain("spans");
        expect(c.locked).not.toContain("gains.judgment");
        expect(c.lockedValues["layers"]).toBe("3");
        c.create();
        expect(c.errors).toEqual([]);
        expect(service.createSimSet$.calls.mostRecent().args[0].optimiserParams.init.config.drawSeed).toBe(987654321);
        expect(r.navigate).toHaveBeenCalledWith(["/sim-set", 77]);
    });

    it("shows why an org config cannot be pinned and offers nothing to create", () => {
        const { c, service } = make(pinFixture({ pinnable: false, reason: "made before per-replicate seeding", matrixSeed: null }));
        expect(c.simSet).toBeNull();
        expect(c.pin?.reason).toContain("per-replicate");
        c.create();
        expect(service.createSimSet$).not.toHaveBeenCalled();
    });
});

describe("DesignPointDriversComponent", () => {
    it("starts from the default model, refits on changes and groups the scatter by agents", () => {
        const c = new DesignPointDriversComponent();
        c.regressors = C1Presentation.regressors as any;
        c.points = Array.from({ length: 60 }, (_, i) => designPoint(i + 1, { agentCount: i % 2 ? 7 : 21 }));
        c.ngOnChanges();
        expect(c.selected).not.toContain("agents");
        expect(c.selected).not.toContain("gains.judgment");
        expect(c.selected).toContain("judgmentIncentiveRatio");
        expect(c.model?.fit).toBeTruthy();
        expect(c.rows.length).toBe(c.regressors.length);
        expect(new Set(c.scatter.map((p) => p.group))).toEqual(new Set(["7 agents", "21 agents"]));
        c.toggle("judgmentIncentiveRatio");
        expect(c.model?.design.columns.some((x) => x.name === "judgmentIncentiveRatio")).toBeFalse();
        c.outcome = "meanShare";
        c.recompute();
        expect(c.proportion).toBeFalse();
        expect(c.pValue(0.0004)).toBe("< 0.001");
        expect(c.percent(0.302)).toBe("30.2%");
    });
});

describe("DesignPointIndexContainerComponent", () => {
    it("loads the design points, filters by org configs and SimSet, and sorts", () => {
        const service: any = { getDesignPoints$: () => of({ failingBelow: 0.1, workingAbove: 0.8, designPoints: [designPoint(1, { orgConfigs: 5 }), designPoint(2, { simSetId: 9 }), designPoint(3)] }) };
        const c = new DesignPointIndexContainerComponent(service, router(), route());
        c.ngOnInit();
        expect(c.all.length).toBe(3);
        expect(c.shown.map((p) => p.id)).toEqual([2, 3]); // design point 1 has 5 org configs
        expect(c.simSets.map((s) => s.id)).toContain(9);
        c.simSetId = 9;
        c.applyFilter();
        expect(c.shown.map((p) => p.id)).toEqual([2]);
        c.simSetId = null;
        c.minOrgConfigs = 1;
        c.applyFilter();
        c.sortBy("id");
        expect(c.shown.map((p) => p.id)).toEqual([3, 2, 1]);
    });
});
