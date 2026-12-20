import { test } from "node:test";
import assert from "node:assert";
import { validateContract, isValidContract, formatViolations } from "../src/contract-validator.js";

const postContract = {
  type: "object",
  required: ["userId", "id", "title", "body"],
  properties: {
    userId: { type: "integer", minimum: 1 },
    id: { type: "integer", minimum: 1 },
    title: { type: "string", minLength: 1 },
    body: { type: "string" },
  },
};

test("valid response has no violations", () => {
  const data = { userId: 1, id: 1, title: "hello", body: "world" };
  assert.deepEqual(validateContract(data, postContract), []);
  assert.equal(isValidContract(data, postContract), true);
});

test("missing required field is reported with its path", () => {
  const violations = validateContract({ userId: 1, id: 1, body: "x" }, postContract);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].path, "$.title");
  assert.match(violations[0].message, /missing required field/);
});

test("wrong types are all reported in one pass", () => {
  const violations = validateContract(
    { userId: "1", id: 1.5, title: 42, body: "x" },
    postContract
  );
  assert.equal(violations.length, 3);
  assert.ok(formatViolations(violations).includes("$.userId"));
});

test("nested objects and arrays are validated recursively", () => {
  const schema = {
    type: "object",
    required: ["address", "tags"],
    properties: {
      address: {
        type: "object",
        required: ["city"],
        properties: { city: { type: "string" }, pin: { type: "integer" } },
      },
      tags: { type: "array", minItems: 1, items: { type: "string" } },
    },
  };
  const violations = validateContract(
    { address: { pin: "110001" }, tags: ["ok", 7] },
    schema
  );
  const paths = violations.map((v) => v.path);
  assert.ok(paths.includes("$.address.city"));
  assert.ok(paths.includes("$.address.pin"));
  assert.ok(paths.includes("$.tags[1]"));
});

test("enum, pattern and range rules are enforced", () => {
  const schema = {
    type: "object",
    properties: {
      status: { type: "string", enum: ["active", "inactive"] },
      email: { type: "string", pattern: "^[^@\\s]+@[^@\\s]+$" },
      score: { type: "number", minimum: 0, maximum: 100 },
    },
  };
  const violations = validateContract(
    { status: "deleted", email: "not-an-email", score: 150 },
    schema
  );
  assert.equal(violations.length, 3);
});
