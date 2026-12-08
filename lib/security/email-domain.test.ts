import { describe, expect, it } from "vitest";
import { emailMatchesDomain } from "./email-domain";

describe("library email domain", () => {
  it("matches addresses case-insensitively", () => {
    expect(emailMatchesDomain("Member@College.edu", "college.edu")).toBe(true);
  });

  it("does not accept a subdomain or a lookalike domain", () => {
    expect(emailMatchesDomain("member@students.college.edu", "college.edu")).toBe(false);
    expect(emailMatchesDomain("member@college.edu.example.org", "college.edu")).toBe(false);
  });

  it("allows any syntactically valid address when no domain restriction is configured", () => {
    expect(emailMatchesDomain("member@example.test", null)).toBe(true);
  });
});
