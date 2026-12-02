import {
    aggregatedLogistic,
    chiSquareUpper,
    fUpper,
    normalTwoSided,
    ranks,
    spearman,
    tQuantile,
    tTwoSided,
    varianceInflation,
    weightedLeastSquares
} from "./regression";

// reference values from statsmodels 0.15 and SciPy 1.18 on a fixed random dataset (tools/regression-reference.py)
const ref: any = require("./regression.reference.json");

const close = (actual: number, expected: number, relative: number = 1e-6) =>
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(relative * Math.max(1, Math.abs(expected)));

describe("Regression toolkit (against statsmodels and SciPy)", () => {
    it("computes the t, normal, F and chi-square tails and t quantiles", () => {
        [[2.1, 7], [0.3, 30], [5, 3]].forEach(([t, df], i) => close(tTwoSided(t, df), ref.dist.t[i], 1e-8));
        [1.96, 3.3, 0.1].forEach((z, i) => close(normalTwoSided(z), ref.dist.n[i], 1e-8));
        close(fUpper(3.2, 3, 36), ref.dist.f[0], 1e-8);
        close(fUpper(0.5, 2, 10), ref.dist.f[1], 1e-8);
        close(chiSquareUpper(7.8, 3), ref.dist.chi[0], 1e-8);
        close(chiSquareUpper(1.2, 1), ref.dist.chi[1], 1e-8);
        close(tQuantile(0.975, 36), ref.dist.tq[0], 1e-8);
        close(tQuantile(0.975, 5), ref.dist.tq[1], 1e-8);
    });

    it("fits weighted least squares as statsmodels WLS", () => {
        const fit = weightedLeastSquares(ref.X, ref.y, ref.w, ["x1", "x2", "x3"])!;
        expect(fit.terms.map((t) => t.name)).toEqual(["Intercept", "x1", "x2", "x3"]);
        fit.terms.forEach((t, j) => {
            close(t.coefficient, ref.wls.params[j]);
            close(t.standardError, ref.wls.bse[j]);
            close(t.pValue, ref.wls.pvalues[j], 1e-6);
            close(t.lower, ref.wls.ci[j][0]);
            close(t.upper, ref.wls.ci[j][1]);
        });
        close(fit.r2, ref.wls.r2);
        close(fit.adjR2, ref.wls.adjr2);
        close(fit.fStatistic as number, ref.wls.f);
        close(fit.fPValue as number, ref.wls.fp, 1e-6);
        expect(fit.df).toBe(36);
    });

    it("fits a logistic regression of counts as statsmodels GLM(Binomial)", () => {
        const fit = aggregatedLogistic(ref.X, ref.k, ref.m, ["x1", "x2", "x3"])!;
        expect(fit.converged).toBeTrue();
        fit.terms.forEach((t, j) => {
            close(t.coefficient, ref.glm.params[j], 1e-6);
            close(t.standardError, ref.glm.bse[j], 1e-5);
            close(t.pValue, ref.glm.pvalues[j], 1e-5);
            close(t.lower, ref.glm.ci[j][0], 1e-5);
            close(t.upper, ref.glm.ci[j][1], 1e-5);
        });
        close(fit.logLikelihood, ref.glm.llf, 1e-8);
        close(fit.nullLogLikelihood, ref.glm.llnull, 1e-8);
        close(fit.pseudoR2, 1 - ref.glm.llf / ref.glm.llnull, 1e-8);
    });

    it("computes variance inflation factors as statsmodels", () => {
        varianceInflation(ref.X).forEach((v, j) => close(v, ref.vif[j], 1e-8));
    });

    it("computes Spearman's rank correlation with ties as SciPy", () => {
        const a = spearman(ref.X.map((r: number[]) => r[0]), ref.y)!;
        close(a.rho, ref.spearman[0], 1e-10);
        close(a.pValue, ref.spearman[1], 1e-8);
        const b = spearman(ref.ties, ref.y)!;
        close(b.rho, ref.spearmanTies[0], 1e-10);
        close(b.pValue, ref.spearmanTies[1], 1e-8);
        expect(ranks([3, 1, 3, 2])).toEqual([3.5, 1, 3.5, 2]);
        expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
    });

    it("refuses collinear columns and reports a logistic fit that cannot converge", () => {
        const X = [[1, 2], [2, 4], [3, 6], [4, 8], [5, 10]];
        expect(weightedLeastSquares(X, [1, 2, 3, 4, 5], [1, 1, 1, 1, 1], ["a", "b"])).toBeNull();
        expect(varianceInflation(X)[0]).toBe(Infinity);
        // complete separation: every row below x = 3 has no successes, every row above has all
        const sep = aggregatedLogistic([[1], [2], [4], [5]], [0, 0, 10, 10], [10, 10, 10, 10], ["x"], 50)!;
        expect(sep.converged && !sep.separated).toBeFalse();
        expect(sep.separated).toBeTrue();
        expect(aggregatedLogistic(ref.X, ref.k, ref.m, ["x1", "x2", "x3"])!.separated).toBeFalse();
    });
});
