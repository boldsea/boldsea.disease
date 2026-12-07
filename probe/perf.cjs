const {s,apply,fs,dir}=require('./load.cjs');
const orig=console.log;console.log=()=>{};
apply(fs.readFileSync(dir+'/'+(process.env.APP||'app.bsl'),'utf8'),'replay','app');apply(fs.readFileSync(dir+'/'+(process.env.INIT||'init.bsl'),'utf8'),'replay','init');
const id=l=>s.maybeByLabel(l).id;const H=3600e3,T0=Date.parse('2150-03-01T00:00:00.000Z');const iso=ms=>new Date(ms).toISOString();
function as(a,t,l){s.actor=id(a);return apply(t,'authoring',l);}
as('feed',`Patient: Individual: P1\n: Model: Model Patient\n: admittedAt: ${iso(T0)}`,'p');
as('feed',`Observation: Individual: w1\n: Model: Model Weight\n: patient: P1\n: observedAt: ${iso(T0)}\n: availableAt: ${iso(T0)}\n: value: 70`,'w');
const HOURS=+process.env.HOURS||120; let t0=Date.now(), last=t0, ev0=s.listEvents().length;
for(let h=1;h<=HOURS;h++){const t=T0+h*H;
 as('clock',`Clock: Individual: Sim Clock\n: Model: Model Clock\n: now: ${iso(t)}`,'tick');
 const uo=(h>40&&h<70)?20:60;
 as('feed',`Observation: Individual: uo-${h}\n: Model: Model UrineOutput\n: patient: P1\n: observedAt: ${iso(t)}\n: availableAt: ${iso(t)}\n: value: ${uo}`,'uo');
 if(h%12==0) as('feed',`Observation: Individual: scr-${h}\n: Model: Model Creatinine\n: patient: P1\n: observedAt: ${iso(t)}\n: availableAt: ${iso(t+2*H)}\n: value: ${h<36?1.0:h<80?1.0+0.02*(h-36):1.5}`,'scr');
 if(h%24==0){orig(`h=${h} events=${s.listEvents().length-ev0} dayMs=${Date.now()-last}`);last=Date.now();}
}
orig('total ms',Date.now()-t0);
const lbl=x=>{const e=s.maybeById(x);return e?(e.value??x):x};
const p={};for(const e of s.listEvents()){if(e.base!==id('uo-60'))continue;(p[lbl(e.type)]=p[lbl(e.type)]||[]).push(e.value+(s.isDeleted(e.id)?'(del)':''))}orig('uo-60',JSON.stringify(p));
orig('cases',s.listConceptIndividuals(id('AKICase')).map(c=>c.value));
if(process.env.SHOWCASE){const c=s.listConceptIndividuals(id('AKICase'))[0];const o={};for(const e of s.listEvents()){if(e.base!==c.id)continue;const k=lbl(e.type);if(['onsetObservation','onsetAt','onsetNotBefore','stage','caseBaseline','resolvedAt','lastAbnormalAt'].includes(k))(o[k]=o[k]||[]).push(e.value+(s.isDeleted(e.id)?'(del)':''))}orig(c.value,'actor',lbl(c.actor),JSON.stringify(o));}
