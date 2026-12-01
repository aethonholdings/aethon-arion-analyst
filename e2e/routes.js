// Routes driven by the smoke test, with text each page must show and the tabs to open in turn.
// Shared by e2e/record.js (records the API responses from a seeded server) and e2e/smoke.js (replays them).
module.exports = [
    { path: "/sim-set", text: ["Fixture SimSet"] },
    { path: "/sim-set/create", text: ["Create New SimSet", "Single SimSet", "Spans × layers set", "Parameter Space", "Create SimSet"] },
    { path: "/sim-set/create?tab=range", text: ["Spans × layers set", "Span 2 · Layers 2", "Span 4 · Layers 3", "set by the range above", "Create 6 SimSets"] },
    { path: "/sim-set/1", text: ["SimSet 1", "Finished: no automatic refresh", "Step 1", "of at most 1,000", "2 of 4 design points converged", "about 62% of the step done", "192,464", "results in this step", "Optimiser steps", "Design point", "vs centre", "Span of control ↑", "Org graph", "Parameters found", "Fixed settings", "Optimiser settings", "Technical details"], tabs: ["Org configs", "Summary"] },
    { path: "/sim-set/1/org-config", text: ["SimSet 1 - OrgConfig Analysis", "c2859a0d", "Centre", "reference"] },
    { path: "/optimiser-state/1", text: ["Optimiser State 1", "Gradient (Slope)"], tabs: ["Org configs", "OrgConfig Exploration"] },
    { path: "/optimiser-state/2", text: ["Optimiser State 2"], tabs: ["Org configs", "OrgConfig Exploration"] },
    { path: "/sim-config/1", text: ["SimConfig 1", "Control experiment"], tabs: ["Org config 1", "Results"] },
    { path: "/result/46", text: ["Result 46", "Operating profit"], tabs: ["SimConfig", "OrgConfig"] },
    { path: "/org-config", text: ["Summary - All org configs", "Avg Performance/ agent"] },
    { path: "/org-config/1", text: ["OrgConfig 1", "Agent set tensors"], tabs: ["SimConfigs"] },
    { path: "/sim-set/2", text: ["Experiment", "Effect of the step (test − control)", "-34.88", "excludes 0", "control better 8", "lowers performance by 34.88", "Run again with more org configs", "Effect of the board's control step", "Org configs per group"] },
    { path: "/experiment/new?orgConfig=1", text: ["New control experiment", "Settings from OrgConfig 1", "Org configs per group", "Run experiment"] },
    { path: "/experiment/new?simSet=2", text: ["Settings from SimSet 2", "Run experiment"] },
    { path: "/monitor", text: ["Processes", "Average run", "41 s", "run 16720 · 60%", "silent", "outdated", "mini-2.local", "4 processes", "Node fleet", "Pending start", "Launching", "Building", "arion-nodes · at most 8", "i-0aaaabbbbccccdddd", "launching", "Set fleet size", "Stop all", "i-0fedcba9876543210", "Monitor", "Results / min", "Runs in flight", "Sim configs converged", "0 / 6", "Step 1 · 47%", "http", "active", "All processes:", "Drain", "Restart", "Control", "the fleet stops in 9 min", "About 1,200 runs of known work", "4 instances", "Commands, last 24 hours (1)"] }
];
