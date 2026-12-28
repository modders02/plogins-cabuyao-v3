import { createFileRoute } from "@tanstack/react-router";
import {
  Building2,
  Camera,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Clock3,
  Eye,
  FileClock,
  Folder,
  Glasses,
  Home,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Monitor,
  Menu,
  Moon,
  Navigation,
  ScanFace,
  Search,
  ShieldCheck,
  Sun,
  Timer,
  Upload,
  UserRound,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import AttendanceMap from "@/components/attendance-map";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { getAttendance, savePin, submitAttendance } from "@/lib/attendance.functions";
import { attendanceSummary, formatWorkedTime, locationProblem, nextEvent } from "@/lib/attendance";

type Pin = {
  id: string;
  latitude: number;
  longitude: number;
  name: string;
  radius_meters: number;
};

type AttendanceRecord = {
  id: string;
  event_type: "check_in" | "check_out";
  created_at: string;
  distance_meters: number;
  photo_path: string;
};

const PHOTO_GUIDE_STEPS: Array<{
  title: string;
  description: string;
  examples: Array<{ icon: LucideIcon; label: string; good: boolean }>;
}> = [
  {
    title: "Take your selfie in a well-lit area",
    description: "Choose soft, even light so your face is easy to see.",
    examples: [
      { icon: Moon, label: "Too dark", good: false },
      { icon: Sun, label: "Even light", good: true },
      { icon: Sun, label: "Harsh glare", good: false },
    ],
  },
  {
    title: "Keep your whole face visible",
    description: "Look at the camera and move hats, masks, or hands out of the way.",
    examples: [
      { icon: UserRound, label: "Covered", good: false },
      { icon: ScanFace, label: "Face visible", good: true },
      { icon: Eye, label: "Out of frame", good: false },
    ],
  },
  {
    title: "Avoid sunglasses and lens glare",
    description: "Make sure your eyes and face are clearly visible in the photo.",
    examples: [
      { icon: Glasses, label: "Sunglasses", good: false },
      { icon: Eye, label: "Clear view", good: true },
      { icon: Glasses, label: "Lens glare", good: false },
    ],
  },
];

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Plogins Cabuyao — Attendance" },
      {
        name: "description",
        content: "Location-verified attendance within the authorized office area.",
      },
    ],
  }),
  component: AttendanceDashboard,
});

function AttendanceDashboard() {
  const [sessionReady, setSessionReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [pin, setPin] = useState<Pin | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [position, setPosition] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState("Location not checked");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoGuideStep, setPhotoGuideStep] = useState<number | null>(null);
  const [editingPin, setEditingPin] = useState(false);
  const [pinName, setPinName] = useState("");
  const [pendingPin, setPendingPin] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [online, setOnline] = useState(true);
  const [activeTab, setActiveTab] = useState<
    "home" | "clock" | "timesheets" | "approvals" | "menu"
  >("home");
  const [clockTime, setClockTime] = useState(() => new Date());
  const [dateRange, setDateRange] = useState<"week" | "month">("week");
  const [timesheetMode, setTimesheetMode] = useState<"daily" | "monthly">("daily");
  const [timesheetDate, setTimesheetDate] = useState(() => new Date());
  const [employeeSearch, setEmployeeSearch] = useState("");
  const photoRef = useRef<HTMLInputElement>(null);
  const handleMapPin = useCallback(
    (next: { latitude: number; longitude: number }) => setPendingPin(next),
    [],
  );

  useEffect(() => {
    setOnline(navigator.onLine);
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTime(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSignedIn(Boolean(data.session));
      setEmail(data.session?.user.email ?? "");
      setSessionReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      setEmail(session?.user.email ?? "");
      setSessionReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!signedIn) {
      setPin(null);
      setRecords([]);
      setIsAdmin(false);
      return;
    }
    void refreshAttendance();
  }, [signedIn]);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function refreshAttendance() {
    setLoading(true);
    setNotice("");
    try {
      const result = await getAttendance();
      setPin((result.pin as Pin | null) ?? null);
      setRecords((result.records as AttendanceRecord[]) ?? []);
      setIsAdmin(result.isAdmin);
      if (result.pin) {
        setPinName(result.pin.name ?? "");
        setPendingPin({
          latitude: result.pin.latitude,
          longitude: result.pin.longitude,
        });
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load attendance.");
    } finally {
      setLoading(false);
    }
  }

  async function signIn() {
    setNotice("");
    const result = await lovable.auth.signInWithOAuth("google");
    if (result.error) {
      setNotice(result.error.message || "Could not sign you in.");
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  function refreshLocation() {
    if (!navigator.geolocation) {
      setGpsStatus("Location unavailable");
      setPosition(null);
      return;
    }
    setGpsStatus("Requesting location...");
    navigator.geolocation.getCurrentPosition(
      (fix) => {
        const next = {
          latitude: fix.coords.latitude,
          longitude: fix.coords.longitude,
          accuracy: fix.coords.accuracy,
          timestamp: fix.timestamp,
        };
        setPosition(next);
        if (editingPin && isAdmin) setPendingPin(next);
        if (pin) {
          const problem = locationProblem(next, pin, Date.now());
          setGpsStatus(problem ?? "Location verified");
        } else {
          setGpsStatus("Location found. Waiting for the office pin.");
        }
      },
      (error) => {
        setPosition(null);
        setGpsStatus(error.code === 1 ? "Location permission is required" : "Location unavailable");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  function MobileHeader({ title, extra }: { title: string; extra?: ReactNode }) {
    return (
      <header className={`mobile-header ${title ? "" : "compact-header"}`}>
        {title && <h1>{title}</h1>}
        {extra && (
          <button className="header-extra" type="button" aria-label="Open options">
            {extra}
          </button>
        )}
        {!extra && title === "Dashboard" && (
          <div className="organization-badge" aria-hidden="true">
            P
          </div>
        )}
      </header>
    );
  }

  function CardHeader({ title, onClick }: { title: string; onClick?: () => void }) {
    const contents = (
      <>
        <h2>{title}</h2>
        <ChevronRight size={24} />
      </>
    );
    return onClick ? (
      <button className="card-header card-header-button" type="button" onClick={onClick}>
        {contents}
      </button>
    ) : (
      <div className="card-header">{contents}</div>
    );
  }

  function MenuSection({ title, children }: { title: string; children: ReactNode }) {
    return (
      <section className="menu-section">
        <h2>{title}</h2>
        {children}
      </section>
    );
  }

  function MenuRow({
    icon: Icon,
    label,
    detail,
    onClick,
    disabled = false,
  }: {
    icon: LucideIcon;
    label: string;
    detail?: string;
    onClick?: () => void;
    disabled?: boolean;
  }) {
    const contents = (
      <>
        <Icon size={34} strokeWidth={1.8} />
        <span className="menu-row-copy">
          <strong>{label}</strong>
          {detail && <small>{detail}</small>}
        </span>
        {disabled ? (
          <span className="menu-row-status">Not available</span>
        ) : (
          <ChevronRight size={26} />
        )}
      </>
    );

    if (disabled) {
      return (
        <div className="menu-row menu-row-disabled" aria-disabled="true">
          {contents}
        </div>
      );
    }

    return (
      <button type="button" className="menu-row" onClick={onClick}>
        {contents}
      </button>
    );
  }

  function Holiday({ month, day, name }: { month: string; day: string; name: string }) {
    return (
      <div className="holiday-row">
        <div>
          <span>{month}</span>
          <strong>{day}</strong>
        </div>
        <p>{name}</p>
      </div>
    );
  }

  function BottomNav({
    activeTab,
    onTab,
  }: {
    activeTab: "home" | "clock" | "timesheets" | "approvals" | "menu";
    onTab: (tab: "home" | "clock" | "timesheets" | "approvals" | "menu") => void;
  }) {
    const items = [
      { id: "home" as const, label: "Home", icon: Home },
      { id: "clock" as const, label: "Time Clock", icon: Timer },
      { id: "timesheets" as const, label: "Timesheets", icon: FileClock },
      { id: "approvals" as const, label: "Approvals", icon: ShieldCheck },
      { id: "menu" as const, label: "Menu", icon: Menu },
    ];
    return (
      <nav className="bottom-nav" aria-label="Primary navigation">
        {items.map((item) => (
          <button
            type="button"
            className={activeTab === item.id ? "active" : ""}
            key={item.id}
            onClick={() => onTab(item.id)}
          >
            <item.icon size={30} strokeWidth={1.7} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    );
  }

  function localDateKey(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhoto(file);
  }

  function startPhotoCapture() {
    setPhotoGuideStep(0);
  }

  function advancePhotoGuide() {
    if (photoGuideStep === null) return;
    if (photoGuideStep < PHOTO_GUIDE_STEPS.length - 1) {
      setPhotoGuideStep((step) => (step === null ? null : step + 1));
      return;
    }
    setPhotoGuideStep(null);
    photoRef.current?.click();
  }

  function closePhotoGuide() {
    setPhotoGuideStep(null);
  }

  async function submit() {
    if (!signedIn) {
      setNotice("Sign in to record attendance.");
      return;
    }
    if (!pin || !position || !photo) {
      setNotice("Refresh your location and attach a photo.");
      return;
    }
    if (!online) {
      setNotice("An internet connection is required.");
      return;
    }
    const problem = locationProblem(position, pin, Date.now());
    if (problem) {
      setNotice(problem);
      return;
    }

    setLoading(true);
    setNotice("");
    try {
      const form = new FormData();
      form.set("photo", photo);
      form.set("latitude", String(position.latitude));
      form.set("longitude", String(position.longitude));
      form.set("accuracy", String(position.accuracy));
      form.set("timestamp", String(position.timestamp));
      form.set("event", nextEvent(records[0]?.event_type ?? null));
      await submitAttendance({ data: form });
      setPhoto(null);
      if (photoRef.current) photoRef.current.value = "";
      await refreshAttendance();
      setNotice("Attendance recorded successfully.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Attendance could not be saved.");
    } finally {
      setLoading(false);
    }
  }

  async function saveOfficePin() {
    if (!pendingPin || !pinName.trim()) {
      setNotice("Enter a pin name and choose a location.");
      return;
    }
    setLoading(true);
    setNotice("");
    try {
      await savePin({
        data: {
          latitude: pendingPin.latitude,
          longitude: pendingPin.longitude,
          name: pinName.trim(),
        },
      });
      setEditingPin(false);
      await refreshAttendance();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The office pin could not be saved.");
    } finally {
      setLoading(false);
    }
  }

  const locationProblemText = pin && position ? locationProblem(position, pin, Date.now()) : null;
  const photoAllowed = Boolean(signedIn && pin && position && !locationProblemText && online);
  const lastEvent = records[0]?.event_type ?? null;
  const currentAction = nextEvent(lastEvent) === "check_in" ? "Check in" : "Check out";
  const timeText = clockTime.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const shortTime = clockTime.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const periodStart = new Date(clockTime);
  periodStart.setHours(0, 0, 0, 0);
  if (dateRange === "week") {
    periodStart.setDate(periodStart.getDate() - ((periodStart.getDay() + 6) % 7));
  } else {
    periodStart.setDate(1);
  }
  const summary = attendanceSummary(records, periodStart, clockTime, clockTime);
  const minutesByDay = new Map(summary.byDay.map(({ date, minutes }) => [date, minutes]));
  const chartData =
    dateRange === "week"
      ? Array.from({ length: 7 }, (_, index) => {
          const date = new Date(periodStart);
          date.setDate(date.getDate() + index);
          const key = localDateKey(date);
          return {
            label: new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date),
            date,
            minutes: minutesByDay.get(key) ?? 0,
          };
        })
      : Array.from({ length: Math.ceil(clockTime.getDate() / 7) }, (_, index) => ({
          label: `W${index + 1}`,
          date: new Date(clockTime.getFullYear(), clockTime.getMonth(), index * 7 + 1),
          minutes: summary.byDay
            .filter(({ date }) => Math.floor((Number(date.slice(8)) - 1) / 7) === index)
            .reduce((total, day) => total + day.minutes, 0),
        }));
  const chartMax = Math.max(1, ...chartData.map(({ minutes }) => minutes));
  const timesheetWeekStart = new Date(timesheetDate);
  timesheetWeekStart.setHours(0, 0, 0, 0);
  timesheetWeekStart.setDate(
    timesheetWeekStart.getDate() - ((timesheetWeekStart.getDay() + 6) % 7),
  );
  const timesheetRows = records.filter((record) => {
    const recordDate = new Date(record.created_at);
    const dateMatches =
      timesheetMode === "daily"
        ? localDateKey(recordDate) === localDateKey(timesheetDate)
        : recordDate.getFullYear() === timesheetDate.getFullYear() &&
          recordDate.getMonth() === timesheetDate.getMonth();
    const description =
      `${record.event_type} ${record.created_at} ${record.distance_meters}`.toLowerCase();
    return dateMatches && description.includes(employeeSearch.trim().toLowerCase());
  });

  function setTab(tab: typeof activeTab) {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openTimesheets(date: Date, mode: "daily" | "monthly" = "daily") {
    setTimesheetDate(date);
    setTimesheetMode(mode);
    setTab("timesheets");
  }

  function changeTimesheetMonth(amount: number) {
    setTimesheetDate((current) => {
      const next = new Date(current);
      next.setDate(1);
      next.setMonth(next.getMonth() + amount);
      return next;
    });
  }

  return (
    <div className="mobile-app">
      {notice && (
        <div className="mobile-notice" role="status">
          {notice}
          {!signedIn && (
            <button type="button" onClick={() => void signIn()}>
              Sign in
            </button>
          )}
        </div>
      )}

      {activeTab === "home" && (
        <>
          <MobileHeader title="Dashboard" />
          <main className="mobile-main dashboard-main">
            <div className="filter-row">
              <span>
                <small>DATE RANGE</small>
                <select
                  aria-label="Dashboard date range"
                  value={dateRange}
                  onChange={(event) => setDateRange(event.target.value as "week" | "month")}
                >
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </select>
              </span>
              <span>
                <small>MY ATTENDANCE</small>
                <button
                  className="personal-view-button"
                  type="button"
                  onClick={() => (signedIn ? openTimesheets(clockTime) : void signIn())}
                >
                  {signedIn ? "View timesheets" : "Sign in"}
                  <ChevronRight size={22} />
                </button>
              </span>
            </div>

            <button
              className="mobile-card clock-summary"
              type="button"
              onClick={() => setTab("clock")}
            >
              <h2>Time Clock</h2>
              <div className="clock-summary-body">
                <span className="clock-in-arrow">
                  <LogIn size={34} />
                </span>
                <strong>{timeText}</strong>
              </div>
              <div className="schedule-row">
                <div>
                  <small>Attendance action</small>
                  <strong>{signedIn ? currentAction : "Sign in to record attendance"}</strong>
                </div>
                <ChevronRight size={24} />
              </div>
            </button>

            {signedIn && (
              <section className="mobile-card office-card">
                <CardHeader title="Office location" />
                {pin ? (
                  <>
                    <div className="location-details">
                      <MapPin size={25} />
                      <div>
                        <strong>{pin.name}</strong>
                        <small>{pin.radius_meters} m attendance radius</small>
                      </div>
                      {isAdmin && (
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => setEditingPin((value) => !value)}
                        >
                          {editingPin ? "Cancel" : "Edit"}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="empty-records">
                    <p>
                      {isAdmin
                        ? "Set the authorized attendance location to enable clocking in."
                        : "An administrator has not configured the attendance location yet."}
                    </p>
                    {isAdmin && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          setEditingPin(true);
                          setPinName("Office");
                        }}
                      >
                        Set office location
                      </button>
                    )}
                  </div>
                )}
                {(pin || position) && (
                  <div className="map-container">
                    <AttendanceMap
                      pin={editingPin ? pendingPin : pin}
                      position={position}
                      editable={editingPin && isAdmin}
                      onPin={handleMapPin}
                    />
                  </div>
                )}
                {editingPin && isAdmin && (
                  <div className="pin-editor">
                    <label>
                      Office name
                      <input value={pinName} onChange={(event) => setPinName(event.target.value)} />
                    </label>
                    <div className="coordinate-fields">
                      <label>
                        Latitude
                        <input
                          type="number"
                          value={pendingPin?.latitude ?? ""}
                          onChange={(event) =>
                            setPendingPin((current) => ({
                              latitude: Number(event.target.value),
                              longitude: current?.longitude ?? 0,
                            }))
                          }
                        />
                      </label>
                      <label>
                        Longitude
                        <input
                          type="number"
                          value={pendingPin?.longitude ?? ""}
                          onChange={(event) =>
                            setPendingPin((current) => ({
                              latitude: current?.latitude ?? 0,
                              longitude: Number(event.target.value),
                            }))
                          }
                        />
                      </label>
                    </div>
                    <div className="editor-actions">
                      <button className="secondary-button" type="button" onClick={refreshLocation}>
                        Use my location
                      </button>
                      <button
                        className="primary-button"
                        type="button"
                        onClick={() => void saveOfficePin()}
                        disabled={loading}
                      >
                        Save office location
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="mobile-card">
              <CardHeader title="My attendance" />
              <div className="inout-grid">
                <div>
                  <strong>{signedIn ? (lastEvent === "check_in" ? "In" : "Out") : "—"}</strong>
                  <span>STATUS</span>
                </div>
                <div>
                  <strong>{signedIn ? summary.checkIns : "—"}</strong>
                  <span>CHECK-INS</span>
                </div>
                <div>
                  <strong>{signedIn ? summary.checkOuts : "—"}</strong>
                  <span>CHECK-OUTS</span>
                </div>
              </div>
            </section>

            <section className="mobile-card">
              <CardHeader title={`Worked ${dateRange === "week" ? "this week" : "this month"}`} />
              <div className="tracked-total">
                <strong>{signedIn ? formatWorkedTime(summary.workedMinutes) : "—"}</strong>
                <small>WORKED THIS {dateRange.toUpperCase()}</small>
              </div>
              <div className="hours-chart">
                {chartData.map(({ label, date, minutes }, index) => (
                  <button
                    className="hours-row"
                    key={`${label}-${index}`}
                    type="button"
                    onClick={() => openTimesheets(date)}
                    aria-label={`View attendance for ${date.toLocaleDateString()}: ${formatWorkedTime(minutes)}`}
                  >
                    <span className="axis-label">{label}</span>
                    <span className="hours-track">
                      <span
                        className="hours-bar"
                        style={{
                          width: `${minutes ? Math.max(4, (minutes / chartMax) * 100) : 0}%`,
                        }}
                      />
                    </span>
                    <small>{signedIn ? formatWorkedTime(minutes) : "—"}</small>
                  </button>
                ))}
                {!signedIn && (
                  <p className="data-locked">Sign in when clocking in to view your hours.</p>
                )}
              </div>
            </section>

            <section className="mobile-card legend-card">
              <div className="chart-legend">
                <span>
                  <i className="green" />
                  Hours from attendance records
                </span>
              </div>
              <p>Breaks and overtime aren&apos;t tracked.</p>
            </section>

            <section className="mobile-card ring-card">
              <CardHeader
                title="Activities"
                onClick={() =>
                  openTimesheets(clockTime, dateRange === "week" ? "daily" : "monthly")
                }
              />
              <div className="activity-ring" aria-label="Worked hours for the selected period">
                <div>
                  <strong>{signedIn ? formatWorkedTime(summary.workedMinutes) : "—"}</strong>
                  <span>clocked</span>
                </div>
              </div>
              {!signedIn && (
                <p className="ring-caption">
                  Sign in when recording attendance to view your hours.
                </p>
              )}
            </section>

            <section className="mobile-card ring-card projects-card">
              <CardHeader title="Projects" />
              <div className="project-empty">
                <Folder size={64} strokeWidth={1.4} />
                <strong>Project tracking isn&apos;t configured</strong>
                <p>This app currently tracks location-verified attendance only.</p>
              </div>
            </section>

            <section className="mobile-card recent-records-card">
              <CardHeader title="Recent attendance" onClick={() => openTimesheets(clockTime)} />
              {!signedIn ? (
                <div className="empty-records">
                  Your private attendance history appears after you sign in to record attendance.
                </div>
              ) : records.length === 0 ? (
                <div className="empty-records">No attendance recorded in the last 35 days.</div>
              ) : (
                records.slice(0, 5).map((record) => (
                  <div className="recent-record-row" key={record.id}>
                    <span
                      className={
                        record.event_type === "check_in" ? "record-dot checked-in" : "record-dot"
                      }
                    />
                    <div>
                      <strong>
                        {record.event_type === "check_in" ? "Checked in" : "Checked out"}
                      </strong>
                      <small>{new Date(record.created_at).toLocaleString()}</small>
                    </div>
                    <span>{Math.round(record.distance_meters)} m</span>
                  </div>
                ))
              )}
            </section>
          </main>
        </>
      )}

      {activeTab === "clock" && (
        <>
          <MobileHeader title="" />
          <main className="mobile-main clock-main">
            <section className="clock-status-card">
              <div className="clock-status-row">
                <Clock3 size={38} />
                <strong>{timeText}</strong>
                <span>{shortTime}</span>
                <span className="clock-event-icon" aria-label={currentAction}>
                  {lastEvent === "check_in" ? <LogOut size={34} /> : <LogIn size={34} />}
                </span>
              </div>
              <button
                className="location-status"
                type="button"
                onClick={() => (signedIn ? refreshLocation() : void signIn())}
              >
                <MapPin size={38} />
                <div>
                  <strong>
                    {position && pin
                      ? locationProblemText
                        ? "UNAUTHORISED LOCATION"
                        : "AUTHORIZED LOCATION"
                      : signedIn
                        ? "LOCATION NOT CHECKED"
                        : "SIGN IN TO VERIFY LOCATION"}
                  </strong>
                  <span>
                    {pin?.name ??
                      (signedIn
                        ? "Office pin not configured"
                        : "Office location hidden until sign-in")}
                  </span>
                </div>
                {position && locationProblemText && <i>!</i>}
                <ChevronRight size={24} />
              </button>
            </section>
            <input
              ref={photoRef}
              className="attendance-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="user"
              tabIndex={-1}
              aria-label="Capture attendance photo"
              onChange={(event) => {
                choosePhoto(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
            {photoGuideStep !== null ? (
              <section
                className="photo-guide-screen"
                aria-labelledby="photo-guide-title"
                aria-modal="true"
                role="dialog"
              >
                <button
                  className="photo-guide-back"
                  type="button"
                  aria-label={photoGuideStep === 0 ? "Back to time clock" : "Previous photo tip"}
                  onClick={() =>
                    photoGuideStep === 0
                      ? closePhotoGuide()
                      : setPhotoGuideStep((step) => (step === null ? null : step - 1))
                  }
                >
                  <ChevronLeft size={30} />
                </button>
                <div className="photo-guide-content">
                  <p className="photo-guide-eyebrow">
                    PHOTO TIPS · STEP {photoGuideStep + 1} OF {PHOTO_GUIDE_STEPS.length}
                  </p>
                  <h1 id="photo-guide-title">
                    {photoGuideStep === 0 ? "Important!" : "Get a clear attendance photo"}
                  </h1>
                  <p className="photo-guide-intro">
                    {photoGuideStep === 0
                      ? "For a clear attendance photo, follow these tips:"
                      : "Follow each step before taking your attendance photo."}
                  </p>
                  <div className="photo-guide-examples">
                    {PHOTO_GUIDE_STEPS[photoGuideStep].examples.map((example) => {
                      const ExampleIcon = example.icon;
                      return (
                        <div
                          className={`photo-guide-example ${example.good ? "good" : "avoid"}`}
                          key={example.label}
                        >
                          <span className="photo-guide-example-icon">
                            <ExampleIcon size={38} strokeWidth={1.7} />
                          </span>
                          <span className="photo-guide-example-label">
                            {example.good ? <CircleCheck size={16} /> : <X size={16} />}
                            {example.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <h2>
                    Step {photoGuideStep + 1}: {PHOTO_GUIDE_STEPS[photoGuideStep].title}
                  </h2>
                  <p className="photo-guide-description">
                    {PHOTO_GUIDE_STEPS[photoGuideStep].description}
                  </p>
                </div>
                <div className="photo-guide-footer">
                  <div className="photo-guide-dots" aria-label={`Step ${photoGuideStep + 1} of 3`}>
                    {PHOTO_GUIDE_STEPS.map((step, index) => (
                      <span className={index === photoGuideStep ? "active" : ""} key={step.title} />
                    ))}
                  </div>
                  <button className="orange-button" type="button" onClick={advancePhotoGuide}>
                    {photoGuideStep === PHOTO_GUIDE_STEPS.length - 1
                      ? "Take attendance photo"
                      : "Next"}
                  </button>
                </div>
              </section>
            ) : (
              <div className="clock-face-overlay">
                <div className="face-modal">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Attendance photo preview" />
                  ) : (
                    <>
                      <h2>{signedIn ? "Attendance photo required" : "Sign in to clock in"}</h2>
                      <p>
                        {signedIn
                          ? "Take a clear photo for this attendance submission. Your location is verified before it is saved."
                          : "Your dashboard is public. Sign in only when you are ready to record attendance."}
                      </p>
                    </>
                  )}
                  {signedIn ? (
                    <button
                      className="orange-button"
                      type="button"
                      onClick={() =>
                        photoPreview ? photoRef.current?.click() : startPhotoCapture()
                      }
                    >
                      {photoPreview ? "Retake photo" : `${currentAction} photo`}
                    </button>
                  ) : (
                    <button className="orange-button" type="button" onClick={() => void signIn()}>
                      Sign in
                    </button>
                  )}
                  {photoPreview && signedIn && (
                    <button
                      className="submit-face-button"
                      type="button"
                      disabled={!photoAllowed || loading}
                      onClick={() => void submit()}
                    >
                      {loading ? "Submitting..." : `Submit ${currentAction}`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </main>
        </>
      )}

      {activeTab === "timesheets" && (
        <>
          <MobileHeader title="My Timesheets" />
          <main className="mobile-main timesheets-main">
            <div className="month-label">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => changeTimesheetMonth(-1)}
              >
                <ChevronLeft size={22} />
              </button>
              <strong>
                {timesheetDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
              </strong>
              <button type="button" aria-label="Next month" onClick={() => changeTimesheetMonth(1)}>
                <ChevronRight size={22} />
              </button>
            </div>
            <div className="timesheet-tabs">
              <button
                className={timesheetMode === "daily" ? "active" : ""}
                type="button"
                onClick={() => setTimesheetMode("daily")}
              >
                Daily
              </button>
              <button
                className={timesheetMode === "monthly" ? "active" : ""}
                type="button"
                onClick={() => setTimesheetMode("monthly")}
              >
                Monthly
              </button>
            </div>
            <div className="week-calendar">
              {Array.from({ length: 7 }, (_, index) => {
                const day = new Date(timesheetWeekStart);
                day.setDate(day.getDate() + index);
                return (
                  <span key={localDateKey(day)}>
                    {day.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 1)}
                  </span>
                );
              })}
              {Array.from({ length: 7 }, (_, index) => {
                const day = new Date(timesheetWeekStart);
                day.setDate(day.getDate() + index);
                const isSelected = localDateKey(day) === localDateKey(timesheetDate);
                return (
                  <button
                    className={isSelected ? "selected" : ""}
                    type="button"
                    key={localDateKey(day)}
                    aria-pressed={isSelected}
                    onClick={() => setTimesheetDate(day)}
                  >
                    {day.getDate()}
                  </button>
                );
              })}
            </div>
            <label className="timesheet-search">
              <Search size={38} />
              <input
                aria-label="Search attendance records"
                placeholder="Search attendance"
                value={employeeSearch}
                onChange={(event) => setEmployeeSearch(event.target.value)}
              />
            </label>
            <div className="employee-list">
              {!signedIn ? (
                <div className="empty-records">
                  Your timesheets are private. Sign in only when you are ready to record attendance.
                </div>
              ) : timesheetRows.length === 0 ? (
                <div className="empty-records">
                  No attendance records for this {timesheetMode === "daily" ? "day" : "month"}.
                </div>
              ) : (
                timesheetRows.map((record) => (
                  <article className="employee-row" key={record.id}>
                    <span className="employee-avatar">
                      <Clock3 size={28} />
                    </span>
                    <span className="employee-name">
                      <strong>
                        {record.event_type === "check_in" ? "Checked in" : "Checked out"}
                      </strong>
                      <small>{new Date(record.created_at).toLocaleString()}</small>
                    </span>
                    <b>{Math.round(record.distance_meters)} m</b>
                    <ChevronRight size={24} />
                  </article>
                ))
              )}
            </div>
          </main>
        </>
      )}

      {activeTab === "approvals" && (
        <>
          <MobileHeader title="Approvals" />
          <main className="mobile-main empty-pay-main">
            <div className="pay-empty">
              <div className="pay-illustration">
                <FileClock size={90} />
              </div>
              <h2>Approvals aren&apos;t configured</h2>
              <p>
                This app currently records location-verified attendance. Pay periods and approval
                workflows are not available.
              </p>
            </div>
          </main>
        </>
      )}

      {activeTab === "menu" && (
        <>
          <MobileHeader title="Menu" />
          <main className="mobile-main menu-main">
            <MenuSection title="Organization">
              <MenuRow
                icon={Building2}
                label={signedIn ? "Organization" : "Sign in to organization"}
                detail={
                  signedIn
                    ? email || "Organization details aren't configured"
                    : "Continue with Google"
                }
                onClick={() => void signIn()}
                disabled={signedIn}
              />
            </MenuSection>
            <MenuSection title="Kiosk">
              <MenuRow icon={Monitor} label="Kiosk mode" detail="Not configured" disabled />
            </MenuSection>
            <MenuSection title="Overview">
              <MenuRow icon={Home} label="Dashboard" onClick={() => setTab("home")} />
              <MenuRow icon={Timer} label="Time Clock" onClick={() => setTab("clock")} />
              <MenuRow
                icon={FileClock}
                label="My Timesheets"
                onClick={() => setTab("timesheets")}
              />
            </MenuSection>
            <MenuSection title="Settings">
              <MenuRow icon={MapPin} label="Office location" onClick={() => setTab("home")} />
              <MenuRow
                icon={Folder}
                label="Projects"
                detail="Project tracking isn't configured"
                disabled
              />
              <MenuRow
                icon={CalendarDays}
                label="Schedules"
                detail="Scheduling isn't configured"
                disabled
              />
            </MenuSection>
            <MenuSection title="Account">
              {signedIn ? (
                <>
                  <MenuRow
                    icon={UserRound}
                    label="Signed in"
                    detail={email || "Account profile"}
                    disabled
                  />
                  <MenuRow icon={LogOut} label="Sign out" onClick={() => void signOut()} />
                </>
              ) : (
                <MenuRow
                  icon={LogIn}
                  label="Sign in"
                  detail="Required only for private attendance actions"
                  onClick={() => void signIn()}
                />
              )}
            </MenuSection>
            <MenuSection title="Help">
              <MenuRow icon={CircleHelp} label="Help center" detail="Not configured" disabled />
            </MenuSection>
            <section className="menu-section menu-status">
              <p>
                {online ? <CircleCheck size={20} /> : <WifiOff size={20} />}
                {online ? "Online" : "Offline"} · Browsing is public; sign-in is only needed for
                private attendance actions.
              </p>
            </section>
          </main>
        </>
      )}

      <BottomNav activeTab={activeTab} onTab={setTab} />
    </div>
  );
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
