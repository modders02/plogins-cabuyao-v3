import { createFileRoute } from "@tanstack/react-router";
import {
  BriefcaseBusiness,
  Camera,
  Check,
  ChevronRight,
  CircleUserRound,
  CircleCheck,
  CalendarDays,
  Clock3,
  ClipboardCheck,
  FileClock,
  Folder,
  HelpCircle,
  Home,
  Info,
  Loader2,
  LockKeyhole,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  Network,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tag,
  Timer,
  Upload,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import AttendanceMap from "@/components/attendance-map";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { getAttendance, savePin, submitAttendance } from "@/lib/attendance.functions";
import { locationProblem, nextEvent } from "@/lib/attendance";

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

  function MobileHeader({
    title,
    extra,
    signedIn,
    email,
    onSignIn,
    onSignOut,
  }: {
    title: string;
    extra?: ReactNode;
    signedIn?: boolean;
    email?: string;
    onSignIn?: () => void;
    onSignOut?: () => void;
  }) {
    return (
      <header className={`mobile-header ${title ? "" : "compact-header"}`}>
        {title && <h1>{title}</h1>}
        {extra && (
          <button className="header-extra" type="button" aria-label="Open options">
            {extra}
          </button>
        )}
        {!extra && signedIn !== undefined && title && (
          <button
            className="organization-badge"
            type="button"
            onClick={signedIn ? onSignOut : onSignIn}
            aria-label={signedIn ? `Sign out ${email}` : "Sign in"}
          >
            <span>R</span>
            <i />
          </button>
        )}
      </header>
    );
  }

  function CardHeader({ title }: { title: string }) {
    return (
      <div className="card-header">
        <h2>{title}</h2>
        <ChevronRight size={24} />
      </div>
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

  function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhoto(file);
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

  const menuItems = [
    { icon: CircleUserRound, label: "Members", section: "settings" },
    { icon: Users, label: "Groups", section: "settings" },
    { icon: Clock3, label: "Time Tracking", section: "settings" },
    { icon: Network, label: "Organization", section: "settings" },
    { icon: Sun, label: "Work Schedules", section: "settings" },
    { icon: MapPin, label: "Locations", section: "settings" },
    { icon: Tag, label: "Activities", section: "settings" },
    { icon: Folder, label: "Projects", section: "settings" },
    { icon: BriefcaseBusiness, label: "Clients", section: "settings" },
  ];

  function setTab(tab: typeof activeTab) {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
          <MobileHeader
            title="Dashboard"
            signedIn={signedIn}
            email={email}
            onSignIn={() => void signIn()}
            onSignOut={() => void signOut()}
          />
          <main className="mobile-main dashboard-main">
            <button className="filter-row" type="button">
              <span>
                <small>DATE RANGE</small>
                <strong>Week</strong>
              </span>
              <span>
                <small>VIEW</small>
                <strong>Organization</strong>
              </span>
              <ChevronRight className="filter-chevron" size={28} />
            </button>

            <button className="ai-card" type="button">
              <span className="ai-icon">
                <Sparkles size={25} />
              </span>
              <strong>Ask Jibble AI</strong>
              <ChevronRight size={25} />
            </button>

            <section className="mobile-card invitations-card">
              <div className="invitation-copy">
                <h2>6 pending invitations</h2>
                <p>
                  View the list of members who haven&apos;t joined. Resend or revoke their
                  invitations.
                </p>
              </div>
              <div className="paper-plane paper-orange" />
              <div className="paper-plane paper-green" />
              <div className="paper-plane paper-blue" />
              <button type="button" className="orange-button">
                View
              </button>
            </section>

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
                  <small>Today&apos;s schedule</small>
                  <strong>{pin ? "Office schedule" : "Rest day"}</strong>
                </div>
                <ChevronRight size={24} />
              </div>
            </button>

            <section className="mobile-card">
              <CardHeader title="Who's In/Out" />
              <div className="inout-grid">
                <div>
                  <strong>{signedIn ? "6" : "—"}</strong>
                  <span>IN</span>
                </div>
                <div>
                  <strong>{signedIn ? "0" : "—"}</strong>
                  <span>BREAK</span>
                </div>
                <div>
                  <strong>{signedIn ? String(records.length + 149) : "—"}</strong>
                  <span>OUT</span>
                </div>
              </div>
            </section>

            <section className="mobile-card">
              <CardHeader title="Tracked hours" />
              <div className="tracked-total">
                <strong>588h 55m</strong>
                <span>-</span>
                <span>-</span>
                <small>WORKED</small>
                <small>BREAKS</small>
                <small>OVERTIME</small>
              </div>
              <div className="hours-chart">
                {[
                  ["M", "92h 06m", 76],
                  ["T", "96h 00m", 82],
                  ["W", "96h 00m", 82],
                  ["T", "96h 00m", 82],
                  ["F", "96h 00m", 82],
                  ["S", "112h 49m", 96],
                ].map(([day, value, width]) => (
                  <div className="hours-row" key={String(day)}>
                    <span className="axis-label">{day}</span>
                    <span className="hours-bar" style={{ width: `${width}%` }} />
                    <small>{value}</small>
                  </div>
                ))}
              </div>
            </section>

            <section className="mobile-card legend-card">
              <div className="chart-legend">
                <span>
                  <i className="green" />
                  Worked
                  <br />
                  hours
                </span>
                <span>
                  <i className="orange" />
                  Breaks
                </span>
                <span>
                  <i className="pink" />
                  Overtime
                  <br />
                  hours
                </span>
              </div>
              <p>Does not include manually entered payroll hours</p>
            </section>

            <section className="mobile-card ring-card">
              <CardHeader title="Activities" />
              <div className="activity-ring">
                <div>
                  <strong>{signedIn ? "588h 56m" : "—"}</strong>
                  <span>clocked</span>
                </div>
              </div>
            </section>

            <section className="mobile-card ring-card projects-card">
              <CardHeader title="Projects" />
              <div className="activity-ring">
                <div>
                  <strong>{signedIn ? "588h 56m" : "—"}</strong>
                  <span>clocked</span>
                </div>
              </div>
            </section>

            <section className="mobile-card holidays-card">
              <CardHeader title="Upcoming Holidays" />
              <Holiday month="DEC" day="30" name="Rizal Day" />
              <Holiday month="DEC" day="31" name="New Year's Eve" />
            </section>
          </main>
        </>
      )}

      {activeTab === "clock" && (
        <>
          <MobileHeader
            title=""
            signedIn={signedIn}
            email={email}
            onSignIn={() => void signIn()}
            onSignOut={() => void signOut()}
          />
          <main className="mobile-main clock-main">
            <section className="clock-status-card">
              <div className="clock-status-row">
                <Clock3 size={38} />
                <strong>{timeText}</strong>
                <span>{shortTime}</span>
                {signedIn ? (
                  <button type="button" onClick={() => void signOut()}>
                    <LogOut size={34} />
                  </button>
                ) : (
                  <button type="button" onClick={() => void signIn()}>
                    <LogIn size={34} />
                  </button>
                )}
              </div>
              <button className="location-status" type="button" onClick={refreshLocation}>
                <MapPin size={38} />
                <div>
                  <strong>
                    {position && !locationProblemText
                      ? "AUTHORIZED LOCATION"
                      : "UNAUTHORISED LOCATION"}
                  </strong>
                  <span>{pin?.name ?? "Cabuyao City Hall"}</span>
                </div>
                <i>!</i>
                <ChevronRight size={24} />
              </button>
            </section>
            <div className="clock-face-overlay">
              <div className="face-modal">
                {photoPreview ? (
                  <img src={photoPreview} alt="Face photo preview" />
                ) : (
                  <>
                    <h2>{signedIn ? "Missing face data" : "Sign in required"}</h2>
                    <p>
                      {signedIn
                        ? "You are required to clock in and out with facial recognition. Take a selfie as your face data now to continue."
                        : "Sign in to verify your location and clock in or out."}
                    </p>
                  </>
                )}
                {signedIn ? (
                  <label className="orange-button photo-button">
                    {photoPreview ? currentAction : "Take photo"}
                    <input
                      ref={photoRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="user"
                      onChange={(event) => choosePhoto(event.target.files?.[0])}
                    />
                  </label>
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
          </main>
        </>
      )}

      {activeTab === "timesheets" && (
        <>
          <MobileHeader title="Organization Timesheets" extra={<CalendarDays size={30} />} />
          <main className="mobile-main timesheets-main">
            <div className="month-label">
              <strong>December</strong>
              <ChevronRight className="down" size={24} />
            </div>
            <div className="timesheet-tabs">
              <button className="active" type="button">
                Daily
              </button>
              <button type="button">Monthly</button>
            </div>
            <div className="week-calendar">
              {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
                <span key={`${day}-${index}`}>{day}</span>
              ))}
              {[21, 22, 23, 24, 25, 26, 27].map((day) => (
                <button className={day === 26 ? "selected" : ""} type="button" key={day}>
                  {day}
                </button>
              ))}
            </div>
            <label className="timesheet-search">
              <Search size={38} />
              <input aria-label="Search employees" placeholder="Search" />
            </label>
            <div className="employee-list">
              {[
                "ABALLE, YMMANUELLE LOUISE ...",
                "ABRO, OMAR D.",
                "ACAY, CZARRINA PAULYN P.",
                "ADAYA, ASHLEY NICOLE V.",
                "ADRIENNE YOSEF D. PERALTA",
                "ALCAIDE, ALYSSA A.",
              ].map((name) => (
                <button type="button" className="employee-row" key={name}>
                  <span className="employee-avatar">A</span>
                  <span className="employee-name">
                    <strong>{name}</strong>
                    <small>Rest Day</small>
                  </span>
                  <b>0h 00m</b>
                  <ChevronRight size={24} />
                </button>
              ))}
            </div>
          </main>
        </>
      )}

      {activeTab === "approvals" && (
        <>
          <MobileHeader title="Team Pay Periods" extra={<SlidersHorizontal size={34} />} />
          <main className="mobile-main empty-pay-main">
            <div className="pay-empty">
              <div className="pay-illustration">
                <FileClock size={90} />
                <i>
                  <Check size={32} />
                </i>
              </div>
              <h2>No pay periods set up yet</h2>
              <p>Set up pay periods to enable approval workflows for timesheets.</p>
              <button type="button" className="orange-button">
                Set Up Pay Periods
              </button>
            </div>
          </main>
        </>
      )}

      {activeTab === "menu" && (
        <>
          <MobileHeader title="Menu" />
          <main className="mobile-main menu-main">
            <section className="menu-section">
              <h2>Organization</h2>
              <button type="button" className="organization-row">
                <span>R</span>
                <strong>Retail Plaza and City Hall</strong>
                <ChevronRight size={28} />
              </button>
            </section>
            <section className="menu-section kiosk-section">
              <h2>Kiosk</h2>
              <button type="button" className="menu-row">
                <span className="kiosk-icon">
                  <RefreshCw size={34} />
                </span>
                <strong>Switch to Kiosk</strong>
                <ChevronRight size={28} />
              </button>
            </section>
            <section className="menu-section">
              <h2>Overview</h2>
              {[
                [BriefcaseBusiness, "Time off"],
                [ClipboardCheck, "Reports"],
                [Sparkles, "Jibble AI"],
              ].map(([Icon, label]) => {
                const MenuIcon = Icon as typeof BriefcaseBusiness;
                return (
                  <button type="button" className="menu-row" key={String(label)}>
                    <MenuIcon size={38} />
                    <strong>{String(label)}</strong>
                    <ChevronRight size={28} />
                  </button>
                );
              })}
            </section>
            <section className="menu-section">
              <h2>Settings</h2>
              {menuItems.slice(0, 8).map((item) => (
                <button type="button" className="menu-row" key={item.label}>
                  <item.icon size={38} />
                  <strong>{item.label}</strong>
                  <ChevronRight size={28} />
                </button>
              ))}
            </section>
            <section className="menu-section">
              <h2>Account</h2>
              <button type="button" className="menu-row">
                <CircleUserRound size={38} />
                <strong>Personal Settings</strong>
                <ChevronRight size={28} />
              </button>
            </section>
            <section className="menu-section">
              <h2>Help</h2>
              <button type="button" className="menu-row">
                <HelpCircle size={38} />
                <strong>Support</strong>
                <ChevronRight size={28} />
              </button>
            </section>
          </main>
        </>
      )}

      <BottomNav activeTab={activeTab} onTab={setTab} />
    </div>
  );
}
