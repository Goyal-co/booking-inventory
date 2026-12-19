import { describe, expect, it } from "vitest";
import { walkInLeadSchema } from "./index";

describe("walkInLeadSchema", () => {
  it("accepts name + phone only (production quick walk-in)", () => {
    const parsed = walkInLeadSchema.safeParse({
      customerName: "Pratham test",
      customerPhone: "9686602877",
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts empty email / project fields from forms", () => {
    const parsed = walkInLeadSchema.safeParse({
      customerName: "Pratham test",
      customerPhone: "9686602877",
      customerEmail: "",
      projectId: "",
      projectName: "",
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts projectName without projectId", () => {
    const parsed = walkInLeadSchema.safeParse({
      customerName: "Pratham test",
      customerPhone: "9686602877",
      projectName: "Orchid Life",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.projectName).toBe("Orchid Life");
    }
  });

  it("rejects short phone with an actionable message", () => {
    const parsed = walkInLeadSchema.safeParse({
      customerName: "Pratham test",
      customerPhone: "123",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.errors[0]?.message).toBe(
        "Enter a valid mobile number. India: 10 digits. Other countries: include country code, for example +14155552671.",
      );
    }
  });

  it("rejects an empty phone with a missing-number message", () => {
    const parsed = walkInLeadSchema.safeParse({
      customerName: "Pratham test",
      customerPhone: "",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.errors[0]?.message).toBe("Enter the visitor's mobile number.");
    }
  });

  it("accepts a foreign mobile with country code", () => {
    const parsed = walkInLeadSchema.safeParse({
      customerName: "Pratham test",
      customerPhone: "+14155552671",
    });
    expect(parsed.success).toBe(true);
  });
});
