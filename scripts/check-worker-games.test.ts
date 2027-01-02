import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { gamesForWorker, judgeReset } from "./check-worker-games";

const registry = readFileSync(new URL("../internal/infrastructure/games/registry.go", import.meta.url), "utf8");
const workers = [
  "casino", "classic", "solo", "extra", "extra2", "extra3", "extra4",
  "extra5", "extra6", "extra7", "extra8", "extra9", "extra10", "extra11",
];

describe("gamesForWorker", () => {
  test("picks only the games of that worker", () => {
    const source = `
	{Name: "blackjack", Category: CategoryExtra8},
	{Name: "poker", Category: CategoryCasino},
	{Name: "oldmaid", Category: CategoryClassic},
	{Name: "daifugo", Category: CategoryExtra11},
	{Name: "spider", Category: CategoryExtra},
`;
    expect(gamesForWorker(source, "casino")).toEqual(["poker"]);
    // "extra" is a prefix of "extra8" and "extra11".
    expect(gamesForWorker(source, "extra")).toEqual(["spider"]);
  });

  // Checking no games at all would turn the gate green for a broken build.
  test("throws when the worker has no games", () => {
    expect(() => gamesForWorker(registry, "extra99")).toThrow();
    expect(() => gamesForWorker("", "casino")).toThrow();
  });

  test("the fourteen workers cover every registered game once", () => {
    const all = workers.flatMap((worker) => gamesForWorker(registry, worker));
    const registered = registry.match(/^\s*\{Name: "/gm) ?? [];
    expect(all.length).toBe(registered.length);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(300);
  });
});

describe("judgeReset", () => {
  test("accepts a 200 response holding a JSON object", () => {
    expect(judgeReset({ status: 200, body: '{"phase":0}' })).toBeNull();
  });

  test.each([
    ["an error status", { status: 500, body: '{"message":"boom"}' }],
    ["an unknown game", { status: 404, body: "404 page not found" }],
    ["an empty body", { status: 200, body: "" }],
    ["a body that is not JSON", { status: 200, body: "panic: oops" }],
    ["a JSON body that is not an object", { status: 200, body: "null" }],
    ["a JSON array", { status: 200, body: "[]" }],
  ])("rejects %s", (_name, response) => {
    expect(judgeReset(response)).toBeString();
  });
});
