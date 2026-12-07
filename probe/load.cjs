const root=require('../replayer/boldsea-root.cjs').boldseaRoot();
const fs=require('fs');
const {EventFlowStorage}=require(root+'/packages/eventflow-core/dist/engine/storage');
const {loadGenesisMetaFromText}=require(root+'/packages/eventflow-bsl/dist');
const meta=loadGenesisMetaFromText(fs.readFileSync(root+'/packages/eventflow-core/genesis/genesis-kernel.md','utf8'));
const dir=__dirname;
const s=new EventFlowStorage('aki');
function apply(text,mode,label){const r=s.commitSemanticBslFlowV1Packet(text,{genesisMeta:meta,mode});
 if(!r.ok){console.log('FAIL',label,JSON.stringify(r.errors||r,null,1).slice(0,3000));process.exit(1)} console.log('OK',label,(r.events||[]).length);return r;}
module.exports={s,apply,meta,fs,dir};
if(require.main===module){const mode=process.argv[2]||'replay';apply(fs.readFileSync(dir+'/'+(process.env.APP||'app.bsl'),'utf8'),mode,'app');apply(fs.readFileSync(dir+'/'+(process.env.INIT||'init.bsl'),'utf8'),mode,'init');}
