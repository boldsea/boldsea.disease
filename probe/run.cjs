const {s,apply,fs,dir}=require('./load.cjs');
apply(fs.readFileSync(dir+'/'+(process.env.APP||'app.bsl'),'utf8'),'replay','app');
apply(fs.readFileSync(dir+'/'+(process.env.INIT||'init.bsl'),'utf8'),'replay','init');
const id=l=>s.maybeByLabel(l).id;
const lbl=x=>{const e=s.maybeById(x);return e?(e.value??x):x};
const H=3600e3, T0=Date.parse('2150-03-01T00:00:00.000Z');
const iso=ms=>new Date(ms).toISOString();
function as(actor,text,label){s.actor=id(actor);return apply(text,'authoring',label);}
as('feed',`Patient: Individual: P1\n: Model: Model Patient\n: admittedAt: ${iso(T0)}`,'patient');
// [hourObserved, value, labDelayHours]
const series=JSON.parse(process.env.SERIES||'[[0,1.0,2],[24,1.1,2],[48,1.6,2],[60,2.3,3],[84,1.6,2],[108,1.2,2],[132,1.1,2],[156,1.05,2]]');
let n=0; const items=series.map(([h,v,d])=>({n:++n,obs:T0+h*H,av:T0+(h+d)*H,v})).sort((a,b)=>a.av-b.av);
let clockT=T0;
function tick(t){as('clock',`Clock: Individual: Sim Clock\n: Model: Model Clock\n: now: ${iso(t)}`,'tick '+iso(t));}
const quiet=process.env.QUIET; const orig=console.log; 
for(const it of items){ if(quiet) console.log=()=>{}; while(clockT+H< it.av){clockT+=H;tick(clockT);} clockT=it.av; tick(clockT);
 as('feed',`Observation: Individual: scr-${it.n}\n: Model: Model Creatinine\n: patient: P1\n: observedAt: ${iso(it.obs)}\n: availableAt: ${iso(it.av)}\n: setting: inpatient\n: value: ${it.v}`,'scr-'+it.n); console.log=orig;}
const endT=clockT+Number(process.env.TAIL||72)*H; if(quiet) console.log=()=>{}; while(clockT<endT){clockT+=H;tick(clockT);} console.log=orig;
function props(base){const out={};for(const e of s.listEvents()){if(e.base!==base)continue;const k=lbl(e.type);(out[k]=out[k]||[]).push(e)}return out}
function show(label,keys){const b=id(label);const p=props(b);console.log('==',label);for(const [k,es] of Object.entries(p)){if(keys&&!keys.includes(k))continue;console.log('  ',k,'=',es.map(e=>JSON.stringify(e.value)+(s.isDeleted(e.id)?'(del)':'')+' a:'+lbl(e.actor)).join(' | '))}}
module.exports={s,id,lbl,props,show,iso};
if(require.main===module){
 for(const it of items) show('scr-'+it.n,['value','priorMin48h','rise48h','absRiseMet','baselineMin7d','baseline','ratio','assessment','missing','stageScr','caseLabel','openCase','patientLabel']);
 const cases=s.listConceptIndividuals(id('AKICase'));console.log('AKICase individuals:',cases.map(c=>c.value+' actor:'+lbl(c.actor)));
 for(const c of cases) show(c.value);
}
