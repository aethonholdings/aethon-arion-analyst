import { apiError, applyParamFields, cellKeys, varyingKeys, experimentRoute, formatValue, groupParamFields, measureValue, paramFields, pivot, resultMeasures, resultsCsv } from "./experiments";

const dp = (role: string | null, meanShare: number, failingShare: number, metrics: any = {}): any => ({
    id: Math.random(),
    hash: role ?? "h",
    role,
    orgConfigs: 10,
    meanShare,
    failingShare,
    workingShare: 1 - failingShare,
    metrics
});

const row = (id: number, cell: any, result: any, points: any[]): any => ({
    id,
    description: `SimSet ${id}`,
    state: "completed",
    optimiserName: "PairedExperimentOptimiser",
    cell,
    latestStep: { optimiserStateId: id, stepCount: 0, status: "completed", performance: null, result },
    designPoints: points
});

describe("experiments functions", () => {
    it("routes each type to its form, other types to the generic page", () => {
        expect(experimentRoute("gradient-ascent", "C1").route).toEqual(["/experiment/new/gradient-ascent"]);
        expect(experimentRoute("c1-structure-sweep", "C1").queryParams).toEqual({ model: "C1", tab: "range" });
        expect(experimentRoute("paired", "C1").route).toEqual(["/experiment/new/paired"]);
        expect(experimentRoute("fixed-draws", "C1").needs).toContain("org config");
        expect(experimentRoute("c1-frontier", "C1")).toEqual({ route: ["/experiment/new", "c1-frontier"], queryParams: { model: "C1" } });
    });

    it("turns parameters into fields and back, nested objects as groups", () => {
        const params = { ratios: [0.3, 1], incentive: 2e-5, base: { graph: "top-down", gains: { influence: 1 } }, structures: [{ spans: 2 }], on: true, names: ["edge", "none"] };
        const fields = paramFields(params);
        expect(fields.map((f) => [f.path, f.kind])).toEqual([
            ["ratios", "numbers"],
            ["incentive", "number"],
            ["base.graph", "text"],
            ["base.gains.influence", "number"],
            ["structures", "json"],
            ["on", "boolean"],
            ["names", "texts"]
        ]);
        expect(groupParamFields(fields).map((g) => g.label)).toEqual(["Settings", "Base", "Base › Gains"]);
        expect(applyParamFields(params, fields)).toEqual({ params, problems: [] });
        fields[0].value = "0.5, 2, 4";
        fields[3].value = "3";
        fields[4].value = '[{"spans":4}]';
        const changed = applyParamFields(params, fields);
        expect(changed.problems).toEqual([]);
        expect(changed.params.ratios).toEqual([0.5, 2, 4]);
        expect(changed.params.base.gains.influence).toBe(3);
        expect(changed.params.structures).toEqual([{ spans: 4 }]);
        expect(params.ratios).toEqual([0.3, 1]); // the original is not changed
        fields[0].value = "1, x";
        fields[4].value = "[";
        expect(applyParamFields(params, fields).problems).toEqual(["ratios: numbers separated by commas", "structures: not valid JSON"]);
    });

    it("offers the result's numbers, then outcomes per arm, and reads them", () => {
        const rows = [
            row(1, { spans: 2, ratio: 1 }, { delta: -5, ci95: [-7, -3], significant: true }, [dp("control", 0.8, 0.1), dp("test", 0.6, 0.3, { recovery: { mean: 0.5 } })]),
            row(2, { spans: 4, ratio: 1 }, { delta: -1, ci95: [-2, 0], significant: false }, [dp("control", 0.7, 0.2), dp("test", 0.65, 0.25, { recovery: { mean: 0.9 } })])
        ];
        const ids = resultMeasures(rows).map((m) => m.id);
        expect(ids.slice(0, 3)).toEqual(["result.delta", "result.ci95.0", "result.ci95.1"]);
        expect(ids).toContain("dp.control.failingShare");
        expect(ids).toContain("dp.test.metric.recovery");
        expect(ids).not.toContain("dp.control.metric.recovery");
        expect(measureValue(rows[0], "result.ci95.1")).toBe(-3);
        expect(measureValue(rows[0], "dp.test.failingShare")).toBe(0.3);
        expect(measureValue(rows[1], "dp.test.metric.recovery")).toBe(0.9);
        expect(measureValue(rows[0], "dp.control.orgConfigs")).toBe(10);
        expect(cellKeys(rows)).toEqual(["spans", "ratio"]);
        expect(varyingKeys(rows)).toEqual(["spans"]);
    });

    it("averages over the latest step's design points when they have no roles", () => {
        const rows = [row(1, null, null, [dp(null, 0.2, 0.5), dp(null, 0.4, 0.1)])];
        expect(resultMeasures(rows)[0].id).toBe("dp.*.meanShare");
        expect(measureValue(rows[0], "dp.*.meanShare")).toBeCloseTo(0.3, 10);
    });

    it("pivots a measure over two settings, averaging repeats, numbers sorted", () => {
        const rows = [
            row(1, { a: 10, b: "x" }, { delta: 1 }, []),
            row(2, { a: 2, b: "x" }, { delta: 2 }, []),
            row(3, { a: 2, b: "y" }, { delta: 3 }, []),
            row(4, { a: 2, b: "y" }, { delta: 5 }, [])
        ];
        const t = pivot(rows, "a", "b", "result.delta");
        expect(t.rowValues).toEqual([2, 10]);
        expect(t.colValues).toEqual(["x", "y"]);
        expect(t.cells).toEqual([[2, 4], [1, null]]);
        expect([t.min, t.max]).toEqual([1, 4]);
        expect(pivot(rows, "a", null, "result.delta").cells).toEqual([[10 / 3], [1]]);
    });

    it("formats values, writes CSV and reads API errors", () => {
        expect(formatValue(0.00002)).toBe("2.00e-5");
        expect(formatValue(null)).toBe("-");
        expect(formatValue(true)).toBe("yes");
        const rows = [row(1, { a: 1 }, { delta: 2 }, [])];
        expect(resultsCsv(rows, [{ id: "result.delta", label: "Effect: Delta" }])).toBe("simSetId,description,state,a,Effect: Delta\n1,SimSet 1,completed,1,2");
        expect(apiError({ error: { message: ["a", "b"] } })).toBe("a; b");
        expect(apiError({ error: { error: { message: "x" } } })).toBe("x");
        expect(apiError({ message: "y" })).toBe("y");
        expect(apiError(undefined)).toBe("The request failed");
    });
});
