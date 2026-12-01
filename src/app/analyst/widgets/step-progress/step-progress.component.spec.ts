import { StepProgressComponent } from "./step-progress.component";
import { SimSetOrgConfigViewComponent } from "../../components/core/sim-set/views/org-config/sim-set-org-config-view.component";

describe("StepProgressComponent", () => {
    const base = { stepCount: 3, maxSteps: 1000, designPoints: 7, convergedDesignPoints: 2, fraction: 0.474, remainingRuns: 25200, worstCaseRuns: 1e6, resultsPerMinute: 720, etaMinutes: 35, status: "running" };

    it("shows the share done and the time left, or why the step is not moving", () => {
        const c = new StepProgressComponent();
        c.progress = base;
        expect(c.percent).toBe(47);
        expect(c.statusText(base)).toBe("about 35 min left at 720 results/min");
        expect(c.statusText({ ...base, etaMinutes: 600 })).toBe("about 10.0 h left at 720 results/min");
        expect(c.statusText({ ...base, etaMinutes: 4320 })).toBe("about 3.0 days left at 720 results/min");
        expect(c.statusText({ ...base, status: "waiting" })).toContain("Waiting: the fleet is working on other SimSets first");
        expect(c.statusText({ ...base, status: "idle" })).toContain("no node is taking work");
        c.progress = { ...base, fraction: 1.4 };
        expect(c.percent).toBe(100);
    });
});

describe("SimSetOrgConfigViewComponent step progress", () => {
    it("shows the share done for unconverged design points of the current step only", () => {
        const c = new SimSetOrgConfigViewComponent({} as any);
        c.stepProgress = { stepCount: 2, points: [{ convergenceTestId: 10, converged: false, fraction: 0.333 }, { convergenceTestId: 11, converged: true, fraction: 1 }] };
        const step: any = { stepCount: 2 }, older: any = { stepCount: 1 };
        expect(c.pointPercent(step, { convergenceTestId: 10 } as any)).toBe(33);
        expect(c.pointPercent(step, { convergenceTestId: 11 } as any)).toBeNull();
        expect(c.pointPercent(older, { convergenceTestId: 10 } as any)).toBeNull();
        c.stepProgress = { stepCount: 2, maxOrgConfigs: 200, points: [{ convergenceTestId: 10, converged: false, fraction: 0.58, runs: 43096, orgConfigs: 108 }] };
        expect(c.pointCounts(step, { convergenceTestId: 10 } as any)).toBe(`${(43096).toLocaleString()} results · 108 of 200 org configs`);
        expect(c.pointCounts(older, { convergenceTestId: 10 } as any)).toBeNull();
        c.stepProgress = null;
        expect(c.pointPercent(step, { convergenceTestId: 10 } as any)).toBeNull();
    });
});
