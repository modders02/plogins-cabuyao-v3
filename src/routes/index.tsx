import { createFileRoute } from "@tanstack/react-router";
import {
  Camera,
  Check,
  CircleCheck,
  Clock3,
  Info,
  Loader2,
  LockKeyhole,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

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

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="wordmark">
          roll<span>call</span>
        </div>
        <div className="workspace-label">ATTENDANCE</div>
        <button className="nav-item selected" type="button">
          <Clock3 size={15} /> Dashboard
        </button>
        <div className="sidebar-bottom">
          <div className="private-note">
            <LockKeyhole size={17} />
            <strong>Private by default</strong>
            <p>Location and attendance information stay protected.</p>
          </div>
          <div className="sidebar-account">
            <div className="avatar">{signedIn ? email.slice(0, 1).toUpperCase() : "?"}</div>
            <div>
              <strong>{signedIn ? "Signed in" : "Guest"}</strong>
              <small>{signedIn ? email : "Sign in required"}</small>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <strong>Plogins Cabuyao</strong>
            <span className="slash">/</span>Dashboard
          </div>
          <div className="topbar-actions">
            <span className={`connection ${online ? "" : "offline"}`}>
              {online ? <Wifi size={13} /> : <WifiOff size={13} />}
              {online ? "Online" : "Offline"}
            </span>
            {sessionReady &&
              (signedIn ? (
                <button className="text-button" type="button" onClick={() => void signOut()}>
                  <LogOut size={13} /> Sign out
                </button>
              ) : (
                <button className="text-button" type="button" onClick={() => void signIn()}>
                  <LogIn size={13} /> Sign in
                </button>
              ))}
          </div>
        </header>

        <main>
          {notice && (
            <div className="notice" role="status">
              {notice}
              {!signedIn && (
                <button type="button" onClick={() => void signIn()}>
                  Sign in
                </button>
              )}
            </div>
          )}

          <div className="page-heading">
            <div>
              <div className="eyebrow">ATTENDANCE</div>
              <h1>Good to see you.</h1>
              <p>Record your attendance at the authorized office location.</p>
            </div>
            <div className="secure-label">
              <ShieldCheck size={14} /> Location-secured
            </div>
          </div>

          <section className="summary-grid" aria-label="Attendance summary">
            <article className="summary-card">
              <div className="summary-icon">
                <Clock3 size={19} />
              </div>
              <div>
                <small>Next action</small>
                <strong>{signedIn ? currentAction : "Sign in"}</strong>
                <span>{signedIn ? "Use your current location" : "Authentication required"}</span>
              </div>
            </article>
            <article className="summary-card">
              <div className="summary-icon">
                <MapPin size={19} />
              </div>
              <div>
                <small>Attendance area</small>
                <strong>
                  {pin ? "50" : "—"} <em>{pin ? "metres" : ""}</em>
                </strong>
                <span>{pin ? pin.name : "Waiting for office setup"}</span>
              </div>
            </article>
            <article className="summary-card">
              <div className="summary-icon">
                <CircleCheck size={19} />
              </div>
              <div>
                <small>Recent records</small>
                <strong>{signedIn ? records.length : "—"}</strong>
                <span>{signedIn ? "Recorded submissions" : "Sign in to view"}</span>
              </div>
            </article>
          </section>

          <div className="content-grid">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Office location</h2>
                  <p>{pin ? pin.name : "No office pin configured"}</p>
                </div>
                <span className="pill">{pin ? "50 m radius" : "Setup required"}</span>
              </div>
              <div className="map-container">
                {pin || position ? (
                  <AttendanceMap
                    pin={editingPin ? pendingPin : pin}
                    position={position}
                    editable={editingPin && isAdmin}
                    onPin={handleMapPin}
                  />
                ) : (
                  <div className="map-loading">Location map appears after setup</div>
                )}
                {pin && (
                  <>
                    <div className="map-empty" style={{ display: "none" }}>
                      <MapPin size={18} />
                    </div>
                    <div className="map-legend">
                      <span className="dot office-dot" /> Office
                      {position && (
                        <>
                          <span className="dot you-dot" /> You
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
              <div className="location-details">
                <div className="office-badge">
                  <MapPin size={17} />
                </div>
                <div>
                  <strong>{pin ? pin.name : "Office pin not set"}</strong>
                  <small>
                    {pin
                      ? "Authorized attendance area"
                      : "An administrator must configure the office pin"}
                  </small>
                </div>
                {isAdmin && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => setEditingPin((value) => !value)}
                  >
                    {editingPin ? "Cancel" : "Edit pin"}
                  </button>
                )}
              </div>
              {editingPin && (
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
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => setEditingPin(false)}
                    >
                      Cancel
                    </button>
                    <button
                      className="primary-button"
                      type="button"
                      onClick={() => void saveOfficePin()}
                      disabled={loading}
                    >
                      Save office pin
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="panel checkin-panel">
              <div className="panel-heading">
                <div>
                  <h2>{currentAction}</h2>
                  <p>Verify your location, then attach a photo</p>
                </div>
                <span className="pill">{signedIn ? "Verified submission" : "Sign in"}</span>
              </div>

              <div className="step">
                <span className="step-number">1</span>
                <div>
                  <h3>Verify your location</h3>
                  <p>Use high-accuracy GPS within the office area.</p>
                </div>
              </div>
              <button
                className="gps-button"
                type="button"
                onClick={refreshLocation}
                disabled={!signedIn}
              >
                <Navigation size={15} />
                {position ? "Refresh location" : "Use current location"}
                {position ? <Check size={14} /> : <RefreshCw size={14} />}
              </button>
              <div className={`gps-state ${position && !locationProblemText ? "good" : ""}`}>
                {position && !locationProblemText ? <CircleCheck size={12} /> : <Info size={12} />}
                {signedIn ? gpsStatus : "Sign in to use location verification"}
              </div>

              <div className="photo-step">
                <div className="step">
                  <span className="step-number">2</span>
                  <div>
                    <h3>Attach a photo</h3>
                    <p>JPG, PNG or WebP, up to 8 MB.</p>
                  </div>
                </div>
                <label className={`photo-drop ${photoAllowed ? "" : "locked"}`}>
                  <input
                    ref={photoRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={!photoAllowed}
                    onChange={(event) => choosePhoto(event.target.files?.[0])}
                  />
                  {photoPreview ? (
                    <img src={photoPreview} alt="Attendance photo preview" />
                  ) : (
                    <>
                      <div className="camera-circle">
                        <Camera size={19} />
                      </div>
                      <strong>
                        {signedIn ? "Upload attendance photo" : "Sign in to continue"}
                      </strong>
                      <span>
                        {photoAllowed
                          ? "Tap to choose a photo"
                          : "Available inside the office area"}
                      </span>
                    </>
                  )}
                </label>
                {photo && (
                  <button
                    className="text-button remove-photo"
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      if (photoRef.current) photoRef.current.value = "";
                    }}
                  >
                    Remove photo
                  </button>
                )}
                <button
                  className="primary-button submit-button"
                  type="button"
                  disabled={!signedIn || !photoAllowed || !photo || loading}
                  onClick={() => void submit()}
                >
                  {loading ? <Loader2 className="spin" size={15} /> : <Upload size={15} />}
                  {loading ? "Submitting..." : currentAction}
                  {!loading && <Check size={14} />}
                </button>
                <div className="photo-privacy">
                  <LockKeyhole size={10} /> Photo access is restricted
                </div>
              </div>
            </section>
          </div>

          <section className="panel activity-panel">
            <div className="panel-heading">
              <div>
                <h2>Recent activity</h2>
                <p>Your latest attendance records</p>
              </div>
              {signedIn && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() => void refreshAttendance()}
                >
                  <RefreshCw size={12} /> Refresh
                </button>
              )}
            </div>
            {!signedIn ? (
              <div className="activity-empty">
                <div className="empty-icon">
                  <LockKeyhole size={20} />
                </div>
                <strong>Sign in to view activity</strong>
                <p>Your attendance history is private.</p>
              </div>
            ) : records.length === 0 ? (
              <div className="activity-empty">
                <div className="empty-icon">
                  <Clock3 size={20} />
                </div>
                <strong>No attendance records</strong>
                <p>Your check-ins and check-outs will appear here.</p>
              </div>
            ) : (
              records.map((record) => (
                <div className="activity-row" key={record.id}>
                  <div className="activity-check">
                    <Check size={14} />
                  </div>
                  <div>
                    <strong>
                      {record.event_type === "check_in" ? "Checked in" : "Checked out"}
                    </strong>
                    <small>{new Date(record.created_at).toLocaleString()}</small>
                  </div>
                  <span className="activity-distance">
                    {Math.round(record.distance_meters)} m away
                  </span>
                </div>
              ))
            )}
          </section>

          <footer>
            <span>Plogins Cabuyao / Attendance workspace</span>
            <span>
              <ShieldCheck size={10} /> Location protected
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
