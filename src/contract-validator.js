/**
 * API contract validator — checks a response body against an expected
 * schema and returns every violation found (not just the first), so a
 * broken contract shows all problems in one test run.
 *
 * Schema format (JSON-Schema-inspired, intentionally small):
 * {
 *   type: "object",
 *   required: ["id", "title"],
 *   properties: {
 *     id:     { type: "integer", minimum: 1 },
 *     title:  { type: "string", minLength: 1 },
 *     status: { type: "string", enum: ["active", "inactive"] },
 *     author: { type: "object", required: ["name"],
 *               properties: { name: { type: "string" } } },
 *     tags:   { type: "array", minItems: 1, items: { type: "string" } },
 *   },
 * }
 */

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (Number.isInteger(value)) return "integer";
  return typeof value; // string | number | boolean | object | undefined
}

function matchesType(value, expected) {
  if (expected === "any") return true;
  if (expected === "number") return typeof value === "number" && !Number.isNaN(value);
  return typeOf(value) === expected;
}

/**
 * Validate `data` against `schema`.
 * Returns an array of violations: [{ path, message, expected, actual }].
 * Empty array = contract satisfied.
 */
export function validateContract(data, schema, path = "$", violations = []) {
  if (!schema || typeof schema !== "object") return violations;

  if (schema.type && !matchesType(data, schema.type)) {
    violations.push({
      path,
      message: `expected type ${schema.type}, got ${typeOf(data)}`,
      expected: schema.type,
      actual: typeOf(data),
    });
    return violations; // deeper checks are meaningless on the wrong type
  }

  if (schema.enum && !schema.enum.includes(data)) {
    violations.push({
      path,
      message: `expected one of [${schema.enum.join(", ")}], got ${JSON.stringify(data)}`,
      expected: schema.enum,
      actual: data,
    });
  }

  if (typeof data === "string") {
    if (schema.minLength !== undefined && data.length < schema.minLength) {
      violations.push({ path, message: `string shorter than minLength ${schema.minLength}`, expected: schema.minLength, actual: data.length });
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(data)) {
      violations.push({ path, message: `string does not match pattern ${schema.pattern}`, expected: schema.pattern, actual: data });
    }
  }

  if (typeof data === "number") {
    if (schema.minimum !== undefined && data < schema.minimum) {
      violations.push({ path, message: `number below minimum ${schema.minimum}`, expected: schema.minimum, actual: data });
    }
    if (schema.maximum !== undefined && data > schema.maximum) {
      violations.push({ path, message: `number above maximum ${schema.maximum}`, expected: schema.maximum, actual: data });
    }
  }

  if (Array.isArray(data)) {
    if (schema.minItems !== undefined && data.length < schema.minItems) {
      violations.push({ path, message: `array has fewer than minItems ${schema.minItems}`, expected: schema.minItems, actual: data.length });
    }
    if (schema.items) {
      data.forEach((item, i) => validateContract(item, schema.items, `${path}[${i}]`, violations));
    }
  }

  if (data && typeof data === "object" && !Array.isArray(data)) {
    for (const field of schema.required || []) {
      if (!(field in data) || data[field] === undefined) {
        violations.push({
          path: `${path}.${field}`,
          message: `missing required field "${field}"`,
          expected: schema.properties?.[field]?.type || "present",
          actual: "undefined",
        });
      }
    }
    for (const [field, fieldSchema] of Object.entries(schema.properties || {})) {
      if (field in data && data[field] !== undefined) {
        validateContract(data[field], fieldSchema, `${path}.${field}`, violations);
      }
    }
  }

  return violations;
}

/** Convenience: true when the contract is satisfied. */
export function isValidContract(data, schema) {
  return validateContract(data, schema).length === 0;
}

/** Human-readable one-line-per-violation report for assertion messages. */
export function formatViolations(violations) {
  if (!violations.length) return "Contract OK: no violations";
  return violations.map((v) => `✗ ${v.path}: ${v.message}`).join("\n");
}
