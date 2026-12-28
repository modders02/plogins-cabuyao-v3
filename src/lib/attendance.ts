export type Coordinates = { latitude: number; longitude: number };
export type LocationFix = Coordinates & { accuracy: number; timestamp: number };
export type AttendanceEntry = { event_type: string; created_at: string };
export const ATTENDANCE_RADIUS = 50;

export function attendanceSummary(records: AttendanceEntry[], from: Date, to: Date, now: Date) {
  const start = from.getTime();
  const end = Math.min(to.getTime(), now.getTime());
  const sorted = [...records].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  const intervals: Array<{ start: number; end: number }> = [];
  let activeStart: number | null = null;
  let checkIns = 0;
  let checkOuts = 0;
  const byDay = new Map<string, number>();

  for (const record of sorted) {
    const timestamp = new Date(record.created_at).getTime();
    if (!Number.isFinite(timestamp)) continue;
    if (timestamp >= start && timestamp < to.getTime()) {
      if (record.event_type === "check_in") checkIns += 1;
      if (record.event_type === "check_out") checkOuts += 1;
    }
    if (record.event_type === "check_in" && activeStart === null) {
      activeStart = timestamp;
    } else if (record.event_type === "check_out" && activeStart !== null) {
      if (timestamp > activeStart) intervals.push({ start: activeStart, end: timestamp });
      activeStart = null;
    }
  }
  if (activeStart !== null && now.getTime() > activeStart) {
    intervals.push({ start: activeStart, end: now.getTime() });
  }

  for (const interval of intervals) {
    let cursor = Math.max(interval.start, start);
    const intervalEnd = Math.min(interval.end, end);
    while (cursor < intervalEnd) {
      const dayStart = new Date(cursor);
      dayStart.setHours(0, 0, 0, 0);
      const nextDay = new Date(dayStart);
      nextDay.setDate(nextDay.getDate() + 1);
      const segmentEnd = Math.min(intervalEnd, nextDay.getTime());
      const key = `${dayStart.getFullYear()}-${String(dayStart.getMonth() + 1).padStart(2, "0")}-${String(dayStart.getDate()).padStart(2, "0")}`;
      byDay.set(key, (byDay.get(key) ?? 0) + segmentEnd - cursor);
      cursor = segmentEnd;
    }
  }

  const dailyMinutes = [...byDay].map(([date, milliseconds]) => ({
    date,
    minutes: Math.floor(milliseconds / 60000),
  }));
  return {
    byDay: dailyMinutes,
    checkIns,
    checkOuts,
    workedMinutes: dailyMinutes.reduce((total, day) => total + day.minutes, 0),
  };
}

export function formatWorkedTime(totalMinutes: number) {
  const safeMinutes = Math.max(0, Math.floor(totalMinutes));
  return `${Math.floor(safeMinutes / 60)}h ${String(safeMinutes % 60).padStart(2, "0")}m`;
}

export function distanceMeters(a: Coordinates, b: Coordinates) {
  const radians = (n: number) => (n * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}
export function locationProblem(fix: LocationFix, pin: Coordinates, now: number) {
  if (
    ![fix.latitude, fix.longitude, fix.accuracy, fix.timestamp].every(Number.isFinite) ||
    Math.abs(fix.latitude) > 90 ||
    Math.abs(fix.longitude) > 180 ||
    fix.accuracy < 0
  )
    return "Invalid location. Please refresh your GPS.";
  if (now - fix.timestamp > 30000 || fix.timestamp > now + 5000)
    return "Location expired. Please refresh your GPS.";
  if (fix.accuracy > ATTENDANCE_RADIUS)
    return "GPS accuracy is too low. Move outdoors and try again.";
  if (distanceMeters(fix, pin) > ATTENDANCE_RADIUS)
    return "You are outside the 50-metre attendance area.";
  return null;
}
export function nextEvent(previous: string | null) {
  return previous === "check_in" ? "check_out" : "check_in";
}
