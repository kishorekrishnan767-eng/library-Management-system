import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("staff passwords", () => {
  it("accepts only the original password", () => {
    const stored = hashPassword("Library@12345");
    expect(verifyPassword("Library@12345", stored)).toBe(true);
    expect(verifyPassword("library@12345", stored)).toBe(false);
  });

  it("rejects accounts without a password", () => {
    expect(verifyPassword("anything", null)).toBe(false);
  });
});
