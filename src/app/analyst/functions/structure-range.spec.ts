import { agentCount, combinations, currentStructure, MAX_AGENTS, nameFor, simSetFor, supportsStructureRange } from "./structure-range";
import { c1GradientAscentDefaultOptimiserParams } from "../components/models/c1/constants/analyst-c1.constants";

describe("Spans and layers range", () => {
    const base: any = { modelName: "C1", description: "Base", optimiserParams: c1GradientAscentDefaultOptimiserParams(), simConfigParams: { days: 100 } };

    it("counts agents as C1 builds organisations", () => {
        expect([agentCount(3, 2), agentCount(3, 3), agentCount(3, 4), agentCount(5, 4), agentCount(5, 5), agentCount(1, 4)]).toEqual([4, 13, 40, 156, 781, 4]);
    });

    it("lists every combination and leaves out those above the agent limit", () => {
        const c = combinations({ spansMin: 2, spansMax: 5, layersMin: 2, layersMax: 5 });
        expect(c.length).toBe(16);
        expect(c.filter((x) => x.tooLarge).map((x) => `${x.spans}x${x.layers}`)).toEqual(["4x5", "5x5"]);
        expect(c.every((x) => x.tooLarge === x.agents > MAX_AGENTS)).toBeTrue();
        expect(c.find((x) => x.spans === 3 && x.layers === 4)!.bytesPerStep).toBe(210 * 28 * 1600);
        expect(combinations({ spansMin: 3, spansMax: 2, layersMin: 2, layersMax: 2 })).toEqual([]);
        expect(combinations({ spansMin: 0, spansMax: 2, layersMin: 2, layersMax: 2 })).toEqual([]);
    });

    it("fixes spans and layers in a copy, leaving every other setting and the original untouched", () => {
        const s: any = simSetFor(base, 4, 3);
        const entry = (x: any, id: string) => x.optimiserParams.parameterSpace.find((p: any) => p.id === id);
        expect([entry(s, "spans").domain.default, entry(s, "spans").domain.optimise]).toEqual([4, false]);
        expect([entry(s, "layers").domain.default, entry(s, "layers").domain.optimise]).toEqual([3, false]);
        expect(entry(s, "layers").domain).toEqual({ type: "discrete", default: 3, optimise: false });
        expect(s.description).toBe("Span 4 · Layers 3");
        expect((simSetFor(base, 4, 3, " F, I purposeful ") as any).description).toBe("F, I purposeful · Span 4 · Layers 3");
        expect(nameFor(2, 5)).toBe("Span 2 · Layers 5");
        expect(nameFor(2, 5, "  ")).toBe("Span 2 · Layers 5");
        expect(entry(s, "gains.incentive")).toEqual(entry(base, "gains.incentive"));
        expect(s.optimiserParams.iterations).toEqual(base.optimiserParams.iterations);
        expect(s.simConfigParams).toEqual(base.simConfigParams);
        expect(entry(base, "spans").domain.default).not.toBe(4);
        // the range starts from the form's values, or 3 and 2 when the form has none
        const fixed = simSetFor(base, 5, 4);
        expect(currentStructure(fixed)).toEqual({ spans: 5, layers: 4 });
        expect(currentStructure({ optimiserParams: { parameterSpace: [] } } as any)).toEqual({ spans: 3, layers: 2 });
        expect(supportsStructureRange(base)).toBeTrue();
        expect(supportsStructureRange({ optimiserParams: { orgConfigs: 10 } } as any)).toBeFalse();
    });
});
