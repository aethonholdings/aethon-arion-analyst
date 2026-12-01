import { fullFleetEstimate, minutesUntil, noResultsWarning } from "./outlook";

describe("Monitor outlook", () => {
    const outlook = (o: any = {}): any => ({
        remainingRuns: 152090,
        windowMinutes: 15,
        resultsPerMinute: 164,
        instances: 4,
        resultsPerInstanceMinute: 41,
        minutesAtCurrentRate: 927,
        bestResultsPerMinute: 720,
        bestInstances: 8,
        ...o
    });

    it("scales the per-instance rate to the fleet maximum", () => {
        expect(fullFleetEstimate(outlook({ bestResultsPerMinute: 400, bestInstances: 4 }), 8)).toEqual({ instances: 8, resultsPerMinute: 328, minutes: 464, capped: false });
    });

    it("caps at the best rate seen with at least as many instances", () => {
        expect(fullFleetEstimate(outlook({ resultsPerInstanceMinute: 100 }), 8)).toEqual({ instances: 8, resultsPerMinute: 720, minutes: 211, capped: true });
    });

    it("is never below the measured rate when replaced instances inflate the instance count", () => {
        // 9 instances counted in the window (one replaced), fleet maximum 8: 80 x 8 = 640 < 719.7 measured
        expect(fullFleetEstimate(outlook({ remainingRuns: 128506, resultsPerMinute: 719.7, instances: 9, resultsPerInstanceMinute: 80, bestResultsPerMinute: 719.7, bestInstances: 9 }), 8)).toEqual({
            instances: 8,
            resultsPerMinute: 719.7,
            minutes: 179,
            capped: false
        });
    });

    it("has no estimate without a rate, a fleet, or work", () => {
        expect(fullFleetEstimate(outlook({ resultsPerInstanceMinute: null }), 8)).toBeNull();
        expect(fullFleetEstimate(outlook(), undefined)).toBeNull();
        expect(fullFleetEstimate(undefined, 8)).toBeNull();
        expect(fullFleetEstimate(outlook({ remainingRuns: 0 }), 8)!.minutes).toBeNull();
    });

    it("warns when instances have been up 10 minutes or more and no result has come for as long", () => {
        const now = "2026-12-01T19:40:00.000Z";
        const inst = (id: string, launchTime: string, phase = "building") => ({ id, type: "c6g.xlarge", state: "InService", phase, launchTime });
        const fleet: any = { enabled: true, desired: 2, instances: [inst("i-1", "2026-12-01T19:20:00.000Z"), inst("i-2", "2026-12-01T19:21:00.000Z"), inst("i-3", "2026-12-01T19:00:00.000Z", "stopping")] };
        expect(noResultsWarning(fleet, "2026-12-01T19:25:00.000Z", now)).toEqual({ instances: 2, minutes: 15 });
        expect(noResultsWarning(fleet, null, now)).toEqual({ instances: 2, minutes: null });
        expect(noResultsWarning(fleet, "2026-12-01T19:35:00.000Z", now)).toBeNull(); // results 5 min ago
        expect(noResultsWarning(fleet, null, "2026-12-01T19:25:00.000Z")).toBeNull(); // up 5 min: still starting
        expect(noResultsWarning({ ...fleet, desired: 0 }, null, now)).toBeNull();
        expect(noResultsWarning({ enabled: false }, null, now)).toBeNull();
    });

    it("counts minutes until a time", () => {
        expect(minutesUntil("2026-12-01T19:44:30.000Z", "2026-12-01T19:40:00.000Z")).toBe(5);
        expect(minutesUntil("2026-12-01T19:30:00.000Z", "2026-12-01T19:40:00.000Z")).toBe(0);
        expect(minutesUntil(null, "2026-12-01T19:40:00.000Z")).toBeNull();
    });
});
