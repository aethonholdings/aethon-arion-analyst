import { C1Presentation } from "aethon-arion-c1";
import { aggregatedLogistic, weightedLeastSquares } from "./regression";
import { buildDesign, designPointsCsv, filterDesignPoints, fitOutcome, multiple, outcomeDefinition, outcomesFor, outcomeValue, outcomeWeight, transformedValue, univariate } from "./design-points";

const regressors = C1Presentation.regressors!;
const reg = (id: string) => regressors.find((r) => r.id === id)!;

/** A synthetic design point; failing share rises with the judgment to incentive ratio. */
export const designPoint = (id: number, over: any = {}): any => {
    const judgment = over.judgment ?? 3e-5 * (1 + (id % 7) / 3);
    const incentive = over.incentive ?? 1e-5 * (1 + (id % 5) / 4);
    const ratio = judgment / incentive;
    const orgConfigs = over.orgConfigs ?? 30 + (id % 4) * 10;
    const failing = over.failingShare ?? Math.min(0.95, Math.max(0, (ratio - 1.5) / 6 + ((id * 37) % 11) / 100));
    return {
        id,
        state: "completed",
        converged: true,
        modelName: "C1",
        configuratorName: "C1BaseConfigurator",
        hash: `h${id}`,
        configuratorParams: {
            spans: over.spans ?? 2 + (id % 3),
            layers: over.layers ?? 2 + (id % 2),
            gains: { influence: over.influence ?? 2e-5 * (1 + (id % 6) / 5), judgment, incentive },
            graph: over.graph ?? "top-down",
            actionStateProbability: 0.85,
            matrixInit: { influence: "purposeful", judgment: over.judgmentInit ?? "random", incentive: "purposeful" },
            board: { controlStep: false },
            reporting: { unitPrice: 1, unitPayroll: 1 }
        },
        simConfigParams: { id: 1, days: 100, randomStreamType: "random" },
        agentCount: over.agentCount ?? 7,
        orgConfigs,
        runs: orgConfigs * 10,
        meanPerformance: 1000,
        sdPerformance: 10,
        ceiling: over.ceiling === undefined ? 67200 : over.ceiling,
        meanShare: 1 - failing,
        sdShare: 0.1 + failing / 3,
        failingShare: Math.round(failing * orgConfigs) / orgConfigs,
        workingShare: Math.round((1 - failing) * orgConfigs) / orgConfigs,
        simSets: [{ id: over.simSetId ?? 1 + (id % 2), description: "S", steps: [{ stepCount: 0, optimiserStateId: id }] }]
    };
};
const points = Array.from({ length: 60 }, (_, i) => designPoint(i + 1));

describe("Design point analysis", () => {
    it("filters by model, org configs and SimSet; a point without a ceiling is kept but has no share outcomes", () => {
        const all = [...points, designPoint(99, { orgConfigs: 5 }), { ...designPoint(100, { ceiling: null }), meanShare: null, failingShare: null }, { ...designPoint(101), modelName: "C9" }];
        expect(filterDesignPoints(all, { modelName: "C1", minOrgConfigs: 10, simSetId: null }).length).toBe(61);
        expect(buildDesign(filterDesignPoints(all, { modelName: "C1", minOrgConfigs: 10, simSetId: null }), C1Presentation.regressors as any, ["layers"], "failingShare").excludedPoints).toBe(1);
        expect(filterDesignPoints(all, { modelName: "C1", minOrgConfigs: 10, simSetId: 2 }).every((p) => p.simSets[0].id === 2)).toBeTrue();
    });

    it("transforms variables: log10, derived ratio and agents; no value for log of 0", () => {
        const p = designPoint(1, { judgment: 4e-5, incentive: 1e-5, agentCount: 21 });
        expect(transformedValue(reg("judgmentIncentiveRatio"), p)).toBeCloseTo(Math.log10(4), 12);
        expect(transformedValue(reg("agents"), p)).toBeCloseTo(Math.log10(21), 12);
        expect(transformedValue(reg("spans"), p)).toBe(p.configuratorParams.spans);
        expect(transformedValue(reg("gains.judgment"), designPoint(2, { judgment: 0 }))).toBeNaN();
    });

    it("builds indicators against the most common category, drops what does not vary and exact combinations", () => {
        const mixed = points.map((p, i) => (i % 4 === 0 ? designPoint(p.id, { graph: "teams" }) : p));
        const d = buildDesign(mixed, regressors, ["graph", "gains.judgment", "gains.incentive", "judgmentIncentiveRatio", "actionStateProbability"], "failingShare");
        // columns follow the model's variable order
        expect(d.columns.map((c) => c.name)).toEqual(["gains.judgment", "gains.incentive", "graph=teams"]);
        expect(d.columns[2].label).toBe("Graph: teams (vs top-down)");
        expect(d.dropped.map((x) => x.label)).toEqual(["Action state probability", "log10 Judgment ÷ incentive gain"]);
        expect(d.dropped[1].reason).toContain("combination");
        expect(d.X[0]).toEqual([Math.log10(mixed[0].configuratorParams.gains.judgment), Math.log10(mixed[0].configuratorParams.gains.incentive), 1]);
    });

    it("leaves out design points without a value, and adds a centred interaction only with both variables", () => {
        const withZero = [...points, designPoint(61, { judgment: 0 })];
        const d = buildDesign(withZero, regressors, ["judgmentIncentiveRatio", "layers"], "failingShare", ["judgmentIncentiveRatio", "layers"]);
        expect(d.excludedPoints).toBe(1);
        expect(d.columns.map((c) => c.name)).toEqual(["layers", "judgmentIncentiveRatio", "judgmentIncentiveRatio*layers"]);
        const product = d.X.map((x) => x[2]);
        expect(Math.abs(product.reduce((a, b) => a + b, 0) / product.length)).toBeLessThan(0.05); // centred factors
        const missing = buildDesign(points, regressors, ["layers"], "failingShare", ["judgmentIncentiveRatio", "layers"]);
        expect(missing.columns.map((c) => c.name)).toEqual(["layers"]);
        expect(missing.dropped[0].reason).toContain("needs both variables");
    });

    it("fits proportions by logistic regression on counts and continuous outcomes by weighted least squares", () => {
        const d = buildDesign(points, regressors, ["judgmentIncentiveRatio"], "failingShare");
        const fit = fitOutcome(d, "failingShare")!;
        const k = points.map((p) => Math.round(p.failingShare * p.orgConfigs));
        const direct = aggregatedLogistic(d.X, k, points.map((p) => p.orgConfigs), ["x"])!;
        expect(fit.kind).toBe("proportion");
        expect(fit.terms[1].coefficient).toBeCloseTo(direct.terms[1].coefficient, 10);
        expect(fit.terms[1].coefficient).toBeGreaterThan(0); // failing rises with the ratio
        const mean = fitOutcome(buildDesign(points, regressors, ["judgmentIncentiveRatio"], "meanShare"), "meanShare")!;
        const wls = weightedLeastSquares(d.X, points.map((p) => p.meanShare), points.map((p) => p.orgConfigs), ["x"])!;
        expect(mean.kind).toBe("continuous");
        expect(mean.terms[1].coefficient).toBeCloseTo(wls.terms[1].coefficient, 10);
        expect(mean.r2).toBeCloseTo(wls.r2, 12);
    });

    it("ranks variables on their own by R², with Spearman's rho, and notes those that cannot be estimated", () => {
        const rows = univariate(points, regressors, "failingShare");
        expect(rows[0].r2).toBeGreaterThanOrEqual(rows[1].r2 ?? -1);
        const ratio = rows.find((r) => r.regressorId === "judgmentIncentiveRatio")!;
        expect(ratio.rho).toBeGreaterThan(0.5);
        expect(ratio.slope!.coefficient).toBeGreaterThan(0);
        expect(rows.find((r) => r.regressorId === "graph")!.note).toContain("does not vary");
    });

    it("warns about few design points per coefficient, collinearity and separation", () => {
        const few = multiple(points.slice(0, 20), regressors, ["spans", "layers", "gains.influence", "gains.incentive", "judgmentIncentiveRatio"], "meanShare");
        expect(few.warnings.join(" ")).toContain("fewer than 10 per coefficient");
        // agents follow from spans and layers here: strongly collinear
        const structured = points.map((p) => ({ ...p, agentCount: (p.configuratorParams.spans ** p.configuratorParams.layers - 1) / (p.configuratorParams.spans - 1) }));
        const collinear = multiple(structured, regressors, ["agents", "spans", "layers"], "meanShare");
        expect(collinear.warnings.join(" ")).toContain("strongly collinear");
        // failing only where layers are 3: separated
        const separated = points.map((p) => ({ ...p, failingShare: p.configuratorParams.layers === 3 ? 0.5 : 0 }));
        expect(multiple(separated, regressors, ["layers"], "failingShare").warnings.join(" ")).toContain("separate the outcome");
    });

    it("exports the design points as CSV", () => {
        const csv = designPointsCsv([designPoint(1, { judgment: 3e-5, incentive: 1e-5 })], regressors).split("\n");
        expect(csv[0].startsWith("designPoint,simSets,agents,spans,layers,gains.influence,gains.judgment,gains.incentive,judgmentIncentiveRatio")).toBeTrue();
        expect(csv[1].split(",")[0]).toBe("1");
        expect(Number(csv[1].split(",")[8])).toBeCloseTo(3, 10);
    });
});

describe("Design point metric outcomes", () => {
    const withMetrics = (id: number, recovery: number, above: number, n: number = 20) => ({
        ...designPoint(id),
        metrics: { recovery: { mean: recovery, sd: 0.1, orgConfigs: n, aboveShare: above } }
    });

    it("offers each declared metric's mean and, with a threshold, its share above", () => {
        const ids = outcomesFor(C1Presentation as any).map((o) => o.id);
        expect(ids).toEqual(["failingShare", "workingShare", "meanShare", "sdShare", "metric:compliance", "metric:recovery", "metric:recovery:above", "metric:recoveryTime"]);
        expect(outcomeDefinition("metric:recovery:above", C1Presentation as any)).toEqual(jasmine.objectContaining({ kind: "proportion", label: "Recovered share", percent: true }));
        expect(outcomeDefinition("metric:recovery", C1Presentation as any).kind).toBe("continuous");
        // without the presentation: labelled by the metric id
        expect(outcomeDefinition("metric:x").label).toBe("x");
        expect(() => outcomeDefinition("nonsense")).toThrowError(/Unknown/);
    });

    it("reads a metric's value and weight, and leaves out design points without it", () => {
        const p = withMetrics(1, 0.4, 0.25, 12);
        expect(outcomeValue(p, "metric:recovery")).toBe(0.4);
        expect(outcomeValue(p, "metric:recovery:above")).toBe(0.25);
        expect(outcomeWeight(p, "metric:recovery")).toBe(12);
        expect(outcomeValue(designPoint(2), "metric:recovery")).toBeNull();
        expect(outcomeWeight(p, "failingShare")).toBe(p.orgConfigs);
        const sample = [withMetrics(1, 0.9, 0.95), withMetrics(2, 0.1, 0.05), designPoint(3)];
        expect(buildDesign(sample, C1Presentation.regressors as any, ["judgmentIncentiveRatio"], "metric:recovery").points.length).toBe(2);
    });

    it("fits a metric share above on counts of the org configs that reported it", () => {
        // recovered share falls with the judgment ÷ incentive ratio
        const sample = Array.from({ length: 40 }, (_, i) => {
            const p = designPoint(i + 1);
            const ratio = p.configuratorParams.gains.judgment / p.configuratorParams.gains.incentive;
            const share = Math.min(0.95, Math.max(0.05, 1 - ratio / 6 + ((i * 13) % 7) / 50));
            return { ...p, metrics: { recovery: { mean: share, sd: 0.1, orgConfigs: 20, aboveShare: Math.round(share * 20) / 20 } } };
        });
        const design = buildDesign(sample, C1Presentation.regressors as any, ["judgmentIncentiveRatio"], "metric:recovery:above");
        const fit = fitOutcome(design, "metric:recovery:above");
        expect(fit?.kind).toBe("proportion");
        expect(fit!.terms[1].coefficient).toBeLessThan(0);
        const csv = designPointsCsv(sample.slice(0, 1) as any, C1Presentation.regressors as any, C1Presentation as any);
        expect(csv.split("\n")[0]).toContain("metric:recovery:above");
    });
});
