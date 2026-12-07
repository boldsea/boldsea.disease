process.env.SERIES=JSON.stringify([[0,1.0,2],[24,1.0,2],[40,1.5,30],[48,1.4,2],[60,2.1,2]]);
const {causeOf,nested,s,id,lbl,props}=require('./c.cjs');
const {show}=require('./run.cjs');
for(const n of [3,4,5]) show('scr-'+n,['value','priorMin48h','rise48h','absRiseMet','ratio','stageScr']);
const cases=s.listConceptIndividuals(id('AKICase'));console.log(cases.map(c=>c.value));
show('AKI P1 N1',['stage','onsetObservation','onsetAt','onsetNotBefore','caseBaseline','creatinineEvidence']);nested('AKI P1 N1','stage');
