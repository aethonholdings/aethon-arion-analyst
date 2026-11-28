import { shapeSimSet } from "./sim-set-shape";
import { fixedSettings, optimiserSettings, outcome, parametersFound, plainName, simulationSettings, stopReason, summaryKind } from "./summary";
import { formatValue, parameterLabel, presentationFor } from "./presentation";

const simSet5: any = require("./fixtures/sim-set-5.json");

describe("SimSet summary (SimSet views B0 to B5)", () => {
    const steps = shapeSimSet(simSet5);

    it("picks the summary by model and optimiser, with a generic fallback", () => {
        expect(summaryKind(simSet5)).toBe("gradient-ascent");
        expect(summaryKind({ modelName: "C1", optimiserName: "C1ControlExperimentOptimiser" })).toBe("control-experiment");
        expect(summaryKind({ modelName: "C3", optimiserName: "C1GradientAscentOptimiser" })).toBe("generic");
        expect(presentationFor("C3")).toBeNull();
        expect(parameterLabel("C3", "gains.incentive")).toBe("gains.incentive");
        expect(formatValue("C3", "x", 0.5)).toBe("0.5");
        expect(plainName("C1GradientAscentOptimiser", "C1")).toBe("Gradient ascent");
        expect(plainName("C1BaseConfigurator", "C1")).toBe("Base configurator");
    });

    it("explains why the optimisation stopped", () => {
        expect(stopReason(simSet5, steps).code).toBe("loop");
        expect(stopReason({ ...simSet5, state: "running" }, steps).code).toBe("running");
        expect(stopReason({ ...simSet5, state: "failed" }, steps).code).toBe("failed");
        expect(stopReason({ ...simSet5, optimiserParams: { ...simSet5.optimiserParams, iterations: { max: 3 } } }, steps).code).toBe("iteration-limit");
        const converged = steps.map((s, i) => (i === steps.length - 1 ? { ...s, converged: true } : s));
        expect(stopReason(simSet5, converged).code).toBe("converged");
        expect(stopReason(simSet5, []).code).toBe("not-started");
    });

    it("reports the outcome from the centre's converged org configs, noting the optimiser's figure where it differs", () => {
        const o = outcome(steps);
        expect(o.start!.stepCount).toBe(0);
        expect(o.start!.performance).toBeCloseTo(38183.3, 0);
        expect(o.final!.performance).toBeCloseTo(38361.8, 0);
        expect(o.change!).toBeCloseTo(178.4, 0);
        expect(o.relativeChange! * 100).toBeCloseTo(0.467, 2);
        expect(o.cappedSteps).toEqual([{ stepCount: 0, optimiserFigure: jasmine.any(Number) as any, capped: 2 }]);
        expect(o.series.length).toBe(3);
    });

    it("lists the optimised parameters' start and end, with the bound reached", () => {
        const found = parametersFound(simSet5, steps);
        expect(found.map((p) => p.label)).toEqual(["Influence gain", "Judgment gain", "Incentive gain"]);
        const incentive = found[2];
        expect([incentive.startText, incentive.finalText, incentive.atBound]).toEqual(["1.98e-5 per s", "1.00e-4 per s", "upper"]);
        expect(found[1].atBound).toBeNull();
        expect(found[1].relativeChange!).toBeCloseTo(-0.86, 2);
    });

    it("groups the fixed settings in plain words, each once", () => {
        const groups = fixedSettings(simSet5, steps);
        expect(groups.map((g) => g.group)).toEqual(["Structure", "Initialisation", "Behaviour", "Board", "Reporting"]);
        const all = groups.flatMap((g) => g.settings);
        expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
        expect(all.find((s) => s.id === "graph")!.value).toBe("Top-down tree");
        expect(all.find((s) => s.id === "matrixInit.influence")!.value).toBe("Purposeful");
        expect(all.find((s) => s.id === "actionStateProbability")!.value).toBe("85%");
        // optimised parameters are not fixed settings
        expect(all.some((s) => s.id.startsWith("gains."))).toBeFalse();
        // in a control experiment, the control step is what is compared
        const experiment: any = { ...simSet5, optimiserName: "C1ControlExperimentOptimiser" };
        const step = fixedSettings(experiment, steps).flatMap((g) => g.settings).find((s) => s.id === "board.controlStep");
        expect(step!.value).toBe("compared: off (control) and on (test)");
    });

    it("describes the optimiser and simulation settings", () => {
        const optimiser = optimiserSettings(simSet5);
        expect(optimiser.find((s) => s.id === "maxStepFraction")!.value).toBe("5% of a parameter's range");
        expect(optimiser.find((s) => s.id === "derivative.gains.incentive")!.value).toBe("1.00e-6 per s");
        expect(simulationSettings(simSet5).map((s) => s.value)).toEqual(["100", "1136049323", "random"]);
        expect(optimiserSettings({ modelName: "C3", optimiserName: "X", optimiserParams: { a: 1 } } as any)).toEqual([{ id: "a", label: "a", value: "1" }]);
    });
});
