import { describe, expect, test } from "bun:test";
import { checkWorkerSize, LIMIT_BYTES, parseTotalUpload } from "./check-worker-size";

const KIB = 1024;
const output = (total: string, gzip = "864.12 KiB") =>
  ` ⛅️ wrangler 4.114.0\n───────\nTotal Upload: ${total} / gzip: ${gzip}\nNo bindings found.\n--dry-run: exiting now.\n`;

describe("parseTotalUpload", () => {
  test("reads the uncompressed size, not the gzip size", () => {
    expect(parseTotalUpload(output("2599.11 KiB"))).toBe(Math.round(2599.11 * KIB));
  });

  test("reads sizes reported in MiB", () => {
    expect(parseTotalUpload(output("33.5 MiB"))).toBe(33.5 * KIB * KIB);
  });

  test("ignores terminal colour codes", () => {
    expect(parseTotalUpload("\u001b[34mTotal Upload:\u001b[39m 10.00 KiB / gzip: 2.00 KiB")).toBe(10 * KIB);
  });

  // A parse that silently yields zero would turn the gate green for every size.
  test.each([
    ["empty output", ""],
    ["no Total Upload line", "gzip: 864.12 KiB"],
    ["a zero size", output("0 KiB")],
    ["an unknown unit", output("12 parsecs")],
    ["a size without a number", output("KiB")],
  ])("throws on %s", (_name, text) => {
    expect(() => parseTotalUpload(text)).toThrow();
  });
});

describe("checkWorkerSize", () => {
  test("the limit is Cloudflare's 64 MiB uncompressed", () => {
    expect(LIMIT_BYTES).toBe(67_108_864);
  });

  test("accepts exactly the limit and rejects one byte more", () => {
    expect(checkWorkerSize(LIMIT_BYTES).ok).toBe(true);
    expect(checkWorkerSize(LIMIT_BYTES + 1).ok).toBe(false);
  });

  test("honours a smaller limit so the gate can be shown to fail", () => {
    expect(checkWorkerSize(2000, 1999).ok).toBe(false);
  });
});
