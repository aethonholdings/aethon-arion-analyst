import { designPercentiles, RUN_CAP, shapeSimSet, shapeStep } from "./sim-set-shape";

// SimSet 5 (C1 gradient ascent, 2026-11-28), steps 0, 1 and 26, org config tensors removed
const simSet5: any = require("./fixtures/sim-set-5.json");

describe("shapeSimSet (SimSet views step V0)", () => {
    const steps = shapeSimSet(simSet5);

    it("shapes steps into design points and replicates", () => {
        expect(steps.map((s) => s.stepCount)).toEqual([0, 1, 26]);
        expect(steps.map((s) => s.designPoints.length)).toEqual([7, 7, 6]);
        expect(steps[0].designPoints.map((p) => p.replicates.length)).toEqual([20, 16, 23, 20, 20, 22, 17]);
        expect(steps[2].designPoints.every((p) => p.replicates.length === 10)).toBeTrue();
    });

    it("names each design point's role from the optimiser's data points: the centre, then each parameter up and down", () => {
        const roles = steps[0].designPoints.map((p) => `${p.role.kind}:${p.role.id}:${p.role.direction ?? ""}`);
        expect(roles).toEqual([
            "reference:x:",
            "perturbed:gains.incentive:1",
            "perturbed:gains.incentive:-1",
            "perturbed:gains.influence:1",
            "perturbed:gains.influence:-1",
            "perturbed:gains.judgment:1",
            "perturbed:gains.judgment:-1"
        ]);
        // step 26: incentive at its upper bound, so only the point below
        expect(steps[2].designPoints.filter((p) => p.role.id === "gains.incentive").map((p) => p.role.direction)).toEqual([-1]);
        expect(steps[2].reference?.role.id).toBe("x");
    });

    it("leaves replicates at the run cap out of the mean and counts them", () => {
        const centre = steps[0].reference!;
        expect(centre.atRunCap).toBe(2);
        expect(centre.replicates.filter((r) => r.atRunCap).every((r) => r.runs >= RUN_CAP)).toBeTrue();
        expect(centre.mean!).toBeCloseTo(38183.3, 0);
        // the optimiser's own figure includes them
        expect(steps[0].performance!).toBeCloseTo(36119.7, 0);
    });

    it("gives each point its paired difference from the centre with a standard error", () => {
        const incentiveUp = steps[0].designPoints[1].difference!;
        expect(incentiveUp.mean).toBeCloseTo(14.94, 1);
        expect(incentiveUp.se).toBeCloseTo(2.66, 1);
        expect(incentiveUp.pairs).toBe(14);
        expect(incentiveUp.significant).toBeTrue();
        const influenceUp = steps[0].designPoints[3].difference!;
        expect(influenceUp.significant).toBeFalse();
        // identical outcomes (common random numbers, derivative step too small): 0 and not significant
        const flat = steps[2].designPoints.find((p) => p.role.id === "gains.influence")!.difference!;
        expect([flat.mean, flat.se, flat.significant]).toEqual([0, 0, false]);
        expect(steps[0].reference!.difference).toBeNull();
    });

    it("ranks design points across the SimSet by mid-rank, sharing ties, and gives none below the minimum count", () => {
        const pct = designPercentiles(steps);
        const last = steps[2].designPoints.map((p) => pct.get(p.convergenceTestId));
        // the centre and the two identical influence points tie
        expect(last[0]).toBe(last[2]);
        expect(last[2]).toBe(last[3]);
        expect(Math.max(...(last as number[]))).toBeLessThan(100);
        expect(Math.min(...[...pct.values()].map((v) => v as number))).toBeGreaterThanOrEqual(0);
        const few = designPercentiles([steps[2]], 100);
        expect([...few.values()].every((v) => v === null)).toBeTrue();
    });

    it("keeps a zero mean as data, and tolerates a step without optimiser data", () => {
        const state: any = {
            id: 1, stepCount: 0, status: "running", converged: false, optimiserData: {},
            convergenceTests: [{ id: 9, state: "running", converged: false, configuratorParams: { hash: "h", data: {} }, simConfigs: [{ id: 3, orgConfigId: 4, runCount: 2, avgPerformance: 0, stdDevPerformance: 1, state: "running", orgConfig: { replicate: 1 } }] }]
        };
        const step = shapeStep(state);
        expect(step.designPoints[0].mean).toBe(0);
        expect(step.designPoints[0].role.kind).toBe("other");
        expect(step.reference).toBeNull();
    });
});
