import React, { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import { supabase } from './data/client';
import { fetchAll, mutateRecord, restorePayload } from './data/records';
import { applyOutbox, enqueue, flushOutbox, isLocalId, isNetworkError, newUUID, readOutbox, writeOutbox } from './data/outbox';
import { UserDataProvider, useUserData } from './data/UserData';
import { accountKey, readJSON, writeJSON, DEFAULT_BODY } from './data/storage';
import { useWorkoutDraft } from './data/useWorkoutDraft';
import { C, LS_THEME, loadThemePref, applyThemePalette, FONT_DISPLAY, FONT_MONO, injectStyles, RECOVERY, BRISK_WALK, normalizeAll, computeGameState, DEFAULT_SCHEDULE, requestNotificationPermission, VAPID_PUBLIC_KEY, urlBase64ToUint8Array, pushSupported,  todayKey, engineModel } from './model';
import { NavItem, PageTitle, toast, ToastHost, Confetti, Icon, Sheet, Switch } from './ui';
import { DynoCard } from './training';
import { LiftRestTimer, startFlow } from './LiftWorkout';
import { closeFloat } from './floatTimer';
import { PhoneTimerSetup, isIosHomeApp } from './PhoneTimer';
import { WatchWalkSetup, mergeWatchWalks, recentWalks } from './WatchWalks';
import { scheduleRestPush, cancelRestPush } from './restPush';
import { liftXP, prsForWorkout, liftBadges, liftStreak, SESSIONS, setDunkStage, ballCalendar, DEFAULT_GAME_DOWS, DEFAULT_PICKUP_DOWS, queueNext, deloadStatus, weekKeyOf } from './lifting';
import { WeekPlan, TodayPlanCard } from './weekPlan';
import { dayKeyOf } from './pregame';
import { PRCelebration, LevelCard, StrengthProgress, DunkMeter } from './liftGame';
import { toLocalInput, ConditioningLogger, WalkLogger, LiftDateSheet } from './logging';
import { FastBreakLog, FAST_BREAK_NOTES } from './FastBreakLog';
import { AchievementsSheet, CelebrationOverlay } from './home';
import { AuthGate } from './auth';
import { EngineHome, EngineProgress, GoalSettings } from './engine-ui';
import { DEFAULT_PREFERENCES, engineAchievements, formatEngine, nutritionTotals, weekKey } from './engine';
import { TrainWorkspace } from './WorkoutFlow';
import { zoneTwoFlow, zoneTwoStarted } from './ZoneTwoFlow';
import { stretchFlow } from './StretchFlow';
import { ActivityLog } from './ActivityLog';
import { GameDayWarmup } from './GameDayWarmup';
import { GameInsights } from './insights';
import { WeightScreen, BodySettings } from './WeightScreen';
import { SeasonSettings } from './seasons';
import './features.css';
import { ThreePointLog, ShootingCard, newShotId, formatPct, shotPct, shotLabel } from './shooting';
import { conditioningTests, ConditioningTestCard } from './conditioningTest';
import { recapWeekStart, weekRecap, WeekRecap } from './recap';
import { ZoneTwoCard, zone2GoalOf, lastTreadmill } from './aerobic';
import { FoodJournal, newFoodId } from './FoodJournal';
import { setFeedbackPreferences, vibrate } from './model';
import './engine.css';

// The detailed statistics screen is the heaviest module and sits behind a
// collapsed section, so it loads only when someone opens it.
const loaders = {
  stats: () => import('./statistics'),
  nutrition: () => import('./nutrition'),
  exportData: () => import('./exportData'),
};
const StatsTab = lazy(() => loaders.stats().then(m => ({ default: m.StatsTab })));
// Screens that are opened less often load on demand as well.
const NutritionTab = lazy(() => loaders.nutrition().then(m => ({ default: m.NutritionTab })));
const DataExport = lazy(() => loaders.exportData().then(m => ({ default: m.DataExport })));
// Fetch them in the background soon after start-up, so they open even if the
// connection drops later (e.g. in a gym with no signal).
const prefetchScreens = () => Object.values(loaders).forEach(load => load().catch(() => {}));
function Loading() { return <p className="engine-muted" role="status">Loading…</p>; }
export class LoadBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return <Suspense fallback={<Loading/>}>{this.props.children}</Suspense>;
    return <p className="engine-muted" role="alert">This section couldn’t load — you may be offline. <button className="engine-link" onClick={() => window.location.reload()}>Try again</button></p>;
  }
}

function Boot({ title, message, children }) {
  return <div className="engine-app engine-boot" data-theme={loadThemePref()} role={children ? 'alert' : 'status'}><div>
    <div className="engine-boot-mark" aria-hidden="true">🏀</div><h1>{title}</h1>{message && <p>{message}</p>}
    {children ? <div className="engine-actions">{children}</div> : <div className="engine-skeleton" aria-hidden="true"/>}
  </div></div>;
}

const DAY_LETTERS = [[1,'M'],[2,'T'],[3,'W'],[4,'T'],[5,'F'],[6,'S'],[0,'S']];
const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function DayPicker({ label, value, onChange }) {
  return <div className="day-picker" role="group" aria-label={label}>{DAY_LETTERS.map(([d,t])=><button key={d} type="button" className="engine-chip" aria-label={`${label}: ${DAY_NAMES[d]}`} aria-pressed={value.includes(d)} onClick={()=>onChange(value.includes(d)?value.filter(x=>x!==d):[...value,d].sort())}>{t}</button>)}</div>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let authEvent = false;
    applyThemePalette(loadThemePref()); injectStyles(true);
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      authEvent = true;
      if (active) { setSession(next); setReady(true); setError(''); }
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || authEvent) return;
      if (error) setError(error.message);
      else setSession(data.session);
      setReady(true);
    }).catch(e => { if (active) { setError(e.message); setReady(true); } });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  if (error) return <Boot title="Couldn’t open your account" message={error}><button className="engine-button primary" onClick={() => window.location.reload()}>Retry</button></Boot>;
  if (!ready) return <Boot title="Back to the Dunk" message="Loading Back to the Dunk…"/>;
  if (!session) return <AuthGate />;
  return <UserDataProvider key={session.user.id} userId={session.user.id}><AccountApp userId={session.user.id} userEmail={session.user.email} /></UserDataProvider>;
}

export function AccountApp({ userId, userEmail }) {
  const cloud = useUserData();
  const draft = useWorkoutDraft(userId, toLocalInput(new Date()));
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const run = async (action) => {
    if (busyRef.current || !mounted.current) return false;
    busyRef.current = true; setBusy(true);
    try { await action(); return true; }
    catch (e) { if (mounted.current) { showSave(false); toast(e.message || 'Could not save. Please try again.'); } return false; }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  // Offline outbox: writes that fail for lack of a connection are saved on the
  // device, shown immediately, and sent in order once the connection is back.
  const rowsRef = useRef({});
  const [outbox, setOutboxState] = useState(() => readOutbox(userId));
  const outboxRef = useRef(outbox);
  const offlineNoticeRef = useRef(false);
  const setOutbox = ops => { outboxRef.current = ops; try { writeOutbox(userId, ops); } catch { /* storage full: still kept in memory */ } if (mounted.current) setOutboxState(ops); };
  const write = async (table, operation, payload, id) => {
    const body = operation === 'insert' && table === 'cardio_sessions' && !payload.id ? { ...payload, id: newUUID() } : payload;
    // Changes to an entry that is still waiting to sync stay queued behind it.
    const queued = id != null && outboxRef.current.some(o => o.table === table && String(o.id) === String(id));
    if (!queued) {
      try {
        const row = await mutateRecord(supabase, userId, table, operation, body, id);
        if (!mounted.current) throw new Error('Account changed.');
        return row;
      } catch (e) { if (!isNetworkError(e)) throw e; }
    }
    const current = id != null ? (rowsRef.current[table] || []).find(r => String(r.id) === String(id)) : null;
    const { ops, row } = enqueue(outboxRef.current, { table, operation, payload: body, id, current, userId });
    setOutbox(ops);
    if (!offlineNoticeRef.current) { offlineNoticeRef.current = true; toast('No connection — saved on this phone. It will sync automatically.'); }
    return row;
  };
  const [theme, setTheme] = useState(loadThemePref);
  // Synchronous so this render's inline styles read the current palette.
  applyThemePalette(theme);
  // CSS-level baked colors (body bg, .court-bg, .backdrop) + persistence.
  useEffect(() => {
    injectStyles(true);
    try { localStorage.setItem(LS_THEME, theme); } catch (e) {}
  }, [theme]);

  const [tab, setTab] = useState("home");
  const [loading, setLoading] = useState(true);
  // Auth — the app is private; data is only loaded for the signed-in owner.





  const [history, setHistory] = useState([]);
  const [weightLog, setWeightLog] = useState([]);
  const [saveMsg, setSaveMsg] = useState("");
  const [cardioSessions, setCardioSessions] = useState([]);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [fastBreakOpen, setFastBreakOpen] = useState(false);
  const [shotState, setShotState] = useState({ open: false }); // { open, editing? }
  const [warmupOpen, setWarmupOpen] = useState(false);
  const logGame = () => { setWarmupOpen(false); setLoggerState({ open: true, prefillType: 'game', lockType: true }); };
  // Notification deep links: /?log=game opens the game logger; /?recap=week shows the weekly recap.
  const [recapRequested, setRecapRequested] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('log') === 'game') setLoggerState({ open: true, prefillType: 'game', lockType: true });
    if (params.get('recap') === 'week') setRecapRequested(true);
    if (params.get('log') || params.get('recap')) window.history.replaceState(null, '', window.location.pathname);
  }, []);
  // Conditioning logger sheet: { open, prefillType?, warn?, editing? }
  const [loggerState, setLoggerState] = useState({ open: false });
  const [phoneTimerOpen, setPhoneTimerOpen] = useState(false);
  const [watchWalksOpen, setWatchWalksOpen] = useState(false);
  const [d3Push, setD3Push] = useState(false); // this phone is subscribed to pushes
  const [liftRest, setLiftRest] = useState(null); // null or { seconds, startedAt }
  const [prCelebration, setPrCelebration] = useState(null); // null or { prs, xp, level }
  const [confetti, setConfetti] = useState(false);
  // Gamification
  const [awardsOpen, setAwardsOpen] = useState(false);
  const [celebration, setCelebration] = useState(null); // null or [{kind,title,subtitle,emoji}]
  const [walkState, setWalkState] = useState({ open: false }); // { open, editing? }
  const [liftEdit, setLiftEdit] = useState(null); // workout row being date-edited

  const preferences = cloud.get('preferences', DEFAULT_PREFERENCES);
  const weeklyGoals = cloud.get('weeklyGoals', {});
  const courtRatings = cloud.get('court', {});
  const foodEntries = cloud.get('foodEntries', {});
  const foodFavorites = cloud.get('foodFavorites', {});
  const shooting = cloud.get('shooting', {});
  const dynoSaved = cloud.get('dyno', []);
  const pregame = cloud.get('pregame', {});
  // Days a stretch was finished: { 'YYYY-MM-DD': time finished } (older days: true), keyed like pregame.
  const stretchLog = cloud.get('stretch', {});
  const setStretched = (when, done) => cloud.set('stretch', prev => ({ ...prev, [dayKeyOf(when)]: done ? prev[dayKeyOf(when)] || new Date().toISOString() : null }), {});
  const deleteStretch = f => {
    cloud.set('stretch', prev => ({ ...prev, [f.id]: null }), {});
    toast('Stretch deleted', { actionLabel: 'UNDO', onAction: () => cloud.set('stretch', prev => ({ ...prev, [f.id]: f.raw.value }), {}) });
  };
  const recapStart = recapWeekStart(new Date());
  const recapKey = weekKey(recapStart);
  const setPregame = (day, value) => cloud.set('pregame', prev => ({ ...prev, [day]: value && (value.sleep || value.legs) ? value : null }), {});
  const openConditioningTest = () => {
    setTab('workout');
    setTimeout(() => { const el = document.getElementById('conditioning-test'); if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 50);
  };
  const setShot = (id, value) => cloud.set('shooting', prev => ({...prev,[id]:value}), {});
  const setPreferences = next => cloud.set('preferences', next, DEFAULT_PREFERENCES);
  const updatePreferences = patch => setPreferences(prev => ({...prev,...patch}));
  const setFoodEntry = (id, value) => cloud.set('foodEntries', prev => ({...prev,[id]:value}), {});
  const setFavorite = (id, value) => cloud.set('foodFavorites', prev => ({...prev,[id]:value}), {});
  const rateCourt = (id, rating) => {cloud.set('court', prev => ({...prev,[id]:rating}), {});toast('Court check-in recorded');};
  const saveShooting = (id, value) => {
    const key = id || newShotId();
    setShot(key, value); setShotState({ open: false });
    if (id) { toast('Shooting session updated'); return; }
    if (preferences.motion) setConfetti(true);
    const pct = shotPct(value.makes, value.attempts);
    const ft = value.kind === 'ft';
    setSessionResult({title:`${shotLabel(value)} recorded`,detail:pct == null ? 'Reps banked. Add your makes next time to track your percentage.' : `${value.makes} of ${value.attempts} made · ${formatPct(pct)}${ft ? ' at the line' : ' from three'}.`});
    setTab('home'); window.scrollTo({top:0,behavior:'auto'});
    toast('Shooting logged', { actionLabel: 'UNDO', onAction: () => { setShot(key, null); setSessionResult(null); } });
  };
  const deleteShooting = id => {
    const previous = shooting[id];
    setShot(id, null); setShotState({ open: false });
    if (previous) toast('Entry deleted', { actionLabel: 'UNDO', onAction: () => setShot(id, previous) });
  };
  const saveGoals = patch => {
    updatePreferences(patch);
    cloud.set('weeklyGoals', prev => ({...prev,[weekKey(new Date())]:patch.weeklyGoal}), {});
  };
  const restEnabled = preferences.restTimer !== false;
  const restSeconds = Math.max(30, Math.min(600, Number(preferences.restSeconds) || 90));
  const setRestEnabled = value => updatePreferences({restTimer:value});
  const [sessionResult,setSessionResult] = useState(null);
  setFeedbackPreferences(preferences);
  const thisWeekKey = weekKey(new Date());
  useEffect(() => {
    if (cloud.ready && !weeklyGoals[thisWeekKey]) cloud.set('weeklyGoals', prev => ({...prev,[thisWeekKey]:preferences.weeklyGoal}), {});
  }, [cloud.ready, thisWeekKey]);
  const startTraining = (type, short = false) => {
    if (type === 'walk' || type === 'brisk_walk') {setWalkState({open:true,pace:type==='brisk_walk'?'brisk':'easy'});return;}
    if (type === 'long_interval') {setFastBreakOpen(true);return;}
    if (type === 'game' || type === 'cross_training' || type === 'tabata') {setLoggerState({open:true,prefillType:type});return;}
    openLifting();
  };
  // Lifting lives on the Train tab; the plan card there starts the next session in the queue.
  function openLifting() {
    setTab('workout');
    setTimeout(() => { const el = document.querySelector('[aria-label="Lifting plan"]'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else window.scrollTo({ top: 0, behavior: 'auto' }); }, 50);
  }
  const gameDows = Array.isArray(preferences.leagueDays) ? preferences.leagueDays : DEFAULT_GAME_DOWS;
  const pickupDows = Array.isArray(preferences.pickupDays) ? preferences.pickupDays : DEFAULT_PICKUP_DOWS;
  // Which dates have basketball (see ballCalendar in lifting.js).
  const ballDays = cloud.get('ballDays', {});
  const ballKey = JSON.stringify([gameDows, ballDays]);
  const ball = useMemo(() => { const [dows, days] = JSON.parse(ballKey); return ballCalendar({ gameDows: dows, ballDays: days, games: cardioSessions.filter(c => c.workout_type === 'game') }); }, [ballKey, cardioSessions]);
  const setBall = (date, playing) => { cloud.set('ballDays', prev => ({ ...prev, [dayKeyOf(date)]: playing }), {}); toast(playing ? 'You’re playing. Plan updated.' : 'No basketball that day. Plan updated.'); };
  const markDunk = (id, done) => {
    updatePreferences({ dunkStages: setDunkStage(preferences.dunkStages, id, done ? todayKey() : null) });
    if (done && preferences.motion) setConfetti(true);
    toast(done ? 'Milestone reached! 🏀' : 'Milestone undone');
  };
  const microPlates = !!preferences.microPlates;
  const treadmill = lastTreadmill(history);
  const deload = deloadStatus(history, preferences.deload);
  const startDeload = () => { updatePreferences({ deload: { on: weekKeyOf(new Date()) } }); toast('Deload week on, through Sunday'); };
  const skipDeload = () => { updatePreferences({ deload: { off: weekKeyOf(new Date()) } }); toast('Training normally this week'); };
  const startLift = (sessionId, options = {}) => {
    draft.setFlow(startFlow(sessionId, history, { ...options, ...(deload.active ? { readiness: 'deload' } : {}), micro: microPlates }));
    setTab('workout'); window.scrollTo({ top: 0, behavior: 'auto' });
  };
  // Drafts from the old single-session lift flow can't be resumed in the new plan.
  // Drafts from the old A/B plan (Lift A / Lift B) can't be resumed in the slot-based queue either.
  useEffect(() => { if (draft.flow && (draft.flow.mode === 'lift' || (draft.flow.mode === 'plan' && draft.flow.entries && !SESSIONS[draft.flow.session]))) draft.setFlow({ active: false }); }, []);
  const startTimer = type => {
    draft.setFlow({active:true,mode:type,minutes:type==='tabata'?4:10});
    setTab('workout');window.scrollTo({top:0,behavior:'auto'});
  };
  const hasDraft = draft.flow?.mode !== 'stretch' && ((!!draft.flow?.active && draft.flow?.mode !== 'lift' && (draft.flow.mode !== 'zone2' || zoneTwoStarted(draft.flow))) || !!draft.flow?.timer?.elapsed || !!draft.flow?.timer?.startedAt);
  const resumeTraining = () => {draft.setFlow({...draft.flow,active:true,mode:draft.flow?.mode || 'plan'});setTab('workout');draft.dismissResume();window.scrollTo({top:0,behavior:'auto'});};
  const [notifEnabled, setNotifEnabled] = useState(false);

  // Body stats + protein log + calorie log (localStorage-backed)
  const bodyStats = cloud.get('body', DEFAULT_BODY);
  const setBodyStats = next => cloud.set('body', next, DEFAULT_BODY);
  const weightEstimates = cloud.get('weightEstimates', null);
  const proteinLog = cloud.get('protein', {});
  const setProteinLog = next => cloud.set('protein', next, {});
  const calorieLog = cloud.get('calories', {});
  const setCalorieLog = next => cloud.set('calories', next, {});
  const nutrition = nutritionTotals(proteinLog,calorieLog,foodEntries);
  const vitaminD3Log = cloud.get('vitaminD3', {});
  const setVitaminD3Log = next => cloud.set('vitaminD3', next, {});
  const creatineLog = cloud.get('creatine', {});
  const setCreatineLog = next => cloud.set('creatine', next, {});

  // Reps editor state

  // Track when session is active for visibility-change banner
  const sessionActiveRef = useRef(false);
  useEffect(() => {
    sessionActiveRef.current = liftRest !== null || !!draft.flow?.active;
  }, [liftRest, draft.flow]);

  // Visibility change handler — fire notif when user returns and timer is going
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && liftRest) {
        // App backgrounded during rest timer — make sure notification permission is fresh
        requestNotificationPermission();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [liftRest]);

  // "Rest's over" push for when you're in another app. Cancelled if the rest is
  // skipped, or just before it ends while the app is on screen (it beeps instead).
  useEffect(() => {
    if (!liftRest || !d3Push) return undefined;
    const endsAt = liftRest.startedAt + liftRest.seconds * 1000;
    scheduleRestPush(userId, endsAt);
    const t = setTimeout(() => { if (document.visibilityState === "visible") cancelRestPush(userId); }, Math.max(0, endsAt - 4000 - Date.now()));
    return () => { clearTimeout(t); cancelRestPush(userId); };
  }, [liftRest, d3Push, userId]);

  // Check notification permission on mount
  useEffect(() => {
    if ("Notification" in window) {
      setNotifEnabled(Notification.permission === "granted");
    }
  }, []);

  const showSave = (ok) => { setSaveMsg(ok ? "Saved" : "Failed"); setTimeout(() => setSaveMsg(""), 2400); };

  // Gamification state, derived purely from logged data.
  const all = useMemo(() => normalizeAll(cardioSessions, history), [cardioSessions, history]);
  const recapGoal = weeklyGoals[recapKey] || preferences.weeklyGoal;
  const recap = useMemo(() => weekRecap({ all, cardioSessions, shooting, goal: recapGoal }, recapStart), [all, cardioSessions, shooting, recapGoal, recapKey]);
  const recapDay = [0, 1].includes(new Date().getDay());
  const showRecap = recapRequested || (recapDay && preferences.recapDismissed !== recapKey && recap.sessions > 0);
  const streakOptions = useMemo(() => ({}), []);
  const game = useMemo(() => {
    const g = engineAchievements(computeGameState(history, cardioSessions, weightLog), all, preferences, weeklyGoals);
    const achievements = [...g.achievements, ...liftBadges(history, liftStreak(history, streakOptions))];
    return { ...g, achievements, unlockedCount: achievements.filter(a => a.unlocked).length };
  }, [history, cardioSessions, weightLog, all, preferences, weeklyGoals, streakOptions]);

  // Post-game legs check-ins, keyed by cardio session id.
  const legsLog = cloud.get('legs', {});
  const setLegsLog = next => cloud.set('legs', next, {});
  const setGameLegs = (sessionId, val) => {
    setLegsLog(prev => {
      const next = { ...prev };
      if (val) next[sessionId] = val; else delete next[sessionId];

      return next;
    });
  };

  // Daily D3 reminder: subscribe / unsubscribe this phone.
  useEffect(() => {
    if (!pushSupported()) return;
    navigator.serviceWorker.getRegistration()
      .then(reg => reg && reg.pushManager.getSubscription())
      .then(sub => setD3Push(!!sub))
      .catch(() => {});
  }, []);
  const toggleD3Push = async () => {
    try {
      if (!pushSupported()) {
        toast("Not supported in this browser — on iPhone, add the app to your Home Screen (Share → Add to Home Screen), open it from there, then flip this on.");
        return;
      }
      if (d3Push) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg && await reg.pushManager.getSubscription();
        if (sub) {
          const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
          if (error) throw error;
          await sub.unsubscribe();
        }
        setD3Push(false);
        toast("Daily D3 reminder off");
      } else {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const perm = await Notification.requestPermission();
        if (perm !== "granted") { toast("Notifications are blocked — allow them for this app in Settings, then try again."); return; }
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
        const { error } = await supabase.from("push_subscriptions").insert({ subscription: sub.toJSON() });
        if (error && error.code !== "23505") throw error; // 23505 = this device already registered
        setD3Push(true);
        toast("💊 Daily D3 reminder on — every morning at 9");
      }
    } catch (e) {
      toast("Couldn't set up the reminder: " + (e.message || e));
    }
  };

  const schedule = cloud.get('schedule', DEFAULT_SCHEDULE);
  const weeklyGamePlan = cloud.get('weeklyGamePlan', {});
  // Basketball dates drive the conditioning planner; lifting follows the session queue (lifting.js).
  const constraints = useMemo(() => ({
    restDows: [6],
    ball,
    classDows: [],
    zone2Goal: zone2GoalOf(preferences),
  }), [preferences.zone2Goal, ball]);

  // Celebrate genuinely new levels / badges. First run for a given browser sets
  // a silent baseline (so a returning player isn't bombarded with old unlocks).
  useEffect(() => {
    if (loading) return;
    const seen = readJSON(accountKey(userId, 'game-seen'), null);
    const currentBadges = game.achievements.filter(a => a.unlocked).map(a => a.id);
    if (!seen) { writeJSON(accountKey(userId, 'game-seen'), { level: game.level, badges: currentBadges }); return; }
    const queue = [];
    game.achievements
      .filter(a => a.unlocked && !seen.badges.includes(a.id))
      .forEach(a => queue.push({ kind: "badge", title: a.name, subtitle: a.desc, emoji: a.emoji }));
    if (queue.length) {
      setCelebration(prev => prev || queue);
      setConfetti(true);
      writeJSON(accountKey(userId, 'game-seen'), { level: game.level, badges: currentBadges });
    }
  }, [game, loading]);

  const sortCardio = rows => [...rows].sort((a,b) => new Date(b.completed_at)-new Date(a.completed_at));
  const sortByLogged = rows => [...rows].sort((a,b) => new Date(b.logged_at)-new Date(a.logged_at));
  rowsRef.current = { cardio_sessions: cardioSessions, workouts: history, weight_log: weightLog };
  const flushingRef = useRef(false);
  const flush = async () => {
    if (flushingRef.current || !outboxRef.current.length || navigator.onLine === false) return;
    flushingRef.current = true;
    const setRows = { cardio_sessions: setCardioSessions, workouts: setHistory, weight_log: setWeightLog };
    const sorter = table => table === 'cardio_sessions' ? sortCardio : sortByLogged;
    const replace = (table, oldId, row) => setRows[table](p => sorter(table)(p.some(r => String(r.id) === String(oldId)) ? p.map(r => String(r.id) === String(oldId) ? row : r) : [row, ...p]));
    const drop = op => setOutbox(outboxRef.current.filter(o => o.opId !== op.opId));
    try {
      const { stopped } = await flushOutbox(outboxRef.current, async op => {
        try {
          if (op.operation === 'delete') return await mutateRecord(supabase, userId, op.table, 'delete', null, op.id);
          const { id: _ignored, ...withoutId } = op.payload;
          const payload = op.operation === 'insert' && isLocalId(op.id) ? withoutId : op.payload;
          return await mutateRecord(supabase, userId, op.table, op.operation, payload, op.operation === 'update' ? op.id : undefined);
        } catch (e) {
          if (op.operation === 'delete' && e.code === 'PGRST116') return null;          // already gone
          if (op.operation === 'insert' && e.code === '23505') return { ...op.payload, id: op.id, user_id: userId }; // already sent
          throw e;
        }
      }, {
        onSynced: (op, row) => { drop(op); if (row && op.operation !== 'delete' && mounted.current) replace(op.table, op.id, row); },
        onRejected: (op, e) => {
          drop(op);
          if (op.operation === 'insert' && mounted.current) setRows[op.table](p => p.filter(r => String(r.id) !== String(op.id)));
          toast(`An entry saved offline couldn’t sync: ${e.message || 'rejected by the server'}`);
        },
      });
      if (!stopped && !outboxRef.current.length && offlineNoticeRef.current) { offlineNoticeRef.current = false; toast('Back online — everything synced'); }
    } finally {
      flushingRef.current = false;
      if (outboxRef.current.length && navigator.onLine !== false && mounted.current) setTimeout(() => flushRef.current(), 5000);
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const go = () => flushRef.current();
    window.addEventListener('online', go); window.addEventListener('focus', go);
    const timer = setInterval(go, 30000);
    return () => { window.removeEventListener('online', go); window.removeEventListener('focus', go); clearInterval(timer); };
  }, []);

  const loadController = useRef(null);
  const loadData = useCallback(async () => {
    if (loadController.current) loadController.current.abort();
    const controller = new AbortController(); loadController.current = controller;
    setLoading(true); setLoadError('');
    try {
      const [workouts, weights, cardio] = await Promise.all([
        fetchAll(supabase, 'workouts', userId, 'logged_at', controller.signal),
        fetchAll(supabase, 'weight_log', userId, 'logged_at', controller.signal),
        fetchAll(supabase, 'cardio_sessions', userId, 'completed_at', controller.signal),
      ]);
      if (controller.signal.aborted) return;
      const ops = outboxRef.current;
      setHistory(sortByLogged(applyOutbox(workouts, 'workouts', ops, userId))); setWeightLog(sortByLogged(applyOutbox(weights, 'weight_log', ops, userId))); setCardioSessions(sortCardio(applyOutbox(cardio, 'cardio_sessions', ops, userId)));
      if (ops.length) flushRef.current();
    } catch(e) { if (!controller.signal.aborted) setLoadError(e.message || 'Could not load your history.'); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [userId]);
  useEffect(() => { loadData(); return () => { if (loadController.current) loadController.current.abort(); }; }, [loadData]);
  // Walks the Apple Watch added while the app was in the background.
  const syncWalks = useCallback(async () => {
    try { const since = new Date(Date.now() - 3 * 86400000), rows = await recentWalks(supabase, userId, since); if (mounted.current) setHistory(p => mergeWatchWalks(p, rows, since)); }
    catch { /* offline: the next open tries again */ }
  }, [userId]);
  useEffect(() => {
    const go = () => { if (document.visibilityState === 'visible') syncWalks(); };
    document.addEventListener('visibilitychange', go); return () => document.removeEventListener('visibilitychange', go);
  }, [syncWalks]);
  useEffect(() => { const t = setTimeout(prefetchScreens, 4000); return () => clearTimeout(t); }, []);
  const signOut = async () => {
    await cloud.retry();
    const { error } = await supabase.auth.signOut();
    if (error) toast('Could not sign out. Please try again.');
  };

  // Save body stats to localStorage when changed
  const updateBodyStats = (next) => {
    setBodyStats(next);

  };

  const updateProtein = (dateKey, grams) => {
    const next = { ...proteinLog, [dateKey]: grams };
    if (grams <= 0) delete next[dateKey];
    setProteinLog(next);

  };

  const updateCalories = (dateKey, cals) => {
    const next = { ...calorieLog, [dateKey]: cals };
    if (cals <= 0) delete next[dateKey];
    setCalorieLog(next);

  };

  const toggleVitaminD3 = (dateKey) => {
    const next = { ...vitaminD3Log };
    if (next[dateKey]) delete next[dateKey];
    else next[dateKey] = true;
    setVitaminD3Log(next);

  };

  const toggleCreatine = (dateKey) => {
    const next = { ...creatineLog };
    if (next[dateKey]) delete next[dateKey];
    else next[dateKey] = true;
    setCreatineLog(next);

  };

  const walkedToday = all.some(s => s.type === 'walk' && s.pace === 'brisk' && new Date(s.date).toDateString() === new Date().toDateString());
  const startZoneTwo = lift => { draft.setFlow(zoneTwoFlow(treadmill, lift)); setTab('workout'); window.scrollTo({ top: 0, behavior: 'auto' }); };
  // The last step of a workout: a short guided stretch, always skippable.
  const startStretch = options => { draft.setFlow(stretchFlow(options)); draft.dismissResume(); setTab('workout'); window.scrollTo({ top: 0, behavior: 'auto' }); };
  const exitZoneTwo = () => { if (draft.flow?.lift) startStretch({ kind: draft.flow.lift.kind, saved: draft.flow.lift }); else exitToToday(); };
  const exitToToday = () => { draft.setFlow({ active: false, mode: 'plan' }); draft.dismissResume(); setTab('home'); window.scrollTo({ top: 0, behavior: 'auto' }); };
  const saveLift = payload => run(async () => {
    const before = liftXP(history);
    const row = await write('workouts', 'insert', payload);
    const nextHistory = sortByLogged([row, ...history]);
    setHistory(nextHistory);
    setLiftRest(null); closeFloat();
    draft.dismissResume();
    const after = liftXP(nextHistory);
    const prs = prsForWorkout(nextHistory, row.id);
    const sets = payload.exercises.reduce((n, e) => n + e.sets, 0);
    const result = { kind: payload.session_name === SESSIONS.upper.name ? 'upper' : 'legs', title: `${payload.session_name} recorded`, detail: `${sets} ${sets === 1 ? 'set' : 'sets'} · +${after.xp - before.xp} XP${after.level > before.level ? ` · Level ${after.level}!` : ''}${prs.length ? ` · ${prs.length} PR${prs.length === 1 ? '' : 's'}` : ''}.` };
    setSessionResult(result);
    // Straight on to a zone 2 walk, unless this lift was another day's or today's walk is done.
    // Either way, today's workout ends with a stretch.
    if (new Date(payload.logged_at).toDateString() !== new Date().toDateString()) { draft.setFlow({ active: false, mode: 'plan' }); setTab('home'); }
    else if (walkedToday) startStretch({ kind: result.kind, walked: true, saved: result });
    else startZoneTwo(result);
    if (prs.length || after.level > before.level) setPrCelebration({ prs, xp: after.xp - before.xp, level: after.level > before.level ? after.level : null });
    else if (preferences.motion) setConfetti(true);
    showSave(true); toast('Workout saved');
  });
  const logConditioning = payload => run(async () => {
    if (!Number.isFinite(payload.duration_min) || payload.duration_min<=0 || !Number.isInteger(payload.rpe) || payload.rpe<1 || payload.rpe>10) throw new Error('Enter a positive duration and effort from 1 to 10.');
    const before = engineModel(all).score;
    const row = await write('cardio_sessions', 'insert', { completed_at: new Date().toISOString(), ...payload });
    const after = engineModel(normalizeAll([row,...cardioSessions],history)).score;
    setCardioSessions(p => sortCardio([row, ...p])); setConfetti(true); showSave(true); toast('Session logged');
    draft.setFlow({active:false});draft.dismissResume();setTab('home');
    setSessionResult({title:'Session recorded',detail:`${payload.duration_min} min · effort ${payload.rpe}/10. Engine ${formatEngine(before)} → ${formatEngine(after)} (+${formatEngine(after-before)} points).`});
  });
  const logDyno = (miles, vo2) => logConditioning({ workout_type: 'long_interval', duration_min: 12, rpe: 10, notes: `Dyno day · Cooper 12-min test · ${miles} mi · est VO₂max ${vo2}` });
  const saveCardio = ({ id, type, completed_at, duration_min, rpe, notes, legs, court, points, rebounds, assists, steals, threes_made, focus, class_name }) => run(async () => {
    if (!Number.isFinite(duration_min) || duration_min <= 0 || rpe < 1 || rpe > 10) throw new Error('Enter a positive duration and effort from 1 to 10.');
    const row = await write('cardio_sessions', id != null ? 'update' : 'insert', { workout_type: type, completed_at, duration_min, rpe, notes, points, rebounds, ...(type === 'game' ? { assists: assists ?? null, steals: steals ?? null, threes_made: threes_made ?? null } : {}), focus, class_name }, id);
    setCardioSessions(p => sortCardio(id != null ? p.map(r => r.id === id ? row : r) : [row, ...p]));
    setGameLegs(row.id, legs);
    if (type === 'game' && (court || courtRatings[row.id])) cloud.set('court', prev => ({...prev,[row.id]:court||null}), {});
    showSave(true); setLoggerState({ open: false });
    if (id == null) {
      const before=engineModel(all).score;
      const after=engineModel(normalizeAll([row,...cardioSessions],history)).score;
      if (type === 'game') { setSessionResult({title:'Game recorded',detail:[points != null ? `${points} pts` : null, rebounds != null ? `${rebounds} reb` : null, assists != null ? `${assists} ast` : null, steals != null ? `${steals} stl` : null, threes_made != null ? `${threes_made} 3PM` : null, `${duration_min} min`, `Engine ${formatEngine(before)} → ${formatEngine(after)}`].filter(Boolean).join(' · ') + '.'}); setTab('home'); return; }
      setSessionResult({title:type==='game'?'Game recorded':notes===FAST_BREAK_NOTES?'10 sprints recorded':'Session recorded',detail:`${duration_min} min · effort ${rpe}/10. Engine ${formatEngine(before)} → ${formatEngine(after)}.`});
      setTab('home');
    }
  });
  const deleteEntry = (table, id, rows, setRows, sort, after) => run(async () => {
    const row = rows.find(r => r.id === id);
    await write(table, 'delete', null, id);
    setRows(p => p.filter(r => r.id !== id));
    if (after) after();
    if (row) toast('Entry deleted', { actionLabel: 'UNDO', onAction: () => run(async () => {
      const restored = await write(table, 'insert', restorePayload(row, table));
      setRows(p => sort([...p, restored])); toast('Entry restored');
    }) });
  });
  const deleteCardio = id => deleteEntry('cardio_sessions', id, cardioSessions, setCardioSessions, sortCardio, () => setLoggerState({ open: false }));
  const deleteLog = id => deleteEntry('workouts', id, history, setHistory, sortByLogged, () => { setWalkState({ open: false }); setLiftEdit(null); });
  const deleteWeight = id => deleteEntry('weight_log', id, weightLog, setWeightLog, sortByLogged);
  const saveWalk = ({ editingId, when, duration, speed, incline, miles, notes, pace, timed }) => run(async () => {
    const minutes = Number(duration);
    if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('Enter a positive walking duration.');
    const brisk = pace === 'brisk';
    const watch = editingId != null && history.find(r => r.id === editingId)?.exercises?.[0]?.apple; // stays linked to its watch walk
    const label = [brisk ? 'Zone 2' : null, minutes + ' min', speed ? speed + ' mph' : null, incline ? incline + '% incline' : null, miles && miles > 0 ? miles + ' mi' : null, notes || null].filter(Boolean).join(' · ');
    // Every walk keeps the "Treadmill Walk" session name (the server-side Engine
    // nudge and older stats look for it); brisk walks are marked by `pace`.
    const payload = { session_name: 'Treadmill Walk', color: C.plum, total_volume: 0,
      exercises: [{ name: label, sets: 1, reps: 'walk', weight: 0, volume: 0, duration: minutes, speed: Number(speed) || 0, incline: Number(incline) || 0, miles: Number(miles) || 0, notes: notes || '', pace: brisk ? 'brisk' : 'easy', rpe: brisk ? BRISK_WALK.rpe : RECOVERY.TYPES.walk.defaultRPE, ...(watch ? { apple: watch } : {}) }], logged_at: new Date(when).toISOString() };
    const row = await write('workouts', editingId != null ? 'update' : 'insert', payload, editingId);
    const nextHistory = sortByLogged(editingId != null ? history.map(r => r.id === editingId ? row : r) : [row, ...history]);
    setHistory(nextHistory); if (row.exercises?.[0]?.apple) syncWalks(); // it may have replaced the watch's copy
    showSave(true); setWalkState({ open: false });
    if (editingId == null) {
      const before = engineModel(all).score, after = engineModel(normalizeAll(cardioSessions, nextHistory)).score;
      const result = { title: brisk ? 'Zone 2 walk recorded' : 'Walk recorded', detail: `${minutes} min${brisk ? ' in zone 2' : ' easy'}. Engine ${formatEngine(before)} → ${formatEngine(after)}.` };
      setSessionResult(result);
      if (timed) startStretch({ kind: draft.flow?.lift?.kind, walked: true, saved: result });
      else { setTab('home'); window.scrollTo({ top: 0, behavior: 'auto' }); }
    } else toast('Walk updated');
  });
  const saveLiftDate = (id, whenISO) => run(async () => {
    const row = await write('workouts', 'update', { logged_at: whenISO }, id);
    setHistory(p => sortByLogged(p.map(r => r.id === id ? row : r))); showSave(true); setLiftEdit(null);
  });
  const logWeight = value => run(async () => {
    const weight = Number(value);
    if (!Number.isFinite(weight) || weight < 100 || weight > 400) throw new Error('Enter a weight between 100 and 400 lb.');
    const row = await write('weight_log', 'insert', { weight });
    setWeightLog(p => sortByLogged([row, ...p])); showSave(true);
    updateBodyStats({ ...bodyStats, weightLbs: weight });
  });

  const enableNotifications = async () => {
    const result = await requestNotificationPermission();
    setNotifEnabled(result === "granted");
    if (result === "granted") {
      // Test notification
      try {
        const n = new Notification("💪 Notifications on", { body: "You'll get banners when timers finish.", silent: false });
        setTimeout(() => n.close(), 4000);
      } catch(e) {}
    }
  };


  // Did today's 4-minute tabata get logged?

  // Primary navigation — three groups, each fronting a set of sub-tabs.
  const GROUPS = [
    { id: "today", label: "Today", icon: "home", tabs: ["home"] },
    { id: "plan", label: "Plan", icon: "calendar", tabs: ["goals"] },
    { id: "train", label: "Train", icon: "ball", tabs: ["workout"] },
    { id: "fuel", label: "Fuel", icon: "fuel", tabs: ["nutrition"] },
    { id: "progress", label: "Progress", icon: "chart", tabs: ["stats", "history", "weight"] },
  ];
  const SUB_LABELS = {
    home: "Today", workout: "Train", history: "Log", goals: "Plan",
    stats: "Progress", weight: "Weight", nutrition: "Fuel",
  };
  const groupOf = (id) => (GROUPS.find(g => g.tabs.includes(id)) || GROUPS[0]);
  const activeGroup = groupOf(tab);
  const goGroup = (g) => {
    setTab(g.tabs[0]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loadError || (!cloud.ready && cloud.error)) return <Boot title="Couldn’t load your history" message={loadError || cloud.error}>
    <button className="engine-button primary" onClick={() => { loadData(); cloud.retry(); }}>Retry loading</button>
    <button className="engine-button" onClick={signOut}>Sign out</button>
  </Boot>;

  if (loading || !cloud.ready) return <Boot title="Back to the Dunk" message="Loading your training…"/>;

  return (
    <div className="court-bg engine-app" data-theme={theme} data-motion={preferences.motion ? "on" : "off"} style={{ minHeight: "100vh", paddingBottom: 80 }}>

      {(cloud.error || draft.error || cloud.legacyAvailable) && <div role="status" aria-live="polite" style={{ padding: '8px 20px', color: C.bone, background: C.panel, borderBottom: `1px solid ${C.line}`, fontSize: 14 }}>
        {(cloud.error || cloud.pendingCount > 0) && <span>Changes waiting to sync. </span>}
        {cloud.error && <><span>{cloud.error} </span><button className="engine-link" onClick={cloud.retry}>Retry sync</button></>}
        {draft.error && <p role="alert">{draft.error}</p>}

        {cloud.legacyAvailable && <p>Training and nutrition data was found in this browser. Import it only if it belongs to this account. <button className="engine-button" onClick={cloud.importLegacy}>Import my saved data</button></p>}
      </div>}
      {/* HEADER */}
      <header style={{
        position: "sticky", top: 0, zIndex: 100,
        background: `${C.ink}EE`, backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        borderBottom: `1px solid ${C.line}`,
      }}>
        <div style={{ padding: "calc(10px + env(safe-area-inset-top)) 16px 10px", maxWidth: 480, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 11, background: `linear-gradient(135deg, ${C.rust}, ${C.amber})`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17 }}>🏀</div>
            <div>
              <div className="h-display" style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.02em", color: C.bone, lineHeight: 1.1 }}>Back to the Dunk</div>
              <div style={{ fontSize: 10, color: C.dim, fontFamily: FONT_MONO, letterSpacing: "0.1em", marginTop: 2 }}>BUILT FOR THE COURT</div>
            </div>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <span role="status" className="engine-status" data-state={saveMsg==='Failed'||cloud.error?'error':busy||cloud.syncing||cloud.pendingCount||outbox.length?'busy':'ok'}>{saveMsg==='Failed'?'Not saved':busy?'Saving…':outbox.length?`${outbox.length} to sync`:cloud.syncing?'Syncing…':cloud.pendingCount?'Pending':saveMsg||'Synced'}</span>
            <button className="engine-icon-button framed" aria-label="Settings" aria-current={tab==='settings'?'page':undefined} onClick={()=>{setTab('settings');window.scrollTo({top:0,behavior:'auto'});}}><Icon name="gear" size={20}/></button>
          </div>
        </div>

      </header>

      <main style={{ padding: "20px 16px 100px", maxWidth: 480, margin: "0 auto" }}>

        {/* ── SUB-RAIL — switch within a group ── */}
        {tab!=="settings" && activeGroup.tabs.length > 1 && !(tab==="workout" && draft.flow?.active) && (
          <div className="tab-rail" style={{ marginBottom: 18, padding: 4, background: C.raised, borderRadius: 14, border: `1px solid ${C.line}` }}>
            {activeGroup.tabs.map(id => {
              const on = tab === id;
              return (
                <button key={id} className="btn" onClick={() => { setTab(id); window.scrollTo({ top: 0, behavior: "smooth" }); vibrate(5); }}
                  style={{
                    flex: 1, whiteSpace: "nowrap", padding: "9px 14px", border: "none", borderRadius: 10,
                    background: on ? C.panel : "transparent", color: on ? C.bone : C.dim,
                    fontFamily: FONT_DISPLAY, fontWeight: on ? 700 : 500, fontSize: 13, letterSpacing: "-0.01em",
                    cursor: "pointer", boxShadow: on ? `0 1px 3px ${C.bone}14` : "none", transition: "background 0.2s, color 0.2s",
                  }}>
                  {SUB_LABELS[id]}
                </button>
              );
            })}
          </div>
        )}

        {tab === "home" && <>
          {sessionResult && <section className="engine-card" role="status"><div className="engine-row"><strong>{sessionResult.title}</strong><button className="engine-link" onClick={()=>setSessionResult(null)}>Dismiss</button></div><p>{sessionResult.detail}</p></section>}
          <EngineHome onLift={openLifting} levelCard={<LevelCard compact history={history} streakOptions={streakOptions} onOpen={()=>setAwardsOpen(true)}/>}
            todayPlan={<TodayPlanCard ball={ball} onBall={setBall} pickupDows={pickupDows} restDows={schedule.shabbat ? [6] : []} stretchLog={stretchLog} onStretched={done=>setStretched(new Date(),done)} deload={deload} onSkipDeload={skipDeload} history={history} cardioSessions={cardioSessions} gameDows={gameDows} micro={microPlates} hasDraft={hasDraft} draftLabel={draft.flow?.mode==='plan' && SESSIONS[draft.flow?.session] ? SESSIONS[draft.flow.session].name : draft.flow?.mode==='zone2' ? 'Zone 2 walk' : null} onStretch={kind=>startStretch({kind,walked:walkedToday})} onStartWalk={walkedToday?null:()=>startZoneTwo(null)} onResume={resumeTraining} onStartLift={(id,o)=>startLift(id,o)} onWarmup={()=>setWarmupOpen(true)} onWalk={()=>setWalkState({open:true,pace:'easy'})}/>}
            cardioSessions={cardioSessions} constraints={constraints} preferences={preferences} weeklyGoals={weeklyGoals} courtRatings={courtRatings} onRate={rateCourt} hasDraft={hasDraft} onResume={resumeTraining} onStart={startTraining} onGoTab={setTab} onQuickAdd={()=>setQuickAddOpen(true)} onFastBreak={()=>setFastBreakOpen(true)} onThrees={()=>setShotState({open:true})} onWarmup={()=>setWarmupOpen(true)} onLogGame={logGame} warmedUp={preferences.lastWarmup===todayKey()} onWalk={pace=>setWalkState({open:true,pace})} zoneTwo={<ZoneTwoCard compact all={all} preferences={preferences} age={bodyStats.age} treadmill={treadmill} onLog={()=>setWalkState({open:true,pace:'brisk'})}/>} extraCards={<><ConditioningTestCard compact tests={conditioningTests(dynoSaved, cardioSessions)} onStart={openConditioningTest}/></>} recap={showRecap ? <WeekRecap recap={recap} onDismiss={()=>{setRecapRequested(false);updatePreferences({recapDismissed:recapKey});}} onOpenLog={()=>setTab('history')}/> : null} shooting={shooting} all={all} onOpenAwards={()=>setAwardsOpen(true)} onLogType={type=>setLoggerState({open:true,prefillType:type})}
            stack={{ d3: !!vitaminD3Log[todayKey()], creatine: !!creatineLog[todayKey()] }}
            onStack={(which) => {
              const day = todayKey();
              if (which === 'd3') { const was = !!vitaminD3Log[day]; toggleVitaminD3(day); toast(was ? 'Vitamin D3 unchecked' : '💊 Vitamin D3 logged — stack on'); }
              else { const was = !!creatineLog[day]; toggleCreatine(day); toast(was ? 'Creatine unchecked' : '💪 Creatine logged — stack on'); }
            }}/>
        </>}

        {(tab === "workout" || draft.flow?.active) && <div hidden={tab!=="workout"}>
          <TrainWorkspace treadmill={treadmill} age={bodyStats.age} onSaveZoneTwo={w=>saveWalk({...w,timed:true})} onExitZoneTwo={exitZoneTwo} onExitStretch={exitToToday} onStretched={when=>setStretched(when,true)} draft={draft} history={history} onStart={startTraining} onStartTimer={startTimer} onRest={restEnabled?(sec)=>setLiftRest({seconds:sec||restSeconds,startedAt:Date.now()}):null} onSaveLift={saveLift} onStartLift={startLift} nextSession={queueNext(history).next} micro={microPlates} deload={deload} onSkipDeload={skipDeload} onSaveConditioning={logConditioning} onFastBreak={()=>setFastBreakOpen(true)} onThrees={()=>setShotState({open:true})} onWarmup={()=>setWarmupOpen(true)} onBriskWalk={()=>setWalkState({open:true,pace:'brisk'})} onLog={type=>setLoggerState({open:true,prefillType:type})} onWalk={()=>setWalkState({open:true})} onDyno={<DynoCard onLog={logDyno}/>} busy={busy}/>
        </div>}

        {/* ── NUTRITION ── */}
        {tab === "nutrition" && (
          <FoodJournal entries={foodEntries} favorites={foodFavorites} onEntry={setFoodEntry} onFavorite={setFavorite} proteinLog={nutrition.protein} calorieLog={nutrition.calories} bodyStats={bodyStats}>
          <LoadBoundary><NutritionTab guideOnly onLogFood={food=>{const id=newFoodId();setFoodEntry(id,{name:food.name,protein:food.protein||food.totalProtein||0,calories:food.calories||0,portions:1,day:todayKey(),createdAt:new Date().toISOString()});toast('Food added',{actionLabel:'UNDO',onAction:()=>setFoodEntry(id,null)});}}
            bodyStats={bodyStats}
            onUpdateBody={updateBodyStats}
            proteinLog={proteinLog}
            onProteinChange={updateProtein}
            calorieLog={calorieLog}
            onCalorieChange={updateCalories}
            vitaminD3Log={vitaminD3Log}
            onVitaminD3Toggle={toggleVitaminD3}
            creatineLog={creatineLog}
            onCreatineToggle={toggleCreatine}
          /></LoadBoundary>
          </FoodJournal>
        )}

        {/* ── HISTORY ── */}
        {tab === "history" && <ActivityLog stretchLog={stretchLog} cardioSessions={cardioSessions} history={history} shooting={shooting} busy={busy}
          onAdd={() => setQuickAddOpen(true)}
          onEdit={f => f.kind === 'cardio' ? setLoggerState({ open: true, editing: f.raw }) : f.kind === 'shooting' ? setShotState({ open: true, editing: f.raw }) : f.kind === 'walk' ? setWalkState({ open: true, editing: f.raw }) : setLiftEdit(f.raw)}
          onDelete={f => f.kind === 'stretch' ? deleteStretch(f) : f.kind === 'cardio' ? deleteCardio(f.id) : f.kind === 'shooting' ? deleteShooting(f.id) : deleteLog(f.id)}/>}

        {/* ── STATS ── */}
        {tab === "stats" && <EngineProgress strength={<><LevelCard history={history} streakOptions={streakOptions} onOpen={()=>setAwardsOpen(true)}/><StrengthProgress history={history}/><DunkMeter stages={preferences.dunkStages} onStage={markDunk}/></>} zoneTwo={<ZoneTwoCard all={all} preferences={preferences} age={bodyStats.age} treadmill={treadmill} onLog={()=>setWalkState({open:true,pace:'brisk'})}/>} all={all} cardioSessions={cardioSessions} preferences={preferences} courtRatings={courtRatings} onRate={rateCourt} onSettings={()=>setTab("settings")} onEditGame={g=>setLoggerState({open:true,editing:g})} insights={(games, season)=><GameInsights pregame={pregame} cardioSessions={games} seasonName={season.id==='all'?null:season.name} all={all} ratings={courtRatings} onEditGame={g=>setLoggerState({open:true,editing:g})}/>} shooting={<ShootingCard log={shooting} onLog={()=>setShotState({open:true})} onLogFt={()=>setShotState({open:true,kind:'ft'})}/>} extra={<><WeekRecap recap={recap}/><ConditioningTestCard tests={conditioningTests(dynoSaved, cardioSessions)} onStart={openConditioningTest}/></>}><LoadBoundary><StatsTab history={history} weightLog={weightLog} cardioSessions={cardioSessions} legsLog={legsLog} /></LoadBoundary></EngineProgress>}

        {/* ── WEIGHT ── */}
        {tab === "weight" && <WeightScreen weightLog={weightLog} weightEstimates={weightEstimates} body={bodyStats} busy={busy} onLog={logWeight} onDelete={deleteWeight} onEditGoal={()=>{setTab('settings');window.scrollTo({top:0,behavior:'auto'});}}/>}

        {/* ── PLAN ── */}
        {tab === "goals" && <>
          <div className="ease-up"><PageTitle kicker="Legs A → Upper → Legs B → Upper · no fixed days">Your week</PageTitle></div>
          <WeekPlan ball={ball} onBall={setBall} stretchLog={stretchLog} deload={deload} onStartDeload={startDeload} onSkipDeload={skipDeload} history={history} cardioSessions={cardioSessions} gameDows={gameDows} pickupDows={pickupDows} onStartLift={id => startLift(id)} onWarmup={() => setWarmupOpen(true)} onWalk={() => setWalkState({ open: true, pace: 'easy' })}/>
        </>}

        {tab === "settings" && <>
          <PageTitle kicker="The Work">Settings</PageTitle>
          <GoalSettings preferences={preferences} onSave={saveGoals}/>
          <SeasonSettings seasons={preferences.seasons||[]} onChange={seasons=>{updatePreferences({seasons});toast('Seasons updated');}}/>
          <LoadBoundary><DataExport cardioSessions={cardioSessions} history={history} weightLog={weightLog} shooting={shooting} courtRatings={courtRatings} legsLog={legsLog} foodEntries={foodEntries} cloudState={{ preferences, weeklyGoals, schedule, weeklyGamePlan, body: bodyStats, protein: proteinLog, calories: calorieLog, vitaminD3: vitaminD3Log, creatine: creatineLog, foodFavorites }}/></LoadBoundary>
          <BodySettings body={bodyStats} latestWeight={weightLog[0] ? Number(weightLog[0].weight) : null} onSave={next=>{updateBodyStats(next);toast('Body & weight goal saved');}}/>
          <section className="engine-card" aria-label="Lifting"><h2>Lifting</h2>
            <div className="engine-setting"><div><strong>League game days</strong><small>The app asks each week if you’re playing. When you are, no heavy legs in the 2 days before.</small></div><DayPicker label="League game days" value={gameDows} onChange={v=>updatePreferences({leagueDays:v})}/></div>
            <div className="engine-setting"><div><strong>Pickup days</strong><small>The app asks each week. It plans a lift unless you say you’re playing.</small></div><DayPicker label="Pickup days" value={pickupDows} onChange={v=>updatePreferences({pickupDays:v})}/></div>
            <div className="engine-setting"><div><strong>Micro-plates available</strong><small>Upper-body jumps become 2.5 lb, lower-body 5 lb.</small></div><Switch label="Micro-plates available" checked={microPlates} onChange={on=>updatePreferences({microPlates:on})}/></div>
            <div className="engine-setting"><div><strong>Default rest</strong><small>Each plan exercise uses its own rest (60 s–3 min); this is the fallback.</small></div>
              <select aria-label="Rest between sets" value={restSeconds} onChange={e=>updatePreferences({restSeconds:Number(e.target.value)})} className="lift-select">{[60,75,90,120,150,180,240].map(n=><option key={n} value={n}>{n<120?`${n} s`:`${n/60} min`}</option>)}</select></div>
          </section>
          <section className="engine-card"><h2>Make it yours</h2>
            <label className="engine-field">Coaching tone<select aria-label="Coaching tone" value={preferences.coachingTone} onChange={e=>updatePreferences({coachingTone:e.target.value})}><option value="calm">Calm</option><option value="encouraging">Encouraging</option><option value="intense">Intense</option></select></label>
            <label className="engine-field">Appearance<select aria-label="Appearance" value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">Light</option><option value="dark">Dark</option></select></label>
            {[['sound','Sounds & voice','Timer beeps and spoken cues'],['vibration','Vibration','Haptic taps on supported phones'],['motion','Animations & celebrations','Confetti and screen transitions']].map(([key,name,hint])=><div key={key} className="engine-setting"><div><strong>{name}</strong><small>{hint}</small></div><Switch label={key} checked={!!preferences[key]} onChange={value=>updatePreferences({[key]:value})}/></div>)}
            <div className="engine-setting"><div><strong>Rest timer</strong><small>Starts automatically after each set</small></div><Switch label="Rest timer" checked={restEnabled} onChange={setRestEnabled}/></div>
            <div className="engine-setting"><div><strong>Apple Watch walks</strong><small>Logged for you, never twice</small></div><button className="engine-button" onClick={() => setWatchWalksOpen(true)}>Set up</button></div>
            {isIosHomeApp() && <div className="engine-setting"><div><strong>Timer over other apps</strong><small>Uses the iPhone’s own timer</small></div><button className="engine-button" onClick={() => setPhoneTimerOpen(true)}>Set up</button></div>}
          </section>
          <section className="engine-card"><h2>Reminders</h2>
            <div className="engine-setting"><div><strong>Banner notifications</strong><small>Alerts when timers finish in the background</small></div>{notifEnabled ? <span className="engine-status">On</span> : <button className="engine-button" onClick={enableNotifications}>Enable</button>}</div>
            <div className="engine-setting"><div><strong>Daily D3 reminder</strong><small>A push notification at the time below</small></div><Switch label="Daily D3 reminder" checked={d3Push} onChange={toggleD3Push}/></div>
            <ReminderTimes />
          </section>
          <section className="engine-card"><h2>Account</h2>
            <div className="engine-setting"><div style={{minWidth:0}}><strong>Signed in</strong><small style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{userEmail || 'Signed in'}</small></div><button className="engine-button" onClick={signOut}>Sign out</button></div>
          </section>

        </>}

      </main>

      {/* ── Floating overlays ── */}
      <Confetti show={confetti && preferences.motion} onDone={() => setConfetti(false)} />
      {liftRest && <LiftRestTimer key={liftRest.startedAt} seconds={liftRest.seconds} startedAt={liftRest.startedAt}
        onAdjust={d => setLiftRest(r => r && ({ ...r, seconds: Math.max(15, r.seconds + d) }))} onClose={() => setLiftRest(null)} onPhoneSetup={() => setPhoneTimerOpen(true)}/>}
      {watchWalksOpen && <WatchWalkSetup client={supabase} userId={userId} onClose={() => { setWatchWalksOpen(false); syncWalks(); }}/>}
      {phoneTimerOpen && <PhoneTimerSetup onClose={() => setPhoneTimerOpen(false)}/>}
      {prCelebration && <PRCelebration {...prCelebration} motion={preferences.motion} onClose={() => setPrCelebration(null)}/>}
      {/* ── Bottom Navigation ── */}
      <nav style={{
        position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 90,
        background: `${C.ink}F2`, backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)",
        borderTop: `1px solid ${C.line}`,
        padding: "8px 4px calc(8px + env(safe-area-inset-bottom)) 4px",
        display: "flex", justifyContent: "space-around",
      }}>
        {GROUPS.map(g => <NavItem key={g.id} g={g} active={tab!=='settings' && activeGroup.id===g.id} onGo={goGroup}/>)}
      </nav>

      {/* ── QUICK ADD bottom sheet ── */}
      {quickAddOpen && <Sheet label="Quick add" title="Log your work" titleId="quick-add-title" onClose={()=>setQuickAddOpen(false)}>
        {[['On the court',[['game','Basketball','Game or pickup','ball',()=>setLoggerState({open:true,prefillType:'game'})],['threes','100 threes','Total or by spot','target',()=>setShotState({open:true})],['ft','Free throws','Shots and makes','target',()=>setShotState({open:true,kind:'ft'})]]],
          ['Strength',[['lift','Lift / Gym session','Legs A · Upper · Legs B','dumbbell',openLifting]]],
          ['Conditioning',[['sprints','10 sprints','Fast breaks','bolt',()=>setFastBreakOpen(true)],['tabata','Tabata','4-minute intervals','flame',()=>setLoggerState({open:true,prefillType:'tabata'})],['long_interval','Intervals','Other interval work','chart',()=>setLoggerState({open:true,prefillType:'long_interval'})],['brisk_walk','Zone 2 walk','Builds your aerobic base','walk',()=>setWalkState({open:true,pace:'brisk'})],['walk','Easy walk','Recovery stroll','walk',()=>setWalkState({open:true,pace:'easy'})]]],
          ['Body',[['food','Food','Meals and protein','fuel',()=>setTab('nutrition')],['weight','Weight','Weekly check-in','scale',()=>setTab('weight')]]]].map(([heading,items])=><React.Fragment key={heading}>
          <div className="engine-label engine-section-label">{heading}</div>
          <div className="engine-tiles">{items.map(([key,name,hint,icon,go])=><button key={key} className="engine-tile" aria-label={name} onClick={()=>{setQuickAddOpen(false);go();}}><span className="engine-tile-icon"><Icon name={icon} size={20}/></span><span><strong>{name}</strong><small>{hint}</small></span></button>)}</div>
        </React.Fragment>)}
      </Sheet>}

      {fastBreakOpen && <FastBreakLog onSave={saveCardio} onClose={()=>setFastBreakOpen(false)} busy={busy}/>}
      {warmupOpen && <GameDayWarmup onClose={()=>setWarmupOpen(false)} onComplete={()=>updatePreferences({lastWarmup:todayKey()})} onLogGame={logGame} pregame={pregame[todayKey()]} onPregame={v=>setPregame(todayKey(), v)}/>}
      {shotState.open && <ThreePointLog kind={shotState.kind} editing={shotState.editing} onSave={saveShooting} onDelete={deleteShooting} onClose={()=>setShotState({open:false})}/>}

      {/* ── CONDITIONING LOGGER sheet ── */}
      {loggerState.open && (
        <ConditioningLogger
          state={{ ...loggerState, legs: loggerState.editing ? legsLog[loggerState.editing.id] || null : null, court: loggerState.editing ? courtRatings[loggerState.editing.id] || null : null, pregame, onPregame: setPregame }}
          onClose={() => setLoggerState({ open: false })}
          onSave={saveCardio}
          onDelete={deleteCardio}
        />
      )}

      {/* ── WALK LOGGER sheet ── */}
      {walkState.open && <WalkLogger age={bodyStats.age} treadmill={treadmill} state={walkState} onClose={() => setWalkState({ open: false })} onSave={saveWalk} onDelete={deleteLog} />}
      {liftEdit && <LiftDateSheet row={liftEdit} onClose={() => setLiftEdit(null)} onSave={saveLiftDate} onDelete={deleteLog} />}

      {/* ── GAMIFICATION overlays ── */}
      {awardsOpen && <AchievementsSheet game={game} onClose={() => setAwardsOpen(false)} />}
      {celebration && preferences.motion && <CelebrationOverlay queue={celebration} onClose={() => setCelebration(null)} />}

      <ToastHost />
    </div>
  );
}

/* ── Reminder schedule — pick when each daily push arrives (Eastern time).
   Stored in reminder_settings; the server checks it every 15 minutes and
   sends each reminder once per day after its time passes. ── */
const REMINDERS = [
  { id: 'd3', label: 'D3 reminder time', hint: 'Every day at this time', time: '07:00', toggle: false },
  { id: 'engine', label: 'Engine nudge', hint: 'Only on days with nothing logged yet', time: '18:00', toggle: true, on: '⛽ Engine nudge on', off: 'Engine nudge off' },
  { id: 'game', label: 'Game-night reminder', hint: 'On game nights, if the game isn’t logged yet', time: '22:00', toggle: true, on: '🏀 Game-night reminder on', off: 'Game-night reminder off' },
  { id: 'recap', label: 'Sunday recap', hint: 'Your week in one notification, on Sundays', time: '19:00', toggle: true, on: '📊 Sunday recap on', off: 'Sunday recap off' },
  { id: 'deload', label: 'Deload week alert', hint: 'On the Monday a lighter week is due, about every 6 weeks', time: '08:00', toggle: true, on: '🔋 Deload alert on', off: 'Deload alert off' },
];

function ReminderTimes() {
  const [times, setTimes] = useState(() => Object.fromEntries(REMINDERS.map(r => [r.id, r.time])));
  const [enabled, setEnabled] = useState(() => Object.fromEntries(REMINDERS.map(r => [r.id, true])));
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    let q = null;
    try { q = supabase.from("reminder_settings").select("id, send_time, enabled"); } catch (e) {}
    if (!q || typeof q.then !== "function") { setLoaded(true); return; }
    q.then(({ data }) => {
      if (!active) return;
      if (data && data.length) {
        setTimes(t => { const n = { ...t }; data.forEach(r => { if (r.send_time) n[r.id] = r.send_time.slice(0, 5); }); return n; });
        setEnabled(e => { const n = { ...e }; data.forEach(r => { n[r.id] = r.enabled !== false; }); return n; });
      }
      setLoaded(true);
    }).catch(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);
  const persist = (row, okMsg) => {
    let q = null;
    try { q = supabase.from("reminder_settings").upsert(row); } catch (e) {}
    if (!q || typeof q.then !== "function") return;
    q.then(({ error }) => {
      if (!error) toast(okMsg); else toast("Couldn't save — try again");
    }).catch(() => toast("Couldn't save — try again"));
  };
  const saveTime = (id, val) => {
    if (!val) return;
    setTimes(p => ({ ...p, [id]: val }));
    persist({ id, send_time: val }, "⏰ Reminder time saved");
  };
  const toggle = r => {
    const next = !enabled[r.id];
    setEnabled(p => ({ ...p, [r.id]: next }));
    persist({ id: r.id, enabled: next, send_time: times[r.id] }, next ? r.on : r.off);
  };
  return <>{REMINDERS.map(r => <div className="engine-setting" key={r.id}><div><strong>{r.label}</strong><small>{r.hint}</small></div>
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
      <input type="time" value={times[r.id]} disabled={!loaded} onChange={e => saveTime(r.id, e.target.value)} aria-label={`${r.label} time`}
        style={{ background: C.raised, border: `1px solid ${C.line}`, borderRadius: 10, color: C.bone, minHeight: 44, padding: "8px 10px", fontSize: 16, fontWeight: 600, flexShrink: 0 }} />
      {r.toggle && <Switch label={r.label} checked={enabled[r.id]} onChange={() => toggle(r)}/>}
    </div>
  </div>)}</>;
}
