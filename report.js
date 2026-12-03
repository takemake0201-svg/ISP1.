'use strict';
const ReportModel=(()=>{
 const date=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 const add=(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return date(d)};
 const end=c=>{const [h,m]=c.start.split(':').map(Number),v=h*60+m+Number(c.duration);return `${String(Math.floor(v/60)%24).padStart(2,'0')}:${String(v%60).padStart(2,'0')}`};
 const due=(c,t,d)=>{const x={...c,...t};return x.dueWeekday==null||x.dueWeekday===''?{date:add(d,Number(x.dueDays??7)),time:'23:59'}:{date:add(d,(Number(x.dueWeekday)-Number(c.weekday)+7)%7),time:x.dueTime||'23:59'}};
 function build(data,d,includeDone=false,now=new Date()){
  const schedules=(data.schedules||[]).filter(s=>s.date===d||s.date===add(d,-1)&&s.endTime&&s.endTime<s.time).map(s=>({...s}));
  const all=(data.todos||[]),todos=all.filter(t=>includeDone||!t.done), daily=new Map();
  for(const t of todos)if(t.date===d||t.plannedDate===d||t.id?.startsWith('class-todo-')&&t.id.includes('-'+d+'-'))daily.set(t.id,t);
  for(const c of data.classes||[]){if(c.held||!c.start||Number(c.weekday)!==new Date(d+'T12:00:00').getDay()||d<(c.registeredAt||date(now)))continue;
   const sid='class-schedule-'+c.id+'-'+d;if(c.toSchedule&&!schedules.some(s=>s.id===sid))schedules.push({id:sid,title:c.name,date:d,time:c.start,endTime:end(c),note:'授業登録からの推定予定'});
   if(!c.toTodo)continue;for(const t of Array.isArray(c.tasks)?c.tasks:c.hasHomework?[{id:'legacy',name:c.homework||'',dueWeekday:c.dueWeekday,dueTime:c.dueTime,dueDays:c.dueDays}]:[]){if(!t.name?.trim())continue;const id='class-todo-'+c.id+'-'+d+'-'+t.id;if(all.some(x=>x.id===id))continue;daily.set(id,{id,title:c.name,note:t.name,...due(c,t,d),predicted:true});}
  }
  const sort=(a,b)=>((a.date||'9999')+(a.time||'23:59')).localeCompare((b.date||'9999')+(b.time||'23:59'));
  const items=[...daily.values()].sort(sort);return {schedules:schedules.sort(sort),daily:items,due:[...new Map([...todos,...items].filter(t=>t.date===d).map(t=>[t.id,t])).values()].sort(sort),overdue:todos.filter(t=>!t.done&&t.date&&t.date<d).sort(sort)};
 }
 return {date,build};
})();
if(typeof module!=='undefined')module.exports=ReportModel;
