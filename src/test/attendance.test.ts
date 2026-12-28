import { describe, expect, it } from "vitest";
import {
  attendanceSummary,
  distanceMeters,
  formatWorkedTime,
  locationProblem,
  nextEvent,
} from "@/lib/attendance";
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

describe("Attendance summaries", () => {
  it("totals completed and active work intervals within the selected date range", () => {
    const from = new Date(2026, 11, 28, 0, 0, 0);
    const now = new Date(2026, 11, 28, 11, 0, 0);
    const result = attendanceSummary(
      [
        { event_type: "check_in", created_at: new Date(2026, 11, 28, 8).toISOString() },
        { event_type: "check_out", created_at: new Date(2026, 11, 28, 9, 15).toISOString() },
        { event_type: "check_in", created_at: new Date(2026, 11, 28, 10).toISOString() },
      ],
      from,
      now,
      now,
    );

    expect(result.checkIns).toBe(2);
    expect(result.checkOuts).toBe(1);
    expect(result.workedMinutes).toBe(135);
    expect(formatWorkedTime(result.workedMinutes)).toBe("2h 15m");
  });

  it("ignores check-in/out records outside the selected period for counts", () => {
    const from = new Date(2026, 11, 28, 0, 0, 0);
    const to = new Date(2026, 11, 28, 1, 0, 0);
    const before = new Date(2026, 11, 27, 23, 0, 0);
    const after = new Date(2026, 11, 28, 1, 0, 0);
    const result = attendanceSummary(
      [
        { event_type: "check_in", created_at: before.toISOString() },
        { event_type: "check_out", created_at: after.toISOString() },
      ],
      from,
      to,
      to,
    );

    expect(result.checkIns).toBe(0);
    expect(result.checkOuts).toBe(0);
    expect(result.workedMinutes).toBe(60);
  });
});
