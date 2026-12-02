/**
 * Small regression toolkit for the Design points page: weighted least squares, logistic regression of aggregated
 * proportions (binomial GLM), variance inflation factors, Spearman rank correlation and the distributions their
 * p-values need. Sized for a few hundred rows and a dozen columns; checked against statsmodels and SciPy
 * (regression.spec.ts).
 */

/** One estimated coefficient. */
export interface FitTerm {
    name: string;
    coefficient: number;
    standardError: number;
    /** t (least squares) or z (logistic) statistic. */
    statistic: number;
    pValue: number;
    lower: number;
    upper: number;
}

export interface LinearFit {
    terms: FitTerm[];
    n: number;
    /** Residual degrees of freedom. */
    df: number;
    r2: number;
    adjR2: number;
    /** Overall F test of all terms but the intercept. */
    fStatistic: number | null;
    fPValue: number | null;
}

export interface LogisticFit {
    terms: FitTerm[];
    n: number;
    logLikelihood: number;
    nullLogLikelihood: number;
    /** McFadden's pseudo R², 1 - logL / logL0. */
    pseudoR2: number;
    /** Likelihood ratio test of all terms but the intercept. */
    lrStatistic: number | null;
    lrPValue: number | null;
    converged: boolean;
    /** Some rows are fitted at a probability of (nearly) 0 or 1: the outcome is (quasi-)separated, estimates unreliable. */
    separated: boolean;
    iterations: number;
}

/** A fitted probability closer than this to 0 or 1 marks (quasi-)separation. */
export const SEPARATION_EPSILON = 1e-6;

// ---------------------------------------------------------------------------------------------------------------
// distributions

/** log Γ(x), Lanczos approximation (|error| < 2e-10 for x > 0). */
export function logGamma(x: number): number {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x;
    const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
    let ser = 1.000000000190015;
    for (const k of c) ser += k / ++y;
    return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betaContinuedFraction(a: number, b: number, x: number): number {
    const tiny = 1e-300;
    let c = 1;
    let d = 1 - ((a + b) * x) / (a + 1);
    if (Math.abs(d) < tiny) d = tiny;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 500; m++) {
        const m2 = 2 * m;
        let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
        d = 1 + aa * d;
        if (Math.abs(d) < tiny) d = tiny;
        c = 1 + aa / c;
        if (Math.abs(c) < tiny) c = tiny;
        d = 1 / d;
        h *= d * c;
        aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
        d = 1 + aa * d;
        if (Math.abs(d) < tiny) d = tiny;
        c = 1 + aa / c;
        if (Math.abs(c) < tiny) c = tiny;
        d = 1 / d;
        const delta = d * c;
        h *= delta;
        if (Math.abs(delta - 1) < 1e-15) break;
    }
    return h;
}

/** Regularized incomplete beta function I_x(a, b). */
export function incompleteBeta(x: number, a: number, b: number): number {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? (front * betaContinuedFraction(a, b, x)) / a : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Regularized upper incomplete gamma function Q(a, x). */
export function incompleteGammaQ(a: number, x: number): number {
    if (x <= 0) return 1;
    const gln = logGamma(a);
    if (x < a + 1) {
        let sum = 1 / a;
        let del = sum;
        let ap = a;
        for (let n = 0; n < 1000; n++) {
            del *= x / ++ap;
            sum += del;
            if (Math.abs(del) < Math.abs(sum) * 1e-16) break;
        }
        return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    const tiny = 1e-300;
    let b = x + 1 - a;
    let c = 1 / tiny;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i < 1000; i++) {
        const an = -i * (i - a);
        b += 2;
        d = an * d + b;
        if (Math.abs(d) < tiny) d = tiny;
        c = b + an / c;
        if (Math.abs(c) < tiny) c = tiny;
        d = 1 / d;
        const del = d * c;
        h *= del;
        if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** Two-sided p-value of a t statistic with df degrees of freedom. */
export function tTwoSided(t: number, df: number): number {
    if (!Number.isFinite(t)) return 0;
    return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** Two-sided p-value of a standard normal statistic. */
export function normalTwoSided(z: number): number {
    if (!Number.isFinite(z)) return 0;
    // P(|Z| > |z|) = Q(1/2, z²/2)
    return incompleteGammaQ(0.5, (z * z) / 2);
}

/** Upper tail of the F distribution. */
export function fUpper(f: number, df1: number, df2: number): number {
    if (!(f > 0)) return 1;
    return incompleteBeta(df2 / (df2 + df1 * f), df2 / 2, df1 / 2);
}

/** Upper tail of the chi-square distribution. */
export function chiSquareUpper(x: number, df: number): number {
    return incompleteGammaQ(df / 2, x / 2);
}

/** Quantile of the t distribution (bisection on tTwoSided), for confidence intervals. */
export function tQuantile(p: number, df: number): number {
    // two-sided: the t with P(|T| > t) = 2 (1 - p)
    const target = 2 * (1 - p);
    let lo = 0;
    let hi = 1000;
    for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        if (tTwoSided(mid, df) > target) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}

const Z975 = 1.959963984540054;

// ---------------------------------------------------------------------------------------------------------------
// linear algebra

/** Inverse of a symmetric positive (semi-)definite matrix by Gauss-Jordan with pivoting; null when singular. */
export function invert(a: number[][]): number[][] | null {
    const n = a.length;
    const m = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    const scale = Math.max(...a.map((row, i) => Math.abs(row[i])), 1e-300);
    for (let col = 0; col < n; col++) {
        let pivot = col;
        for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
        if (Math.abs(m[pivot][col]) < 1e-12 * scale) return null;
        [m[col], m[pivot]] = [m[pivot], m[col]];
        const p = m[col][col];
        for (let j = 0; j < 2 * n; j++) m[col][j] /= p;
        for (let r = 0; r < n; r++) {
            if (r === col) continue;
            const f = m[r][col];
            if (f === 0) continue;
            for (let j = 0; j < 2 * n; j++) m[r][j] -= f * m[col][j];
        }
    }
    return m.map((row) => row.slice(n));
}

/** Xᵀ diag(w) X and Xᵀ diag(w) y. */
function normalEquations(X: number[][], y: number[], w: number[]): { xtx: number[][]; xty: number[] } {
    const p = X[0].length;
    const xtx = Array.from({ length: p }, () => new Array(p).fill(0));
    const xty = new Array(p).fill(0);
    X.forEach((row, i) => {
        for (let a = 0; a < p; a++) {
            const wa = w[i] * row[a];
            xty[a] += wa * y[i];
            for (let b = a; b < p; b++) xtx[a][b] += wa * row[b];
        }
    });
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) xtx[a][b] = xtx[b][a];
    return { xtx, xty };
}

const withIntercept = (X: number[][]): number[][] => X.map((row) => [1, ...row]);

// ---------------------------------------------------------------------------------------------------------------
// models

/**
 * Weighted least squares of y on X (an intercept is added), weights w (e.g. org configs per design point). Standard
 * errors as statsmodels WLS: σ² = Σ w e² / (n - p). Null when the columns are collinear.
 */
export function weightedLeastSquares(X: number[][], y: number[], w: number[], names: string[]): LinearFit | null {
    const Xi = withIntercept(X);
    const n = Xi.length;
    const p = Xi[0].length;
    if (n <= p) return null;
    const { xtx, xty } = normalEquations(Xi, y, w);
    const inv = invert(xtx);
    if (!inv) return null;
    const beta = inv.map((row) => row.reduce((s, v, j) => s + v * xty[j], 0));
    const fitted = Xi.map((row) => row.reduce((s, v, j) => s + v * beta[j], 0));
    const sw = w.reduce((a, b) => a + b, 0);
    const ybar = y.reduce((s, v, i) => s + w[i] * v, 0) / sw;
    const sse = y.reduce((s, v, i) => s + w[i] * (v - fitted[i]) ** 2, 0);
    const sst = y.reduce((s, v, i) => s + w[i] * (v - ybar) ** 2, 0);
    const df = n - p;
    const sigma2 = sse / df;
    const tCrit = tQuantile(0.975, df);
    const terms = beta.map((b, j) => {
        const se = Math.sqrt(sigma2 * inv[j][j]);
        const t = b / se;
        return { name: j === 0 ? "Intercept" : names[j - 1], coefficient: b, standardError: se, statistic: t, pValue: tTwoSided(t, df), lower: b - tCrit * se, upper: b + tCrit * se };
    });
    const r2 = sst > 0 ? 1 - sse / sst : 0;
    const k = p - 1;
    const fStatistic = k > 0 && sse > 0 ? ((sst - sse) / k) / sigma2 : null;
    return {
        terms,
        n,
        df,
        r2,
        adjR2: 1 - ((1 - r2) * (n - 1)) / df,
        fStatistic,
        fPValue: fStatistic === null ? null : fUpper(fStatistic, k, df)
    };
}

/** Binomial log likelihood including the log binomial coefficients (as statsmodels and R report it). */
const logLikBinomial = (k: number[], m: number[], prob: number[]) =>
    k.reduce((s, ki, i) => {
        const pi = Math.min(Math.max(prob[i], 1e-300), 1 - 1e-16);
        const choose = logGamma(m[i] + 1) - logGamma(ki + 1) - logGamma(m[i] - ki + 1);
        return s + choose + ki * Math.log(pi) + (m[i] - ki) * Math.log(1 - pi);
    }, 0);

/**
 * Logistic regression of k successes out of m trials per row on X (an intercept is added), by iteratively reweighted
 * least squares: the binomial GLM with logit link, as statsmodels GLM(Binomial) with counts. Not converged (e.g. on
 * complete separation) is reported rather than hidden. Null when the columns are collinear.
 */
export function aggregatedLogistic(X: number[][], k: number[], m: number[], names: string[], maxIterations: number = 100): LogisticFit | null {
    const Xi = withIntercept(X);
    const n = Xi.length;
    const p = Xi[0].length;
    if (n < p) return null;
    const total = m.reduce((a, b) => a + b, 0);
    const pbar = k.reduce((a, b) => a + b, 0) / total;
    let beta = new Array(p).fill(0);
    beta[0] = Math.log(Math.max(pbar, 1e-6) / Math.max(1 - pbar, 1e-6));
    let converged = false;
    let iterations = 0;
    let inv: number[][] | null = null;
    let previous = -Infinity;
    for (iterations = 1; iterations <= maxIterations; iterations++) {
        const eta = Xi.map((row) => row.reduce((s, v, j) => s + v * beta[j], 0));
        const mu = eta.map((e) => 1 / (1 + Math.exp(-e)));
        const w = mu.map((u, i) => Math.max(m[i] * u * (1 - u), 1e-12));
        const z = eta.map((e, i) => e + (k[i] - m[i] * mu[i]) / w[i]);
        const { xtx, xty } = normalEquations(Xi, z, w);
        inv = invert(xtx);
        if (!inv) return null;
        beta = inv.map((row) => row.reduce((s, v, j) => s + v * xty[j], 0));
        const ll = logLikBinomial(k, m, Xi.map((row) => 1 / (1 + Math.exp(-row.reduce((s, v, j) => s + v * beta[j], 0)))));
        if (Math.abs(ll - previous) < 1e-10 * (Math.abs(ll) + 1e-10)) {
            converged = true;
            break;
        }
        previous = ll;
    }
    // covariance at the final estimate
    const eta = Xi.map((row) => row.reduce((s, v, j) => s + v * beta[j], 0));
    const mu = eta.map((e) => 1 / (1 + Math.exp(-e)));
    const { xtx } = normalEquations(Xi, mu, mu.map((u, i) => Math.max(m[i] * u * (1 - u), 1e-300)));
    inv = invert(xtx) ?? inv;
    const logLikelihood = logLikBinomial(k, m, mu);
    const nullLogLikelihood = logLikBinomial(k, m, mu.map(() => pbar));
    const terms = beta.map((b, j) => {
        const se = inv ? Math.sqrt(inv[j][j]) : NaN;
        const zs = b / se;
        return { name: j === 0 ? "Intercept" : names[j - 1], coefficient: b, standardError: se, statistic: zs, pValue: normalTwoSided(zs), lower: b - Z975 * se, upper: b + Z975 * se };
    });
    const lrStatistic = p > 1 ? 2 * (logLikelihood - nullLogLikelihood) : null;
    return {
        terms,
        n,
        logLikelihood,
        nullLogLikelihood,
        pseudoR2: nullLogLikelihood !== 0 ? 1 - logLikelihood / nullLogLikelihood : 0,
        lrStatistic,
        lrPValue: lrStatistic === null ? null : chiSquareUpper(lrStatistic, p - 1),
        converged,
        separated: mu.some((u, i) => m[i] > 0 && (u < SEPARATION_EPSILON || u > 1 - SEPARATION_EPSILON)),
        iterations
    };
}

/**
 * Variance inflation factor of each column of X: 1 / (1 - R²) of that column regressed (unweighted, with intercept)
 * on the others, as statsmodels variance_inflation_factor on a design with a constant. Infinity when collinear.
 */
export function varianceInflation(X: number[][]): number[] {
    const p = X[0]?.length ?? 0;
    if (p < 2) return new Array(p).fill(1);
    return Array.from({ length: p }, (_, j) => {
        const others = X.map((row) => row.filter((_, c) => c !== j));
        const target = X.map((row) => row[j]);
        const fit = weightedLeastSquares(others, target, target.map(() => 1), others[0].map((_, c) => `x${c}`));
        if (!fit) return Infinity;
        return fit.r2 >= 1 ? Infinity : 1 / (1 - fit.r2);
    });
}

/** Ranks with ties averaged (1-based). */
export function ranks(values: number[]): number[] {
    const order = values.map((v, i) => [v, i] as [number, number]).sort((a, b) => a[0] - b[0]);
    const out = new Array(values.length);
    for (let i = 0; i < order.length; ) {
        let j = i;
        while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
        const rank = (i + j) / 2 + 1;
        for (let t = i; t <= j; t++) out[order[t][1]] = rank;
        i = j + 1;
    }
    return out;
}

/** Spearman rank correlation with its two-sided p-value (t approximation, as SciPy). Null with fewer than 3 pairs or no spread. */
export function spearman(x: number[], y: number[]): { rho: number; pValue: number; n: number } | null {
    const n = x.length;
    if (n < 3) return null;
    const rx = ranks(x);
    const ry = ranks(y);
    const mx = rx.reduce((a, b) => a + b, 0) / n;
    const my = ry.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
        sxy += (rx[i] - mx) * (ry[i] - my);
        sxx += (rx[i] - mx) ** 2;
        syy += (ry[i] - my) ** 2;
    }
    if (sxx === 0 || syy === 0) return null;
    const rho = sxy / Math.sqrt(sxx * syy);
    const df = n - 2;
    const t = Math.abs(rho) >= 1 ? Infinity : rho * Math.sqrt(df / (1 - rho * rho));
    return { rho, pValue: tTwoSided(t, df), n };
}
