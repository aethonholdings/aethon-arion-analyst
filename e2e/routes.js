// Routes driven by the smoke test, with text each page must show and the tabs to open in turn.
// Shared by e2e/record.js (records the API responses from a seeded server) and e2e/smoke.js (replays them).
module.exports = [
    { path: "/", text: ["Monitor", "Work left", "Time left at this rate"] },
    { path: "/sim-set", text: ["Fixture SimSet"] },
    { path: "/sim-set/create?pinOrgConfig=1", text: ["Fixed draws of org config 1", "Optimise on org config 1's random draws", "Influence gain, Judgment gain and Incentive gain", "Draws fixed to org config 1", "seed 123456789", "fixed to this org config", "gains.judgment", "Create SimSet"] },
    { path: "/sim-set/create", text: ["New optimisation", "Single SimSet", "Spans × layers set", "Parameter Space", "Create SimSet"] },
    { path: "/sim-set/create?tab=range", text: ["Spans × layers set", "Span 2 · Layers 2", "Span 4 · Layers 3", "set by the range above", "Create 6 SimSets"] },
    { path: "/sim-set/1", text: ["SimSet 1", "Finished: no automatic refresh", "Step 1", "of at most 1,000", "2 of 4 design points converged", "about 62% of the step done", "192,464", "results in this step", "Optimiser steps", "Design point", "vs centre", "Span of control ↑", "Org graph", "Parameters found", "Fixed settings", "Optimiser settings", "Technical details", "Parameter grid"], tabs: ["Org configs", "Summary"] },
    { path: "/sim-set/1/org-config", text: ["SimSet 1 - OrgConfig Analysis", "c2859a0d", "Centre", "reference"] },
    { path: "/optimiser-state/1", text: ["Optimiser State 1", "Gradient (Slope)", "+δ", "−δ"], tabs: ["Org configs", "OrgConfig Exploration"] },
    { path: "/optimiser-state/2", text: ["Optimiser State 2"], tabs: ["Org configs", "OrgConfig Exploration"] },
    { path: "/sim-config/1", text: ["SimConfig 1", "Paired experiment", "Optimise on fixed draws"], tabs: ["Org config 1", "Results"] },
    { path: "/result/46", text: ["Result 46", "Operating profit"], tabs: ["SimConfig", "OrgConfig"] },
    { path: "/design-point", text: ["Design points", "Drivers of performance", "Each variable on its own", "Judgment ÷ incentive gain", "All chosen variables together", "Log-odds", "VIF", "Failing share by", "Download CSV", "Model", "Recovery", "Time to recover", "Influence gain"] },
    { path: "/design-point/78", text: ["Design point 78", "Mean share of ceiling", "63.0%", "30.2%", "Org configs by share of the ceiling", "Span of control", "SimSet 12", "Org configs, best first", "Recovery", "91.2%", "Recovered share 90.0%", "95.0%"] },
    { path: "/org-config", text: ["Summary - All org configs", "Avg Performance/ agent"] },
    { path: "/org-config/1", text: ["OrgConfig 1", "Agent set tensors", "Optimise on fixed draws"], tabs: ["SimConfigs"] },
    { path: "/sim-set/2", text: ["Experiment", "Effect of the intervention (treatment − control)", "-34.88", "excludes 0", "control better 8", "Board control step lowers performance by 34.88", "Run again with more org configs", "Effect of Board control step", "Org configs per arm", "Treatment"] },
    { path: "/experiment", text: ["Experiments", "New experiment", "threshold e2e", "Controllability threshold (E2)", "Paired experiment", "completed"] },
    { path: "/experiment/new", text: ["New experiment", "Optimisation", "Gradient ascent", "Intervention", "Sweep", "Parameter grid", "Structure sweep", "Study", "Controllability frontier (E1)", "Controllability threshold (E2)", "Influence study (E3)", "Org configs"] },
    { path: "/experiment/new/c1-threshold?model=C1", text: ["Controllability threshold (E2)", "Preview", "60", "Runs", "CPU", "Base › Gains", "Ratios", "Structures", "Create 60 SimSets"] },
    { path: "/experiment/1", text: ["threshold e2e", "SimSets (2)", "gains.judgment/gains.incentive", "completed"], tabs: ["Results", "Parameters"] },
    { path: "/experiment/4?tab=results", text: ["Paired experiment", "Effect: Delta", "Control: Failing share", "Test: Mean share", "Download CSV"] },
    { path: "/experiment/new?orgConfig=1", text: ["New paired experiment", "C1 settings from OrgConfig 1", "Intervention", "Board control step", "Org configs per arm", "Span of control", "Influence gain", "Run experiment"] },
    { path: "/experiment/new?simSet=2", text: ["settings from SimSet 2", "Run experiment"] },
    { path: "/sim-set/grid?from=2", text: ["Parameter grid", "Template: C1", "C1ControlExperimentOptimiser", "Parameter 1", "Values, comma-separated", "Add parameter", "Create 1 SimSet"] },
    { path: "/monitor", text: ["Processes", "Simulation time", "41 s", "run 16720 · 60%", "silent", "outdated", "mini-2.local", "4 processes", "Node fleet", "Pending start", "Launching", "Building", "arion-nodes · at most 8", "i-0aaaabbbbccccdddd", "launching", "Set fleet size", "Stop all", "i-0fedcba9876543210", "Monitor", "Results / min", "Runs in flight", "Sim configs converged", "0 / 6", "Step 1 · 47%", "http", "active", "All processes:", "Drain", "Restart", "Control", "idle: stops in 9 min", "Auto-stop on · 15 min idle / 20 min no results", "Work left", "1,200", "runs, current steps only", "1 instance · last 15 min", "Time left at this rate", "about 4 days", "With the full fleet (8)", "13 h", "3 instances running, no results for 18 min: check node setup.", "The fleet stops in 2 min unless results arrive.", "Main server disk nearly full: 1.5 GB free of 19.0 GB", "Server disk free", "Commands, last 24 hours (1)"] }
];
