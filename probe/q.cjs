process.env.QUIET='1';process.env.TAIL='0';
const orig=console.log;console.log=()=>{};
const {s,id,lbl}=require('./run.cjs');console.log=orig;
const q=(e,ind)=>{try{const r=s.query(e,id(ind));console.log(ind,'|',e,'=>',JSON.stringify(r).slice(0,400))}catch(x){console.log(ind,'|',e,'=> THROW',String(x).slice(0,300))}};
for(const e of process.argv.slice(3)) q(e,process.argv[2]);
