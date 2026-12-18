import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clientFormSchema, normalizeIndianPhone } from "./clientSchema.ts";

describe("normalizeIndianPhone", () => {
  it("normalizes 10-digit, 0-prefixed, 91-prefixed, and spaced +91 numbers", () => {
    assert.equal(normalizeIndianPhone("9876543210"), "+919876543210");
    assert.equal(normalizeIndianPhone("09876543210"), "+919876543210");
    assert.equal(normalizeIndianPhone("919876543210"), "+919876543210");
    assert.equal(normalizeIndianPhone("+91 98765-43210"), "+919876543210");
  });

  it("rejects invalid lengths and non-Indian prefixes", () => {
    assert.equal(normalizeIndianPhone("1234567890"), null);
    assert.equal(normalizeIndianPhone("98765"), null);
    assert.equal(normalizeIndianPhone("+14155552671"), null);
  });
});

describe("clientFormSchema", () => {
  it("accepts Tamil & Unicode names and normalizes email & phone", () => {
    const parsed = clientFormSchema.parse({
      name: "  தமிழ் செல்வன்  ",
      phone: "098765 43210",
      email: "  USER@Example.COM ",
      pin_code: "600001",
      priority: "high",
    });

    assert.equal(parsed.name, "தமிழ் செல்வன்");
    assert.equal(normalizeIndianPhone(parsed.phone), "+919876543210");
    assert.equal(parsed.email, "user@example.com");
    assert.equal(parsed.pin_code, "600001");
  });

  it("rejects invalid phone, invalid email, invalid pin_code, and over-length name", () => {
    assert.equal(
      clientFormSchema.safeParse({ name: "", phone: "9876543210" }).success,
      false
    );
    assert.equal(
      clientFormSchema.safeParse({ name: "A".repeat(121), phone: "9876543210" }).success,
      false
    );
    assert.equal(
      clientFormSchema.safeParse({ name: "Valid", phone: "12345" }).success,
      false
    );
    assert.equal(
      clientFormSchema.safeParse({
        name: "Valid",
        phone: "9876543210",
        email: "not-an-email",
      }).success,
      false
    );
    assert.equal(
      clientFormSchema.safeParse({
        name: "Valid",
        phone: "9876543210",
        pin_code: "1234",
      }).success,
      false
    );
  });
});
