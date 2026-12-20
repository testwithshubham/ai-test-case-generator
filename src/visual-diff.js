/**
 * Lightweight PNG comparison helper — no external dependencies.
 *
 * Playwright's toHaveScreenshot() does the real pixel comparison in
 * visual tests. This helper is for quick triage outside the browser:
 * given two PNG buffers (e.g. baseline vs. actual from a CI artifact),
 * it reports dimensions, sizes and an estimated difference percentage
 * based on differing bytes. It is an estimate, not a pixel diff —
 * PNG compression means a small visual change can change many bytes.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Read width/height from a PNG buffer's IHDR chunk. Throws if not a PNG. */
export function pngDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new Error("Not a PNG: buffer too small");
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (buffer[i] !== PNG_SIGNATURE[i]) throw new Error("Not a PNG: bad signature");
  }
  // IHDR is the first chunk: width at byte 16, height at byte 20 (big-endian).
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/**
 * Compare two PNG buffers.
 * Returns { identical, sameDimensions, baseline, actual,
 *           sizeDiffBytes, differingBytes, diffPercentage, verdict }
 */
export function comparePngBuffers(baseline, actual) {
  const baseDims = pngDimensions(baseline);
  const actualDims = pngDimensions(actual);
  const sameDimensions =
    baseDims.width === actualDims.width && baseDims.height === actualDims.height;

  const minLength = Math.min(baseline.length, actual.length);
  let differingBytes = Math.abs(baseline.length - actual.length);
  for (let i = 0; i < minLength; i++) {
    if (baseline[i] !== actual[i]) differingBytes++;
  }
  const maxLength = Math.max(baseline.length, actual.length);
  const diffPercentage = maxLength === 0 ? 0 : (differingBytes / maxLength) * 100;
  const identical = differingBytes === 0;

  let verdict;
  if (identical) verdict = "identical";
  else if (!sameDimensions) verdict = "dimension-mismatch";
  else if (diffPercentage < 1) verdict = "minor-difference";
  else verdict = "significant-difference";

  return {
    identical,
    sameDimensions,
    baseline: { ...baseDims, sizeBytes: baseline.length },
    actual: { ...actualDims, sizeBytes: actual.length },
    sizeDiffBytes: actual.length - baseline.length,
    differingBytes,
    diffPercentage: Number(diffPercentage.toFixed(2)),
    verdict,
  };
}
