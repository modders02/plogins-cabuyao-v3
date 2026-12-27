import { describe, expect, it } from "vitest";
import { distanceMeters, locationProblem, nextEvent } from "@/lib/attendance";
const pin = { latitude: 0, longitude: 0 };
const now = 100000;
const fix = { ...pin, accuracy: 10, timestamp: now };
describe("Attendance location requirements", () => {
  it("allows a location inside 50 metres", () =>
    expect(
      locationProblem({ ...fix, latitude: ((49 / 6371000) * 180) / Math.PI }, pin, now),
    ).toBeNull());
  it("blocks a photo beyond 50 metres", () =>
    expect(
      locationProblem({ ...fix, latitude: ((51 / 6371000) * 180) / Math.PI }, pin, now),
    ).toContain("outside"));
  it("allows the 50-metre boundary", () =>
    expect(
      locationProblem({ ...fix, latitude: ((50 / 6371000) * 180) / Math.PI }, pin, now),
    ).toBeNull());
  it("rejects inaccurate GPS", () =>
    expect(locationProblem({ ...fix, accuracy: 51 }, pin, now)).toContain("accuracy"));
  it("rejects expired GPS", () =>
    expect(locationProblem({ ...fix, timestamp: now - 30001 }, pin, now)).toContain("expired"));
  it("rejects invalid coordinates", () =>
    expect(locationProblem({ ...fix, latitude: NaN }, pin, now)).toContain("Invalid"));
  it("computes zero at the pin", () => expect(distanceMeters(pin, pin)).toBe(0));
  it("starts with check in", () => expect(nextEvent(null)).toBe("check_in"));
  it("checks out only after checking in", () => expect(nextEvent("check_in")).toBe("check_out"));
  it("checks in after checking out", () => expect(nextEvent("check_out")).toBe("check_in"));
});
