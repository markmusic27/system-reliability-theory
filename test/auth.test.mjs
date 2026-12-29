import assert from "node:assert/strict";
import test from "node:test";

import { isEmailAllowed, parseAllowedEmails } from "../src/lib/allowed-emails.ts";

test("the allowlist admits exact addresses only", () => {
  const list = "me@example.com, Other@Example.com\n";
  assert.deepEqual(parseAllowedEmails(list), ["me@example.com", "other@example.com"]);
  assert.equal(isEmailAllowed("ME@example.com ", list), true);
  assert.equal(isEmailAllowed("me@example.com.evil.test", list), false);
  assert.equal(isEmailAllowed("someone@example.com", list), false);
});

test("an empty, missing or malformed allowlist admits no one", () => {
  assert.equal(isEmailAllowed("me@example.com", ""), false);
  assert.equal(isEmailAllowed("me@example.com", undefined), false);
  assert.equal(isEmailAllowed("me@example.com", "*@example.com"), false);
  assert.equal(isEmailAllowed("", "me@example.com"), false);
  assert.equal(isEmailAllowed(null, "me@example.com"), false);
  assert.throws(() => parseAllowedEmails("not an email"));
});
