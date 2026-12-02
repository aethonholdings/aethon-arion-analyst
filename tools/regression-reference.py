# Writes src/app/analyst/functions/regression.reference.json, the statsmodels / SciPy values regression.spec.ts checks against:
#   python3 tools/regression-reference.py > src/app/analyst/functions/regression.reference.json   (needs numpy, scipy, statsmodels)
import json, numpy as np, statsmodels.api as sm
from statsmodels.stats.outliers_influence import variance_inflation_factor
from scipy import stats
rng = np.random.default_rng(7)
n = 40
x1 = rng.normal(0, 1, n); x2 = rng.uniform(-1, 2, n); x3 = 0.6 * x1 + rng.normal(0, 0.5, n)
X = np.column_stack([x1, x2, x3]); w = rng.integers(10, 200, n).astype(float)
y = 0.5 + 0.3 * x1 - 0.2 * x2 + 0.1 * x3 + rng.normal(0, 0.15, n)
Xc = sm.add_constant(X)
wls = sm.WLS(y, Xc, weights=w).fit()
m = rng.integers(10, 60, n)
eta = -0.5 + 1.2 * x1 - 0.8 * x2
k = rng.binomial(m, 1 / (1 + np.exp(-eta)))
glm = sm.GLM(np.column_stack([k, m - k]), Xc, family=sm.families.Binomial()).fit(tol=1e-12)
llnull = sm.GLM(np.column_stack([k, m - k]), np.ones((n, 1)), family=sm.families.Binomial()).fit().llf
vif = [variance_inflation_factor(Xc, j) for j in range(1, 4)]
rho, rp = stats.spearmanr(x1, y)
ties = np.round(x2, 0); rho2, rp2 = stats.spearmanr(ties, y)
dist = {
  "t": [stats.t.sf(2.1, 7) * 2, stats.t.sf(0.3, 30) * 2, stats.t.sf(5, 3) * 2],
  "n": [stats.norm.sf(1.96) * 2, stats.norm.sf(3.3) * 2, stats.norm.sf(0.1) * 2],
  "f": [stats.f.sf(3.2, 3, 36), stats.f.sf(0.5, 2, 10)],
  "chi": [stats.chi2.sf(7.8, 3), stats.chi2.sf(1.2, 1)],
  "tq": [stats.t.ppf(0.975, 36), stats.t.ppf(0.975, 5)],
}
out = {
  "X": X.tolist(), "y": y.tolist(), "w": w.tolist(), "k": k.tolist(), "m": m.tolist(), "ties": ties.tolist(),
  "wls": {"params": wls.params.tolist(), "bse": wls.bse.tolist(), "pvalues": wls.pvalues.tolist(), "r2": wls.rsquared, "adjr2": wls.rsquared_adj, "f": wls.fvalue, "fp": wls.f_pvalue, "ci": wls.conf_int().tolist()},
  "glm": {"params": glm.params.tolist(), "bse": glm.bse.tolist(), "pvalues": glm.pvalues.tolist(), "llf": glm.llf, "llnull": llnull, "ci": glm.conf_int().tolist()},
  "vif": vif, "spearman": [rho, rp], "spearmanTies": [rho2, rp2], "dist": dist
}
print(json.dumps(out))
