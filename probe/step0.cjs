// Step 0, gate V0: three patients with current creatinine 2.0 mg/dL (document 03, step 0)
//  A — baseline 1.0 5 days before; B — CKD, outpatient 1.9 30 days before; C — no history
const {s,apply,fs,dir}=require('./load.cjs');
const orig=console.log;console.log=()=>{};
const policy=process.env.POLICY||'min7d';
apply(fs.readFileSync(dir+'/'+(process.env.APP||'app-v2.bsl'),'utf8'),'replay','app');
apply(fs.readFileSync(dir+'/'+(process.env.INIT||'init-v2.bsl'),'utf8').replace('baselinePolicy: min7d','baselinePolicy: '+policy),'replay','init');
const id=l=>s.maybeByLabel(l).id;const lbl=x=>{const e=s.maybeById(x);return e?(e.value??x):x};
const H=3600e3,D=24*H,T0=Date.parse('2150-03-10T00:00:00.000Z');const iso=ms=>new Date(ms).toISOString();
const as=(a,t,l)=>{s.actor=id(a);return apply(t,'authoring',l)};
const tick=t=>as('clock',`Clock: Individual: Sim Clock\n: Model: Model Clock\n: now: ${iso(t)}`,'tick');
const obs=(n,p,t,v,set)=>as('feed',`Observation: Individual: ${n}\n: Model: Model Creatinine\n: patient: ${p}\n: observedAt: ${iso(t)}\n: availableAt: ${iso(t+2*H)}\n: setting: ${set}\n: value: ${v}`,n);
tick(T0-31*D);
for(const p of ['PA','PB','PC'])as('feed',`Patient: Individual: ${p}\n: Model: Model Patient\n: admittedAt: ${iso(T0-6*D)}`,p);
obs('a-1','PA',T0-5*D,1.0,'inpatient');
obs('b-1','PB',T0-30*D,1.9,'outpatient');
tick(T0+2*H);
obs('a-2','PA',T0,2.0,'inpatient');obs('b-2','PB',T0,2.0,'inpatient');obs('c-1','PC',T0,2.0,'inpatient');
console.log=orig;
const keys=['value','n48h','n7d','priorMin48h','baselineMin7d','baseline','ratio','absRiseMet','assessment','missing','stageScr'];
for(const n of ['a-2','b-2','c-1']){const o={};for(const e of s.listEvents()){if(e.base!==id(n)||s.isDeleted(e.id))continue;const k=lbl(e.type);if(keys.includes(k))(o[k]=o[k]||[]).push(e.value)}
 const m=s.listEvents().find(e=>e.base===id(n)&&lbl(e.type)==='baseline'&&!s.isDeleted(e.id));const meth=m&&s.listEvents().find(e=>e.base===m.id&&!s.isDeleted(e.id));
 orig(policy,n,JSON.stringify(o),meth?'method='+meth.value:'');}
orig('cases:',s.listConceptIndividuals(id('AKICase')).map(c=>c.value).join(', ')||'—');
