import { createFileRoute, ClientOnly, useHydrated } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, useCallback, useEffect } from 'react';
import { ArrowRight, Camera, Check, CheckCircle2, Clock3, Crosshair, HelpCircle, LayoutDashboard, LoaderCircle, LogOut, MapPin, ShieldCheck, Wifi, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { lovable } from '@/integrations/lovable';
import { getAttendance, savePin, submitAttendance } from '@/lib/attendance.functions';
import { distanceMeters, locationProblem, nextEvent, type Coordinates, type LocationFix } from '@/lib/attendance';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
const AttendanceMap = lazy(() => import('@/components/attendance-map'));
export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Rollcall — Location-verified attendance' }, { name: 'description', content: 'Check in with a photo within 50 metres of your authorized location.' }, { property: 'og:title', content: 'Rollcall — Attendance, in the right place' }, { property: 'og:description', content: 'Simple, private, location-verified attendance.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Attendance,
});
function getLocation(): Promise<LocationFix> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This device does not support location services.'));
    navigator.geolocation.getCurrentPosition((p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, timestamp: p.timestamp }), () => reject(new Error('Location unavailable. Allow location access in your browser and try again.')), { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  });
}
function Attendance() {
  const hydrated = useHydrated();
  const cache = useQueryClient();
  const fetchAttendance = useServerFn(getAttendance);
  const saveOffice = useServerFn(savePin);
  const submit = useServerFn(submitAttendance);
  const identity = useQuery({ queryKey: ['identity'], enabled: hydrated, queryFn: async () => { const { data } = await supabase.auth.getUser(); return data.user; }, retry: false });
  const user = identity.data;
  const attendance = useQuery({ queryKey: ['attendance', user?.id], enabled: !!user, queryFn: () => fetchAttendance(), retry: false });
  const pin = attendance.data?.pin ?? null;
  const records = attendance.data?.records ?? [];
  const isAdmin = attendance.data?.isAdmin ?? false;
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [online, setOnline] = useState(true);
  const [busyGPS, setBusyGPS] = useState(false);
  const [message, setMessage] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Coordinates | null>(null);
  const [officeName, setOfficeName] = useState('Office');
  const [now, setNow] = useState(0);
  useEffect(() => { const update = () => setOnline(navigator.onLine); update(); window.addEventListener('online', update); window.addEventListener('offline', update); return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); }; }, []);
  useEffect(() => { if (!photo) { setPreview(''); return; } const url = URL.createObjectURL(photo); setPreview(url); return () => URL.revokeObjectURL(url); }, [photo]);
  useEffect(() => { if (!fix) return; const remaining = Math.max(0, 30001 - (Date.now() - fix.timestamp)); const timer = window.setTimeout(() => setNow(Date.now()), remaining); return () => clearTimeout(timer); }, [fix]);
  useEffect(() => { setFix(null); setPhoto(null); setEditing(false); setDraft(null); }, [user?.id]);
  const onMapPin = useCallback((p: Coordinates) => setDraft(p), []);
  const problem = fix && pin ? locationProblem(fix, pin, now) : 'Refresh your location to verify your distance.';
  const eligible = !!user && !!pin && !!fix && !problem && online;
  const distance = fix && pin ? distanceMeters(fix, pin) : null;
  const event = nextEvent(records[0]?.event_type ?? null);
  const pinMutation = useMutation({ mutationFn: saveOffice, onSuccess: () => { setEditing(false); setDraft(null); setMessage('Office pin saved. The attendance radius is 50 metres.'); setFix(null); void cache.invalidateQueries({ queryKey: ['attendance'] }); }, onError: (e) => setMessage(e.message) });
  const attendanceMutation = useMutation({ mutationFn: async () => {
    if (!navigator.onLine) throw new Error('You must be online to submit attendance.');
    if (!photo || !pin) throw new Error('Choose a photo and verify your location first.');
    const fresh = await getLocation(); setFix(fresh); setNow(Date.now());
    const issue = locationProblem(fresh, pin, Date.now()); if (issue) throw new Error(issue);
    const data = new FormData(); data.set('photo', photo); data.set('event', event);
    Object.entries(fresh).forEach(([key,value]) => data.set(key,String(value)));
    return submit({ data });
  }, onSuccess: () => { setPhoto(null); setMessage(event === 'check_in' ? 'You’re checked in. Your photo and attendance are saved.' : 'You’re checked out. Your photo and attendance are saved.'); void cache.invalidateQueries({ queryKey: ['attendance'] }); }, onError: (e) => setMessage(e.message) });
  const loginMutation = useMutation({ mutationFn: async (provider: 'google' | 'lovable') => { const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin }); if (result.error) throw result.error; }, onError: (e) => setMessage(e.message) });
  async function refreshGPS() { setBusyGPS(true); setMessage(''); try { const p = await getLocation(); setFix(p); setNow(Date.now()); } catch (e) { setFix(null); setMessage(e instanceof Error ? e.message : 'Could not get your location.'); } finally { setBusyGPS(false); } }
  async function logout() { await cache.cancelQueries(); cache.clear(); await supabase.auth.signOut(); setFix(null); setPhoto(null); }
  async function viewPhoto(path: string) { const { data, error } = await supabase.storage.from('attendance-photos').createSignedUrl(path,60); if (error) { setMessage('Could not open this photo.'); return; } if (data) window.open(data.signedUrl,'_blank','noopener,noreferrer'); }
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="wordmark" href="#top">rollcall<span>.</span></a><div className="workspace-label">YOUR WORKSPACE</div>
      <a className="nav-item selected" href="#top"><LayoutDashboard size={18} /> Attendance</a>
      <a className="nav-item" href="#recent"><Clock3 size={18} /> My activity</a>
      {isAdmin && <button className="nav-item" onClick={() => { setEditing(true); setOfficeName(pin?.name ?? 'Office'); }}><MapPin size={18} /> Office location</button>}
      <div className="sidebar-bottom"><div className="private-note"><ShieldCheck size={22} /><strong>In the right place.</strong><p>Your attendance is verified by location and kept private.</p></div><button className="nav-item" onClick={() => setHelpOpen(true)}><HelpCircle size={18} /> How it works</button><div className="sidebar-account"><div className="avatar">{user?.email?.charAt(0).toUpperCase() ?? 'G'}</div><div><strong>{user ? 'Your account' : 'Guest account'}</strong><small>{isAdmin ? 'Designated administrator' : user ? 'Student' : 'Sign in to get started'}</small></div></div></div>
    </aside>
    <div className="main-area" id="top"><header className="topbar"><span>Workspace <span className="slash">/</span> <strong>Attendance</strong></span><div className="topbar-actions"><span className={online ? 'connection' : 'connection offline'}><Wifi size={14} /> {online ? 'Online' : 'Offline'}</span>{hydrated && (user ? <button className="text-button" onClick={() => void logout()}><LogOut size={15} /> Sign out</button> : <button className="text-button" onClick={() => setAuthOpen(true)}>Sign in <ArrowRight size={15} /></button>)}</div></header>
    <main><div className="page-heading"><div><div className="eyebrow">A LITTLE CHECK-IN. A GOOD START.</div><h1>Your attendance</h1><p>Show up, check in, and get on with your day.</p></div><div className="secure-label"><ShieldCheck size={16} /> Location verified</div></div>
    <div className="summary-grid"><div className="summary-card"><div className="summary-icon"><CheckCircle2 size={21} /></div><div><small>Current status</small><strong>{!user ? 'Not signed in' : records[0]?.event_type === 'check_in' ? 'Checked in' : 'Checked out'}</strong><span>{!user ? 'Your day starts here' : 'Based on your latest attendance'}</span></div></div><div className="summary-card"><div className="summary-icon"><MapPin size={21} /></div><div><small>Distance from office</small><strong>{distance === null ? '—' : `${Math.round(distance)} m`}</strong><span>{distance === null ? 'Waiting for your location' : problem ? 'Location needs verification' : 'Inside the attendance area'}</span></div></div><div className="summary-card"><div className="summary-icon"><ShieldCheck size={21} /></div><div><small>Allowed radius</small><strong>50 <em>metres</em></strong><span>Set by your administrator</span></div></div></div>
    {message && <div className="notice" role="status">{message}</div>}{attendance.isError && <div className="notice" role="alert">{attendance.error.message} <button onClick={() => void attendance.refetch()}>Try again</button></div>}
    <div className="content-grid"><section className="panel location-panel"><div className="panel-heading"><div><h2>Office location</h2><p>{editing ? 'Click the map to choose the authorized location.' : 'Your check-in starts within this area.'}</p></div><span className="pill">50 m radius</span></div>
    <div className="map-container"><ClientOnly fallback={<div className="map-loading">Loading map…</div>}><Suspense fallback={<div className="map-loading">Loading map…</div>}><AttendanceMap pin={draft ?? pin} position={fix} editable={editing} onPin={onMapPin} /></Suspense></ClientOnly>{!pin && !draft && <div className="map-empty"><MapPin size={20} /><strong>No office pin set yet</strong><span>{isAdmin ? 'Set your office location to get started.' : 'Your administrator will set the location.'}</span></div>}<div className="map-legend"><span className="dot office-dot" /> Office <span className="dot you-dot" /> You</div></div>
    <div className="location-details"><div className="office-badge"><MapPin size={19} /></div><div><strong>{pin?.name ?? 'Awaiting office setup'}</strong><small>{pin ? `${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}` : 'Only designated admins can place the pin'}</small></div>{isAdmin && !editing && <button className="text-button" onClick={() => { setEditing(true); setOfficeName(pin?.name ?? 'Office'); }}>{pin ? 'Edit pin' : 'Set pin'} <ArrowRight size={14} /></button>}</div>
    {editing && isAdmin && <div className="pin-editor"><label>Office name<input value={officeName} onChange={(e) => setOfficeName(e.target.value)} maxLength={100} /></label><div className="coordinate-fields"><label>Latitude<input type="number" step="any" value={draft?.latitude ?? ''} onChange={(e) => setDraft({ latitude: Number(e.target.value), longitude: draft?.longitude ?? 0 })} /></label><label>Longitude<input type="number" step="any" value={draft?.longitude ?? ''} onChange={(e) => setDraft({ latitude: draft?.latitude ?? 0, longitude: Number(e.target.value) })} /></label></div><div className="editor-actions"><button className="secondary-button" onClick={() => { setEditing(false); setDraft(null); }}>Cancel</button><button className="secondary-button" onClick={async () => { try { setDraft(await getLocation()); } catch { setMessage('Allow location access to use your current position.'); } }}>Use my location</button><button className="primary-button" disabled={!draft || !officeName.trim() || pinMutation.isPending} onClick={() => draft && pinMutation.mutate({ data: { ...draft, name: officeName } })}>{pinMutation.isPending ? 'Saving…' : 'Save pin'}</button></div></div>}
    <div className="location-tip"><ShieldCheck size={17} /><span>Your location is checked again when you submit.</span></div></section>
    <section className="panel checkin-panel"><div className="panel-heading"><div><h2>Make it official</h2><p>A photo. A location. You’re all set.</p></div><Camera size={22} className="muted-icon" /></div><div className="step"><span className="step-number">1</span><div><h3>Verify your location</h3><p>Allow GPS access to confirm you’re nearby.</p></div></div><button className="gps-button" onClick={() => void refreshGPS()} disabled={busyGPS || !online}>{busyGPS ? <LoaderCircle size={17} className="spin" /> : <Crosshair size={17} />}{busyGPS ? 'Finding your location…' : 'Refresh my location'}<ArrowRight size={16} /></button><div className={eligible ? 'gps-state good' : 'gps-state'}>{eligible ? <CheckCircle2 size={15} /> : <Clock3 size={15} />}<span>{!online ? 'Connect to the internet to continue' : !user ? 'Sign in to verify attendance' : !pin ? 'Waiting for the office pin' : !fix ? 'Location not verified yet' : problem ?? `You’re within range · ±${Math.round(fix.accuracy)} m accuracy`}</span></div><div className="step photo-step"><span className="step-number">2</span><div><h3>Add your attendance photo</h3><p>A clear photo for your attendance record.</p></div></div><label className={eligible ? 'photo-drop' : 'photo-drop locked'}>{preview ? <img src={preview} alt="Your attendance photo preview" /> : <><span className="camera-circle"><Camera size={23} /></span><strong>{eligible ? 'Choose or take a photo' : 'Your photo goes here'}</strong><span>{eligible ? 'JPG, PNG or WebP · Up to 8 MB' : 'Verify your location to unlock photo upload'}</span></>}<input aria-label="Attendance photo" type="file" accept="image/jpeg,image/png,image/webp" capture="user" disabled={!eligible || attendanceMutation.isPending} onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 8 * 1024 * 1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) { setMessage('Choose a JPG, PNG or WebP photo under 8 MB.'); return; } setPhoto(file); setMessage(''); }} /></label>{photo && <button className="text-button remove-photo" onClick={() => setPhoto(null)}><XCircle size={14} /> Remove photo</button>}<button className="primary-button submit-button" disabled={attendanceMutation.isPending || (!!user && (!eligible || !photo || attendance.isFetching))} onClick={() => user ? attendanceMutation.mutate() : setAuthOpen(true)}>{attendanceMutation.isPending ? <LoaderCircle size={18} className="spin" /> : <Check size={18} />}{!user ? 'Sign in to check in' : attendanceMutation.isPending ? 'Verifying & saving…' : event === 'check_in' ? 'Check in' : 'Check out'}<ArrowRight size={17} /></button><p className="photo-privacy"><ShieldCheck size={13} /> Your photo is private and securely stored.</p></section></div>
    <section className="panel activity-panel" id="recent"><div className="panel-heading"><div><h2>Recent activity</h2><p>Your latest 20 check-ins and check-outs, in one place.</p></div><span className="pill">{records.length} records</span></div>{attendance.isLoading ? <div className="activity-empty">Loading your attendance…</div> : records.length ? <div className="activity-list">{records.map((r) => <div className="activity-row" key={r.id}><span className="activity-check"><Check size={17} /></span><div><strong>{r.event_type === 'check_in' ? 'Checked in' : 'Checked out'}</strong><small>{new Date(r.created_at).toLocaleString()}</small></div><span className="activity-distance">{Math.round(r.distance_meters)} m from office</span><button className="text-button" onClick={() => void viewPhoto(r.photo_path)}>View photo <ArrowRight size={14} /></button></div>)}</div> : <div className="activity-empty"><span className="empty-icon"><Clock3 size={25} /></span><strong>A fresh start</strong><p>{user ? 'Your first check-in will appear here.' : 'Sign in and make your first check-in to start your activity.'}</p></div>}</section><footer><span>Small check-ins. Real accountability.</span><span><ShieldCheck size={13} /> Private by design</span></footer></main></div>
    <Dialog open={authOpen && !user} onOpenChange={setAuthOpen}><DialogContent><DialogTitle>Welcome to Rollcall</DialogTitle><DialogDescription>Sign in to save your attendance. Designated administrators can also manage the office pin.</DialogDescription><button className="primary-button" disabled={loginMutation.isPending} onClick={() => loginMutation.mutate('google')}>Continue with Google <ArrowRight size={17} /></button><button className="secondary-button" disabled={loginMutation.isPending} onClick={() => loginMutation.mutate('lovable')}>Continue with Lovable</button>{loginMutation.error && <p role="alert">{loginMutation.error.message}</p>}</DialogContent></Dialog>
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}><DialogContent><DialogTitle>Attendance, in the right place</DialogTitle><DialogDescription>Sign in, allow location access, and move within 50 metres of the office pin. Then select a photo and check in or out. You must be online. Only designated admins can move the pin.</DialogDescription><p className="help-copy">Device GPS is checked when you submit. Browser location can be spoofed, so this is a location check—not proof against GPS tampering. The map uses OpenStreetMap without a paid mapping API.</p></DialogContent></Dialog>
  </div>;
}
