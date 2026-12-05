import { C1, C1Presentation } from "aethon-arion-c1";
import { axisValues, gridCells, gridParameters, gridSimSetFor, templateConfig } from "./parameter-grid";
import { applyFields, fieldProblems, groupFields, parameterFields } from "./parameter-form";
import { c1GradientAscentDefaultOptimiserParams } from "../components/models/c1/constants/analyst-c1.constants";

const config = {
    spans: 3,
    layers: 2,
    graph: "top-down",
    actionStateProbability: 0.85,
    gains: { influence: 0.00002, judgment: 0.00003, incentive: 0.00001 },
    matrixInit: { influence: "purposeful", judgment: "random", incentive: "purposeful" },
    reporting: { unitPrice: 1, unitPayroll: 1 },
    board: { controlStep: false }
};
const experiment: any = { modelName: "C1", optimiserName: "PairedExperimentOptimiser", description: "exp", optimiserParams: { config, orgConfigs: 50, intervention: "board.controlStep" } };

describe("Parameter grid", () => {
    it("parses values by the parameter's format and reports bad ones", () => {
        const p = (id: string) => C1Presentation.parameters.find((x) => x.id === id);
        expect(axisValues({ id: "spans", text: "2, 3,4" }, p("spans"))).toEqual({ values: [2, 3, 4], problems: [] });
        expect(axisValues({ id: "gains.judgment", text: "1e-5, 3e-5" }, p("gains.judgment")).values).toEqual([1e-5, 3e-5]);
        expect(axisValues({ id: "spans", text: "2.5" }, p("spans")).problems[0]).toContain("not a whole number");
        expect(axisValues({ id: "graph", text: "teams, ring" }, p("graph")).problems[0]).toContain('"ring" is not one of');
        expect(axisValues({ id: "spans", text: "2, 2" }, p("spans")).problems).toEqual(["Span of control: a value is repeated"]);
        expect(axisValues({ id: "spans", text: " " }, p("spans")).problems).toEqual(["Span of control: no values"]);
    });

    it("crosses the axes, first axis slowest, and names each cell", () => {
        const cells = gridCells(
            [
                { id: "gains.judgment", label: "Judgment gain", values: [1e-5, 3e-5] },
                { id: "spans", label: "Span", values: [2, 3, 4] }
            ],
            "Recovery"
        );
        expect(cells.length).toBe(6);
        expect(cells[0]).toEqual({ values: { "gains.judgment": 1e-5, spans: 2 }, name: "Recovery · Judgment gain 0.00001 · Span 2" });
        expect(cells[5].values).toEqual({ "gains.judgment": 3e-5, spans: 4 });
        expect(gridCells([], "x")).toEqual([]);
    });

    it("applies a cell to a paired experiment's configuration; the optimiser accepts it", () => {
        const s: any = gridSimSetFor(experiment, { values: { "gains.judgment": 1e-4, layers: 3 }, name: "cell" });
        expect(s.optimiserParams.config.gains).toEqual({ influence: 0.00002, judgment: 1e-4, incentive: 0.00001 });
        expect(s.optimiserParams.config.layers).toBe(3);
        expect(s.optimiserParams.intervention).toBe("board.controlStep");
        expect(s.description).toBe("cell");
        expect(experiment.optimiserParams.config.gains.judgment).toBe(0.00003); // the template is not changed
        expect(C1.getOptimiser("PairedExperimentOptimiser").validateParameters(s.optimiserParams)).toEqual([]);
    });

    it("applies a cell to a gradient ascent's parameter space (and defined start); the optimiser accepts it", () => {
        const template: any = { modelName: "C1", optimiserName: "C1GradientAscentOptimiser", description: "ga", optimiserParams: c1GradientAscentDefaultOptimiserParams() };
        const s: any = gridSimSetFor(template, { values: { spans: 4, "gains.incentive": 0.0002 }, name: "cell" });
        const domain = (id: string) => s.optimiserParams.parameterSpace.find((p: any) => p.id === id).domain;
        expect(domain("spans")).toEqual({ type: "discrete", default: 4, optimise: false });
        expect(domain("gains.incentive")).toEqual({ type: "continuous", default: 0.0002, optimise: false });
        expect(C1.getOptimiser("C1GradientAscentOptimiser").validateParameters(s.optimiserParams)).toEqual([]);
        const defined: any = { ...template, optimiserParams: { ...c1GradientAscentDefaultOptimiserParams(), init: { type: "defined", config } } };
        expect((gridSimSetFor(defined, { values: { spans: 4 }, name: "c" }) as any).optimiserParams.init.config.spans).toBe(4);
        expect(templateConfig(template).spans).toBeUndefined(); // optimised there: no fixed value
    });

    it("offers the model's presented parameters that the template sets", () => {
        const ids = gridParameters(C1Presentation as any, experiment).map((p) => p.id);
        expect(ids).toContain("gains.judgment");
        expect(ids).toContain("spans");
        expect(gridParameters(null, experiment)).toEqual([]);
    });
});

describe("Parameter form", () => {
    it("lists the presented settings in order, then the others by id, and applies edits", () => {
        const fields = parameterFields(C1Presentation as any, { ...config, extra: 7 }, ["board.controlStep"]);
        expect(fields[0].id).toBe("spans");
        expect(fields.find((f) => f.id === "board.controlStep")).toBeUndefined();
        expect(fields.find((f) => f.id === "extra")).toEqual(jasmine.objectContaining({ group: "Other", kind: "number", label: "extra" }));
        expect(groupFields(fields)[0].group).toBe("Structure");
        fields.find((f) => f.id === "spans")!.value = "4";
        const applied = applyFields(config, fields);
        expect(applied.spans).toBe(4);
        expect(applied.board).toEqual({ controlStep: false }); // excluded: kept as it was
        fields.find((f) => f.id === "spans")!.value = 2.5;
        expect(fieldProblems(fields)).toEqual(["Span of control must be a whole number"]);
    });
});
