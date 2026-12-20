import { test } from "node:test";
import assert from "node:assert";
import { pngDimensions, comparePngBuffers } from "../src/visual-diff.js";

/** Build a minimal PNG-like buffer: signature + IHDR with given size. */
function fakePng(width, height, filler = 0, extraBytes = 100) {
  const buf = Buffer.alloc(33 + extraBytes, filler);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8); // IHDR length
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test("pngDimensions reads width and height from IHDR", () => {
  assert.deepEqual(pngDimensions(fakePng(1280, 720)), { width: 1280, height: 720 });
});

test("pngDimensions rejects non-PNG buffers", () => {
  assert.throws(() => pngDimensions(Buffer.from("not a png at all, honestly")), /Not a PNG/);
});

test("identical buffers report identical with 0% diff", () => {
  const result = comparePngBuffers(fakePng(800, 600), fakePng(800, 600));
  assert.equal(result.identical, true);
  assert.equal(result.diffPercentage, 0);
  assert.equal(result.verdict, "identical");
});

test("different dimensions are flagged as dimension-mismatch", () => {
  const result = comparePngBuffers(fakePng(800, 600), fakePng(1024, 600));
  assert.equal(result.sameDimensions, false);
  assert.equal(result.verdict, "dimension-mismatch");
});

test("changed content reports a diff percentage and size delta", () => {
  const baseline = fakePng(800, 600, 0, 100);
  const actual = fakePng(800, 600, 0, 200);
  actual.fill(0xff, 40, 90); // simulate changed region
  const result = comparePngBuffers(baseline, actual);
  assert.equal(result.identical, false);
  assert.ok(result.diffPercentage > 0);
  assert.equal(result.sizeDiffBytes, 100);
});
