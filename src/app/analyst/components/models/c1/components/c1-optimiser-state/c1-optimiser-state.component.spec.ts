import { C1OptimiserStateComponent } from "./c1-optimiser-state.component";

describe("C1OptimiserStateComponent column labels", () => {
    const point = (xDelta: number | undefined): any => ({ id: "gains.influence", data: { outputs: { xDelta } } });

    it("labels each gradient point by its side of x", () => {
        const c = new C1OptimiserStateComponent();
        expect(c.side(point(0.000001))).toBe("+δ");
        expect(c.side(point(-0.000001))).toBe("−δ");
        expect(c.side(point(1))).toBe("+δ"); // discrete neighbour x + 1
        expect(c.side(point(-1))).toBe("−δ");
        expect(c.side(point(undefined))).toBeNull(); // categorical alternative
    });
});
