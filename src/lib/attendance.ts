export type Coordinates = { latitude: number; longitude: number };
export type LocationFix = Coordinates & { accuracy: number; timestamp: number };
export const ATTENDANCE_RADIUS = 50;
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
