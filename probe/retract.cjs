const root=require('../replayer/boldsea-root.cjs').boldseaRoot();const fs=require('fs');
const {EventFlowStorage}=require(root+'/packages/eventflow-core/dist/engine/storage');
const {loadGenesisMetaFromText}=require(root+'/packages/eventflow-bsl/dist');
const meta=loadGenesisMetaFromText(fs.readFileSync(root+'/packages/eventflow-core/genesis/genesis-kernel.md','utf8'));
const s=new EventFlowStorage('r');
const ap=(t,m)=>{const r=s.commitSemanticBslFlowV1Packet(t,{genesisMeta:meta,mode:m});if(!r.ok)console.log(JSON.stringify(r).slice(0,500));};
ap(`Concept: Individual: RT
Attribute: Individual: rx
: DataType: Numeric
Attribute: Individual: ry
: DataType: Numeric
Attribute: Individual: rflag
: DataType: Boolean
RT: Model: RTModel
: Attribute: rx
: Attribute: ry
:: SetValue: $$.rx > 5 ? $$.rx : undefined
: Attribute: rflag
:: SetValue: $$.rx > 5 ? true : undefined`,'replay');
const show=l=>{const i=s.maybeByLabel('R1');const o={};for(const e of s.listEvents()){if(e.base!==i.id)continue;const k=s.maybeById(e.type).value;(o[k]=o[k]||[]).push(e.value+(s.isDeleted(e.id)?'(del)':''))}console.log(l,JSON.stringify(o))};
ap(`RT: Individual: R1\n: Model: RTModel\n: rx: 6`,'authoring');show('rx=6');
ap(`RT: Individual: R1\n: Model: RTModel\n: rx: 3`,'authoring');show('rx=3');
