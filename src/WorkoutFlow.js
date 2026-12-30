import React, { useEffect, useRef, useState } from 'react';
import { beep, vibrate, fireNotification } from './model';
import { ZoneTwoFlow, zoneTwoLive } from './ZoneTwoFlow';
import { StretchFlow, stretchLive } from './StretchFlow';
import { LiftWorkout, LiftPlanCard } from './LiftWorkout';

function IntervalFlow({ draft, onSave, busy }) {
  const {flow,setFlow} = draft;
  const [now,setNow] = useState(Date.now());
  const [effort,setEffort] = useState('8');
  const [review,setReview] = useState(false);
  const [error,setError] = useState('');
  const timer = flow.timer || { elapsed:0,startedAt:null,running:false };
  const target = (flow.minutes || (flow.mode==='tabata' ? 4 : 10))*60;
  const elapsed = Math.min(target,Math.max(0,(timer.elapsed || 0) + (timer.running ? (now-timer.startedAt)/1000 : 0)));
  const completed = elapsed>=target;
  const cycle = flow.mode==='tabata' ? 30 : 60;
  const workSeconds = flow.mode==='tabata' ? 20 : 15;
  const phaseSeconds = Math.floor(elapsed)%cycle;
  const work = phaseSeconds<workSeconds;
  const phase = completed ? 'Complete' : work ? 'Work' : 'Easy';
  const lastPhase = useRef(phase);
  useEffect(() => {
    if(completed && timer.running) setFlow({...flow,timer:{elapsed:target,startedAt:null,running:false}});
  },[completed,timer.running]);
  useEffect(() => {
    if (!timer.running) return;
    const id=setInterval(()=>setNow(Date.now()),250); return ()=>clearInterval(id);
  },[timer.running]);
  useEffect(() => { if (lastPhase.current!==phase && timer.running) {beep(completed?880:660,.15,.25);vibrate(80);fireNotification(completed?'Session complete':`${phase} interval`,completed?'Return to The Work to record your session.':`${phase} interval started.`);} lastPhase.current=phase; },[phase,timer.running,completed]);
  useEffect(() => {
    if (!timer.running || completed || !navigator.wakeLock) return;
    let lock, active=true;
    const acquire=async()=>{if(document.visibilityState==='visible'){try{const next=await navigator.wakeLock.request('screen');if(active)lock=next;else await next.release();}catch{ /* Screen wake lock is optional. */ }}};
    acquire();document.addEventListener('visibilitychange',acquire);
    return()=>{active=false;document.removeEventListener('visibilitychange',acquire);if(lock)lock.release().catch(()=>{});};
  },[timer.running,completed]);
  const pause = () => setFlow({...flow,timer:{elapsed,startedAt:null,running:false}});
  const begin = () => {setNow(Date.now());setFlow({...flow,timer:{elapsed,startedAt:Date.now(),running:true}});};
  const remaining = Math.max(0,Math.ceil(target-elapsed));
  const clock = value => `${Math.floor(value/60)}:${String(value%60).padStart(2,'0')}`;
  return <section className="engine-card"><span className="engine-label">Conditioning</span><h2>{flow.mode==='tabata' ? 'Tabata intervals' : 'Fast break intervals'}</h2>
    <p className="engine-muted">{flow.mode==='tabata' ? '20 seconds work · 10 seconds easy' : '15 seconds work · 45 seconds easy'}. Choose your pace.</p>
    {!elapsed && !timer.running && <div className="engine-actions" aria-label="Session duration">{(flow.mode==='tabata'?[2,4]:[10,12,15]).map(m => <button className="engine-button" key={m} aria-pressed={target===m*60} onClick={()=>setFlow({...flow,minutes:m})}>{m} min</button>)}</div>}
    <div style={{textAlign:'center',padding:'24px 0'}}><div className="engine-label">{completed ? 'Session complete' : timer.running ? phase : 'Paused'}</div><div className="engine-number" style={{marginTop:8}}>{clock(remaining)}</div><p className="engine-muted">{completed ? 'Review your time and effort below.' : `${Math.ceil((work ? workSeconds : cycle)-phaseSeconds)} sec ${work?'work':'easy'} · round ${Math.floor(elapsed/cycle)+1}`}</p></div>
    {!completed && !review && <div className="engine-actions"><button className="engine-button primary" onClick={timer.running?pause:begin}>{timer.running?'Pause':elapsed?'Resume timer':'Start timer'}</button>{elapsed>0 && <button className="engine-button" onClick={()=>{pause();setReview(true);}}>Finish early</button>}</div>}
    {(review || completed) && <div className="engine-mini"><h3>Record what you did</h3><p>{(elapsed/60).toFixed(1)} minutes completed</p><label className="engine-field">How hard did it feel? (1–10)<input aria-label="Session effort" type="number" min="1" max="10" step="1" value={effort} onChange={e=>setEffort(e.target.value)}/></label>
      {error && <p role="alert">{error}</p>}<button className="engine-button primary" disabled={busy} onClick={async()=>{
        const rpe=Number(effort);if(!Number.isInteger(rpe)||rpe<1||rpe>10||elapsed<6){setError('Record at least 6 seconds and an effort from 1 to 10.');return;}
        await onSave({workout_type:flow.mode==='tabata'?'tabata':'long_interval',duration_min:Math.round(elapsed/6)/10,rpe,notes:flow.mode==='tabata'?'Tabata timer':'Fast break timer'});
      }}>{busy?'Saving…':'Save session'}</button>{!completed && <button className="engine-link" onClick={()=>setReview(false)}>Back to timer</button>}
    </div>}
    <p className="engine-muted">Timer progress is saved on this device. Pause it when you stop training.</p>
  </section>;
}

export function TrainWorkspace({ draft, history, onStart, onStartTimer, onRest, onSaveLift, onStartLift, nextSession, micro, deload, onSkipDeload, onSaveConditioning, onFastBreak, onThrees, onWarmup, onBriskWalk, onLog, onWalk, onDyno, treadmill, age, onSaveZoneTwo, onExitZoneTwo, onExitStretch, onStretched, busy }) {
  const {setFlow} = draft;
  const flow = (draft.flow?.mode==='zone2' && !zoneTwoLive(draft.flow)) || (draft.flow?.mode==='stretch' && !stretchLive(draft.flow)) ? {active:false,mode:'plan'} : draft.flow;
  const [confirmDiscard,setConfirmDiscard] = useState(false);
  const [timerClosed,setTimerClosed] = useState(false);
  const exitTimer = () => {
    setFlow({active:false,mode:'lift'});
    draft.dismissResume();setConfirmDiscard(false);setTimerClosed(true);
  };
  if(flow?.active && flow.mode==='stretch') return <StretchFlow flow={flow} setFlow={setFlow} onExit={onExitStretch} onDone={onStretched}/>;
  if(flow?.active && flow.mode==='zone2') return <ZoneTwoFlow flow={flow} setFlow={setFlow} treadmill={treadmill} age={age} busy={busy} onSave={onSaveZoneTwo} onExit={onExitZoneTwo}/>;
  if(flow?.active && flow.mode==='plan') return <LiftWorkout draft={draft} history={history} onRest={onRest} onSave={onSaveLift} onExit={()=>setFlow({...flow,active:false})} busy={busy}/>;
  if(flow?.active && flow.mode!=='lift') return <><div className="engine-row" style={{marginBottom:12}}><span className="engine-label">{flow.mode==='lift'?'Workout in progress':'Optional timer'}</span>{flow.mode==='lift' ? <button className="engine-link" onClick={()=>setConfirmDiscard(!confirmDiscard)}>Change session</button> : <button className="engine-button" disabled={busy} onClick={exitTimer}>Exit timer</button>}</div>
    {flow.mode!=='lift' && <p className="engine-muted">Exit stops the timer without logging a session.</p>}
    {confirmDiscard && flow.mode==='lift' && <section className="engine-card"><p>Your lift sets stay saved.</p><button className="engine-button" onClick={()=>{setFlow({...flow,active:false});setConfirmDiscard(false);}}>Back to session choices</button></section>}
    <IntervalFlow draft={draft} onSave={onSaveConditioning} busy={busy}/>
  </>;
  return <>{timerClosed && <p className="engine-muted" role="status">Timer closed. No session was logged.</p>}
    <LiftPlanCard history={history} nextSession={nextSession} micro={micro} deload={deload} onSkipDeload={onSkipDeload} onStart={onStartLift} resumeSession={flow && flow.mode==='plan' && !flow.active && flow.entries && flow.session ? flow.session : null} onResume={()=>setFlow({...flow,active:true})}/>
    <section className="engine-card"><span className="engine-label">Fast breaks</span><h2>10 sprints</h2><p className="engine-muted">Sprint, then walk back to your starting spot. Repeat 10 times.</p><div className="engine-actions"><button className="engine-button primary" onClick={onFastBreak}>Log 10 sprints</button></div></section>{onWarmup && <section className="engine-card"><span className="engine-label">Before you play</span><h2>Basketball Game Warm-Up</h2><p className="engine-muted">10 minutes · 4 phases. Use the timer or go at your own pace.</p><div className="engine-actions"><button className="engine-button primary" onClick={onWarmup}>Start warm-up</button></div></section>}{onThrees && <section className="engine-card"><span className="engine-label">Shooting</span><h2>100 threes</h2><p className="engine-muted">Take 100 three-point shots and record how many went in.</p><div className="engine-actions"><button className="engine-button primary" onClick={onThrees}>Log 100 threes</button></div></section>}<section className="engine-card"><span className="engine-label">Build your Engine</span><h2>Choose your session</h2><p className="engine-muted">Log training you’ve already completed.</p><div className="engine-actions"><button className="engine-button primary" onClick={()=>onLog('tabata')}>Log Tabata</button></div><div className="engine-actions"><button className="engine-button" onClick={()=>onLog('game')}>Log basketball</button>{onBriskWalk && <button className="engine-button" onClick={onBriskWalk}>Log brisk walk</button>}<button className="engine-button" onClick={onWalk}>Log easy walk</button><button className="engine-button" onClick={()=>onLog('long_interval')}>Log conditioning</button></div></section>
    <details className="engine-card"><summary style={{minHeight:44,cursor:'pointer'}}>Optional timers</summary><p className="engine-muted">Only open these when you want a guided clock. You can exit at any time.</p><div className="engine-actions"><button className="engine-button" onClick={()=>{setTimerClosed(false);onStartTimer('long_interval');}}>Fast break timer</button><button className="engine-button" onClick={()=>{setTimerClosed(false);onStartTimer('tabata');}}>Tabata timer</button></div></details>
    <details className="engine-card" id="conditioning-test"><summary style={{minHeight:44,cursor:'pointer'}}>Conditioning test · 12 minutes</summary>{onDyno}</details>
  </>;
}
