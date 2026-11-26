/**
 * Headless Unit Test & Simulation Suite for Thayam Engine
 * Demonstrates decoupled game logic: runs in Node.js or browser without DOM dependencies.
 */

// Import or fallback if run directly
let ThayamEngine;
if (typeof require !== 'undefined') {
    try {
        ThayamEngine = require('./script.js');
    } catch (e) {
        // If loaded in a context where script.js relies on browser globals
    }
}

// Minimal mock environment for testing script.js in Node if needed
if (!ThayamEngine && typeof window === 'undefined') {
    global.window = {
        AudioContext: class { resume() {} },
        location: { reload() {}, search: '', origin: 'http://localhost', pathname: '/' }
    };
    global.Audio = class { play() { return Promise.resolve(); } pause() {} };
    global.localStorage = {
        getItem() { return null; },
        setItem() {}
    };
    global.document = {
        addEventListener() {},
        querySelectorAll() { return []; },
        getElementById() { return null; },
        createElement() {
            return {
                classList: { add() {}, remove() {}, contains() { return false; } },
                appendChild() {},
                children: [],
                style: {}
            };
        }
    };
    ThayamEngine = require('./script.js');
}

let passed = 0;
let failed = 0;

function assert(condition, message) {
    if (condition) {
        console.log(`  [PASS] ${message}`);
        passed++;
    } else {
        console.error(`  [FAIL] ${message}`);
        failed++;
    }
}

console.log("=== THAYAM DECOUPLED ENGINE UNIT TESTS ===\n");

// 1. Safe Zone Data Structure Tests
console.log("1. Safe Zone Data Structures:");
assert(ThayamEngine.SAFE_ZONE_CELLS.has('c-0-1'), "c-0-1 is identified as safe zone");
assert(ThayamEngine.SAFE_ZONE_CELLS.has('c-7-0'), "c-7-0 is identified as safe zone");
assert(ThayamEngine.SAFE_ZONE_CELLS.has('tab-tl'), "tab-tl corner is identified as safe zone");
assert(!ThayamEngine.SAFE_ZONE_CELLS.has('c-0-2'), "c-0-2 is regular cell (not safe zone)");
assert(ThayamEngine.isSafeZone('c-14-1') === true, "isSafeZone('c-14-1') returns true in O(1)");
assert(ThayamEngine.isSafeZone('c-10-0') === false, "isSafeZone('c-10-0') returns false in O(1)");

// 2. Board Arms & Coordinate Metadata Tests
console.log("\n2. Board Arms & Coordinates:");
assert(ThayamEngine.BOARD_ARMS.top.cells.length === 18, "Top arm contains 18 cells");
assert(ThayamEngine.BOARD_ARMS.left.cells.length === 18, "Left arm contains 18 cells");
assert(ThayamEngine.BOARD_ARMS.right.cells.length === 18, "Right arm contains 18 cells");
assert(ThayamEngine.BOARD_ARMS.bottom.cells.length === 18, "Bottom arm contains 18 cells");

const meta = ThayamEngine.getCellMetadata('c-0-1');
assert(meta !== null && meta.row === 0 && meta.col === 7, "Metadata for c-0-1 has correct coordinates (row 0, col 7)");
assert(meta.isSafe === true, "Metadata for c-0-1 flags isSafe: true");

// 3. Move Validation (Pure State)
console.log("\n3. Move Validation (Pure State):");
const mockState = {
    p1: [0, 0, 0, 0],
    p2: [0, 0, 0, 0],
    p3: [0, 0, 0, 0],
    p4: [0, 0, 0, 0]
};
const mockStats = {
    p1: { cuts: 0 },
    p2: { cuts: 0 },
    p3: { cuts: 0 },
    p4: { cuts: 0 }
};

// Entry rule: cannot enter with roll != 1
let res = ThayamEngine.validateMove('p1', 0, 5, mockState, mockStats, false);
assert(!res.valid, "Cannot enter from base (pos 0) on roll 5");

// Entry rule: can enter on roll = 1
res = ThayamEngine.validateMove('p1', 0, 1, mockState, mockStats, false);
assert(res.valid && res.newPos === 1, "Can enter from base on roll 1 (newPos = 1)");

// Inner path lock: cannot enter inner path if cuts === 0
const nearGatePos = ThayamEngine.paths.p1.length - 8; // Just before threshold
mockState.p1[0] = nearGatePos;
res = ThayamEngine.validateMove('p1', 0, 3, mockState, mockStats, false);
assert(!res.valid && res.reason.includes("Inner Path"), "Inner path is locked when cuts === 0");

// Inner path unlock: can enter when cuts > 0
mockStats.p1.cuts = 1;
res = ThayamEngine.validateMove('p1', 0, 3, mockState, mockStats, false);
assert(res.valid, "Inner path is unlocked when cuts > 0");

// 4. Safe Zone Exclusive Occupancy & Teammate Rules
console.log("\n4. Safe Zone Exclusive Occupancy & Teammate Rules:");
// Place p2 on safe zone tab-bl
const tabBlIndex = ThayamEngine.paths.p1.indexOf('tab-bl');
mockState.p2[0] = ThayamEngine.paths.p2.indexOf('tab-bl') + 1; // p2 is at tab-bl
mockState.p1[0] = tabBlIndex; // p1 is 1 step away

// Opponent tries to land on occupied safe zone
res = ThayamEngine.validateMove('p1', 0, 1, mockState, mockStats, false); // Not tag team
assert(!res.valid && res.reason.includes("exclusively occupied"), "Cannot land on safe zone occupied by opponent");

// In Tag Team: Team 1 (p1 & p3) vs Team 2 (p2 & p4).
// If p3 is teammate of p1 on safe zone:
mockState.p2[0] = 0; // Clear p2
mockState.p3[0] = ThayamEngine.paths.p3.indexOf('tab-bl') + 1; // p3 is at tab-bl
res = ThayamEngine.validateMove('p1', 0, 1, mockState, mockStats, true); // Tag team enabled
assert(res.valid, "Teammates can share safe zones in Tag Team mode");

// 5. Headless Move Simulation & Capture (Vettu)
console.log("\n5. Headless Move Simulation & Capture:");
const simState = {
    p1: [0, 0, 0, 0],
    p2: [0, 0, 0, 0],
    p3: [0, 0, 0, 0],
    p4: [0, 0, 0, 0]
};
const simStats = {
    p1: { cuts: 0 },
    p2: { cuts: 0 },
    p3: { cuts: 0 },
    p4: { cuts: 0 }
};

const p1TargetCell = 'c-8-4';
const p1TargetPosition = ThayamEngine.paths.p1.indexOf(p1TargetCell) + 1;
const p2TargetPosition = ThayamEngine.paths.p2.indexOf(p1TargetCell) + 1;
assert(
    p1TargetPosition > 0 && p2TargetPosition > 0 && !ThayamEngine.isSafeZone(p1TargetCell),
    "Capture target c-8-4 is shared by both paths and is non-safe"
);

simState.p1[0] = p1TargetPosition - 2;
simState.p2[0] = p2TargetPosition;

// Simulate p1 moving 2 steps to capture p2
const simResult = ThayamEngine.simulateMove('p1', 0, 2, simState, simStats, false);
assert(simResult.success, "Simulation succeeded");
assert(simResult.cuts.length === 1 && simResult.cuts[0].pid === 'p2', "Simulation captured p2 token");
assert(simResult.state.p2[0] === 0, "Captured p2 token was sent back to base (pos = 0)");
assert(simResult.stats.p1.cuts === 1, "Attacker cut stat incremented to 1");
assert(simResult.state.p1[0] === p1TargetPosition, "Attacker moved to the capture target");

console.log(`\n=== RESULTS: ${passed} Passed, ${failed} Failed ===`);
