const root=require('../replayer/boldsea-root.cjs').boldseaRoot();const fs=require('fs');
const {EventFlowStorage}=require(root+'/packages/eventflow-core/dist/engine/storage');
const {loadGenesisMetaFromText}=require(root+'/packages/eventflow-bsl/dist');
const meta=loadGenesisMetaFromText(fs.readFileSync(root+'/packages/eventflow-core/genesis/genesis-kernel.md','utf8'));
const s=new EventFlowStorage('lease');
const r=s.commitSemanticBslFlowV1Packet(fs.readFileSync(process.argv[2]||root+'/applications/lease-agreement/lease-agreement-app.bsl','utf8'),{genesisMeta:meta,mode:'replay'});
console.log('load ok',r.ok, r.ok?'':JSON.stringify(r).slice(0,400));
for(const a of ['Agreement001','Agreement002','Agreement003']){const i=s.maybeByLabel(a);const o={};for(const e of s.listEvents()){if(e.base!==i.id)continue;const k=s.maybeById(e.type).value;if(['status','lateFee'].includes(k))(o[k]=o[k]||[]).push(e.value+(s.isDeleted(e.id)?'(del)':''))}console.log(a,JSON.stringify(o));}
