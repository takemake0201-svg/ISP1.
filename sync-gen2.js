/* Snapshot transport, record-level three-way merge. Pure functions. */
(function(root){
const keys=['todos','schedules','routines','memos','history','notices','classes','completedTodoIds'];
const sets=['enabledExtensions','memoLabels'];
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const canon=v=>v===undefined?'undefined':v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canon).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';
const eq=(a,b)=>canon(a)===canon(b);
function index(a){const m=new Map();for(const r of a||[]){if(typeof r?.id!=='string'||!r.id||m.has(r.id))throw Error('不正または重複したID');m.set(r.id,r)}return m}
function normalized(d){const out=clone(d);delete out._revision;delete out._ispBackup;for(const k of keys)out[k]=[...index(out[k]).values()].sort((a,b)=>a.id.localeCompare(b.id));for(const k of sets)out[k]=[...new Set(out[k]||[])].sort();return out}
function replace(d,c,v){if(c.id===null){if(v===undefined)delete d[c.key];else Object.defineProperty(d,c.key,{value:clone(v),enumerable:true,writable:true,configurable:true});return}const a=d[c.key]||[];d[c.key]=a.filter(x=>x.id!==c.id);if(v!==undefined)d[c.key].push(clone(v))}
function merge(base,local,remote){base=normalized(base);local=normalized(local);remote=normalized(remote);const server=clone(remote),device=clone(remote),nextBase=clone(remote),conflicts=[];
function item(key,id,b,l,r,fields){let v,reason; if(eq(l,r))v=l;else if(eq(l,b))v=r;else if(eq(r,b))v=l;else if(fields&&b&&l&&r&&[b,l,r].every(x=>typeof x==='object'&&!Array.isArray(x))){v=Object.create(null);let bad=[];for(const f of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){const get=o=>Object.hasOwn(o,f)?o[f]:undefined;const [x,y,z]=[b,l,r].map(get);let q;if(eq(y,z)||eq(z,x))q=y;else if(eq(y,x))q=z;else{bad.push(f);q=z}if(q!==undefined)v[f]=clone(q)}if(bad.length)reason='同一項目の変更: '+bad.join(', ');else if(key==='schedules'||key==='routines'||key==='classes'||key==='todos'){// related date/time and recurrence fields may require validation as a unit
 const groups=[['date','time','start','end','endDate','endTime','weekday','duration'],['done','completedAt','doneAt']];for(const g of groups){const a=g.filter(f=>!eq(b[f],l[f])),z=g.filter(f=>!eq(b[f],r[f]));if(a.length&&z.length&&g.some(f=>!eq(l[f],r[f])))reason='関連項目の同時変更';}}
}else reason=b===undefined?'同一IDの新規作成':l===undefined||r===undefined?'削除と編集':'同一設定の変更';
const c={key,id,reason,base:clone(b),local:clone(l),remote:clone(r)};if(reason){conflicts.push(c);replace(server,c,r);replace(device,c,l);replace(nextBase,c,b)}else{replace(server,c,v);replace(device,c,v);replace(nextBase,c,v)}}
for(const k of keys){const [b,l,r]=[base,local,remote].map(x=>index(x[k]));for(const id of new Set([...b.keys(),...l.keys(),...r.keys()]))item(k,id,b.get(id),l.get(id),r.get(id),true)}
for(const k of sets){const [b,l,r]=[base,local,remote].map(x=>new Set(x[k]));const v=[...new Set([...b,...l,...r])].filter(x=>l.has(x)===r.has(x)?l.has(x):l.has(x)===b.has(x)?r.has(x):l.has(x)).sort();for(const d of [server,device,nextBase])d[k]=v}
for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){if(keys.includes(k)||sets.includes(k))continue;item(k,null,base[k],local[k],remote[k],k==='notificationSettings')}
// Completion is monotonic across devices, including a stale copy of a task.
const completed=[...new Set([base,local,remote].flatMap(d=>d.completedTodoIds.map(x=>x.id)))];
const completedSet=new Set(completed);
for(const d of [server,device,nextBase]){d.completedTodoIds=completed.map(id=>({id}));d.todos=d.todos.filter(t=>!completedSet.has(t.id));}
return {server,device,nextBase,conflicts:conflicts.filter(c=>c.key!=='completedTodoIds'&&!(c.key==='todos'&&completedSet.has(c.id)))}}
root.ISPCloudGen2={merge,normalized,eq,replace,canon};if(typeof module!=='undefined')module.exports=root.ISPCloudGen2;
})(globalThis);
