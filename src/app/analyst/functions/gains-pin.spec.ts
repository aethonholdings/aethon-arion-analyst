import { C1 } from "aethon-arion-c1";
import { fixedValues, gainsSimSetFor, PINNED_INCENTIVE_MAX } from "./gains-pin";
import { c1GradientAscentDefaultOptimiserParams } from "../components/models/c1/constants/analyst-c1.constants";

export const pinFixture = (over: any = {}): any => {
    const source = c1GradientAscentDefaultOptimiserParams();
    (source.parameterSpace.find((p) => p.id === "gains.incentive") as any).domain = { type: "continuous", optimise: true, min: 0.000002, max: 0.00005, derivativeStepSize: 0.000001 };
    source.iterations = { learningRate: 0.002, tolerance: 0.001, max: 50, maxStepFraction: 0.05 } as any;
    return {
        orgConfigId: 6223,
        pinnable: true,
        reason: null,
        agentCount: 21,
        replicate: 163,
        matrixSeed: 987654321,
        modelName: "C1",
        configuratorName: "C1BaseConfigurator",
        configuratorParams: {
            board: { controlStep: false },
            gains: { judgment: 0.00004743091031381792, incentive: 0.000013065773854762135, influence: 0.0000382217121174855 },
            graph: "top-down",
            spans: 4,
            layers: 3,
            reporting: { unitPrice: 1, unitPayroll: 1 },
            matrixInit: { judgment: "random", incentive: "purposeful", influence: "purposeful" },
            hybridNoise: 0.5,
            influenceSigns: "attractive",
            actionStateProbability: 0.85,
            influenceNormalisation: "edge",
            matrixSeed: 987654321
        },
        source: {
            simSetId: 12,
            description: "Span 4 · Layers 3",
            optimiserName: "C1GradientAscentOptimiser",
            optimiserParams: source,
            simConfigParams: { id: 1, days: 100, randomStreamType: "random" }
        },
        ...over
    };
};

describe("Gains SimSet on one org config's matrices", () => {
    it("optimises only the gains, starting from the org config with its matrixSeed, everything else fixed at its values", () => {
        const s: any = gainsSimSetFor(pinFixture());
        expect(s.description).toBe("Gains · org config 6223");
        expect(s.optimiserName).toBe("C1GradientAscentOptimiser");
        expect(s.simConfigParams).toEqual({ id: 1, days: 100, randomStreamType: "random" });
        expect(s.optimiserParams.init).toEqual({ type: "defined", config: pinFixture().configuratorParams });
        expect(s.optimiserParams.iterations.learningRate).toBe(0.002); // from the source SimSet
        const older = pinFixture();
        delete older.source.optimiserParams.iterations.maxStepFraction;
        expect((gainsSimSetFor(older) as any).optimiserParams.iterations.maxStepFraction).toBe(c1GradientAscentDefaultOptimiserParams().iterations.maxStepFraction);
        const space = new Map<string, any>(s.optimiserParams.parameterSpace.map((p: any) => [p.id, p.domain]));
        expect([...space].filter(([, d]) => d.optimise).map(([id]) => id)).toEqual(["gains.influence", "gains.judgment", "gains.incentive"]);
        expect(space.get("spans")).toEqual({ type: "discrete", optimise: false, default: 4 });
        expect(space.get("layers")).toEqual({ type: "discrete", optimise: false, default: 3 });
        expect(space.get("matrixInit.judgment")).toEqual({ type: "categorical", optimise: false, default: "random" });
        expect(space.get("matrixInit.influence")).toEqual({ type: "categorical", optimise: false, default: "purposeful" });
        // judgment may fall to 0; incentive from the source range, raised to PINNED_INCENTIVE_MAX
        expect(space.get("gains.judgment").min).toBe(0);
        expect(space.get("gains.incentive")).toEqual({ type: "continuous", optimise: true, min: 0.000002, max: PINNED_INCENTIVE_MAX, derivativeStepSize: 0.000001 });
        expect(fixedValues(s)["spans"]).toBe("4");
        // the C1 optimiser accepts it and gives every design point the one org's matrices
        expect(C1.getOptimiser("C1GradientAscentOptimiser").validateParameters(s.optimiserParams)).toEqual([]);
        const state: any = C1.getOptimiser("C1GradientAscentOptimiser").initialise(s.optimiserParams, s);
        for (const dp of state.optimiserData.dataPoints) {
            expect(dp.data.inputs.multipleOrgConfigs).toBe(false);
            expect(dp.data.inputs.data.matrixSeed).toBe(987654321);
        }
    });

    it("widens a gain range to contain the org config's value, and refuses an org config that cannot be pinned", () => {
        const pin = pinFixture();
        pin.configuratorParams.gains.influence = 0.0002;
        const s: any = gainsSimSetFor(pin);
        expect(s.optimiserParams.parameterSpace.find((p: any) => p.id === "gains.influence").domain.max).toBe(0.0002);
        expect(() => gainsSimSetFor(pinFixture({ pinnable: false, reason: "made before per-replicate seeding" }))).toThrowError(/per-replicate seeding/);
    });

    it("uses the default iterations and ranges when the source was not a gradient ascent", () => {
        const s: any = gainsSimSetFor(pinFixture({ source: { ...pinFixture().source, optimiserName: "C1ControlExperimentOptimiser", optimiserParams: {} } }));
        expect(s.optimiserParams.iterations).toEqual(c1GradientAscentDefaultOptimiserParams().iterations);
        expect(s.optimiserParams.parameterSpace.find((p: any) => p.id === "gains.incentive").domain.min).toBe(0.000001);
    });
});
