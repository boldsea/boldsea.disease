process.env.QUIET='1';process.env.TAIL=process.env.TAIL||'72';
const orig=console.log;console.log=()=>{};
const {s,id,lbl,props}=require('./run.cjs');console.log=orig;
const desc=eid=>{const e=s.maybeById(eid);if(!e)return eid;const b=s.maybeById(e.base);return `${b?b.value:e.base}.${lbl(e.type)}=${JSON.stringify(e.value)}${s.isDeleted(eid)?'(del)':''}`};
function causeOf(ind,prop){const p=props(id(ind))[prop]||[];for(const e of p){console.log(`CAUSE ${ind}.${prop}=${e.value}${s.isDeleted(e.id)?'(del)':''} model=${lbl(e.model)} actor=${lbl(e.actor)} [${(e.cause||[]).length}]`);for(const c of e.cause||[])console.log('     <-',desc(c));}}
function nested(ind,prop){for(const e of props(id(ind))[prop]||[]){const n=props(e.id);console.log(`NESTED ${ind}.${prop}=${e.value}${s.isDeleted(e.id)?'(del)':''}:`,Object.entries(n).map(([k,v])=>k+'='+v.map(x=>x.value+(s.isDeleted(x.id)?'(del)':'')).join('|')).join('; '))}}
module.exports={causeOf,nested,s,id,lbl,props,desc};
if(require.main===module){nested('AKI P1 N1','stage');nested('scr-4','baseline');causeOf('scr-4','priorMin48h');causeOf('scr-4','stageScr');causeOf('AKI P1 N1','stage');causeOf('AKI P1 N1','resolvedAt');}
