import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.95.0";
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
Deno.serve(async req=>{
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 // Scheduled invocations must supply a separate, high-entropy server secret.
 const secret=Deno.env.get("NOTIFICATION_CRON_SECRET");
 if(!secret||req.headers.get("x-ispi-cron-secret")!==secret)return json({error:"Forbidden"},403);
 const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const db=createClient(url,key,{auth:{persistSession:false}});
 const pub=Deno.env.get("VAPID_PUBLIC_KEY")||"",priv=Deno.env.get("VAPID_PRIVATE_KEY")||"",subject=Deno.env.get("VAPID_SUBJECT")||"";
 if(!pub||!priv||!subject)return json({error:"VAPID not configured"},503);
 webpush.setVapidDetails(subject,pub,priv);
 const {data:jobs,error}=await db.rpc("ispi_claim_due_notifications",{batch_size:50});
 if(error)return json({error:"Claim failed"},500);
 let sent=0,failed=0;
 // Best-effort retention on scheduled invocations; no task names or endpoints in history.
 const {error:retentionError}=await db.from("ispi_notification_delivery_history").delete().lt("created_at",new Date(Date.now()-30*86400000).toISOString());
 if(retentionError)console.error("Delivery history retention failed",retentionError.code);
 for(const job of jobs||[]){
  try{
   // Recheck state immediately before dispatch; cancellation may have occurred.
   const {data:current}=await db.from("ispi_notification_jobs").select("*").eq("id",job.id).single();
   if(current?.status!=="processing"||current.updated_at!==job.updated_at)continue;
   const deadline=current.target_at?Date.parse(current.target_at):Date.parse(current.notify_at)+(current.source_type==='todo'?60:30)*60000;
   if(!Number.isFinite(deadline)||deadline<=Date.now()){
    await db.from("ispi_notification_jobs").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",job.id).eq("status","processing").eq("updated_at",current.updated_at);continue;
   }
   const detail=current.detail||{},kind=current.source_type;
   const remaining=Math.max(1,Math.ceil((deadline-Date.now())/60000));
   let title=`【${kind==='todo'?'ToDo':'スケジュール'}】${kind==='todo'?'締切':'開始'}${remaining===1440?'24時間':remaining+'分'}前のお知らせ`;
   const field=(v:unknown,max=160)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,max):'';
   let body=detail.private===true||!detail.name?'ISP-Ⅰを開いて確認してください。':[
    field(detail.name),`${kind==='todo'?'締切':'開始'}：${field(detail.date,10)} ${field(detail.time,5)}`,
    kind==='todo'?'状態：未完了':detail.end?'終了：'+field(detail.end,5):'',detail.location?'場所：'+field(detail.location):'',detail.course?'関連授業：'+field(detail.course):'',detail.note?'備考：'+field(detail.note):''
   ].filter(Boolean).join('\n');
   if(kind==='overdue'){title='【ToDo】締切を超過しました';body=detail.private?'ISP-Ⅰを開いて確認してください。':[field(detail.name),`締切：${field(detail.date,10)} ${field(detail.time,5)}`,'状態：未完了'].filter(Boolean).join('\n');}
   if(kind==='daily'){title='【本日の総合通知】';const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:'未確認';body=detail.private?'ISP-Ⅰを開いて確認してください。':[`対象日：${field(detail.date,10)}`,`本日のスケジュール：${count(detail.scheduleCount)}件`,`本日締切のToDo：${count(detail.dueCount)}件`,`未完了ToDo：${count(detail.openCount)}件`,'※最終同期時点の集計'].join('\n');}
   if(kind==='system'){title='【システム】異常を検知しました';const labels:Record<string,string>={conflict:'クラウド同期の未解決競合',queue:'通知予約の通信・認証エラー',failed:'通知送信失敗',stalled:'通知予約の処理遅延',subscription:'登録端末なし'};body=detail.private?'ISP-Ⅰの障害診断を確認してください。':[(Array.isArray(detail.codes)?detail.codes.filter((c:unknown)=>typeof c==='string'&&Object.hasOwn(labels,c)).map((c:string)=>labels[c]).join('／'):''),'通知管理の障害診断を確認してください。'].filter(Boolean).join('\n');}
   let deviceQuery=db.from("ispi_push_subscriptions").select("id,endpoint,p256dh,auth_key").eq("user_id",job.user_id);
   if(Array.isArray(detail.deviceIds)){
    const ids=detail.deviceIds.filter((id:unknown)=>typeof id==='string'&&/^\d{1,18}$/.test(id)).slice(0,20);
    if(!ids.length){await db.from("ispi_notification_jobs").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",job.id).eq("status","processing").eq("updated_at",current.updated_at);continue;}
    deviceQuery=deviceQuery.in("id",ids);
   }
   const {data:devices,error:devicesError}=await deviceQuery.limit(20);
   if(devicesError)throw devicesError;
   let delivered=0;
   for(const device of devices||[]){
    let attempts=0,httpStatus:number|null=null,result="failed";
    for(let attempt=0;attempt<4;attempt++){
     const {data:check}=await db.from("ispi_notification_jobs").select("status,updated_at").eq("id",job.id).single();
     if(check?.status!=="processing"||check.updated_at!==current.updated_at||Date.now()>=deadline)break;
     attempts++;
     try{
      await webpush.sendNotification({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth_key}},JSON.stringify({type:"reminder",kind:kind==='overdue'?'todo':kind,jobId:job.id,sourceId:current.source_id,title,body}),{TTL:Math.max(0,Math.min(3600,Math.floor((deadline-Date.now())/1000))),timeout:5000});
      delivered++;result="accepted";httpStatus=null;break;
     }catch(e){
      const status=(e as {statusCode?:number}).statusCode;httpStatus=typeof status==='number'?status:null;
      if(status===404||status===410){result="expired_subscription";await db.from("ispi_push_subscriptions").delete().eq("id",device.id).eq("user_id",job.user_id);break;}
      // Retry explicit service rejections only. Unknown network outcome may already have been accepted.
      if(!status||!(status===429||status>=500)||attempt===3)break;
      const delay=1000*2**attempt;
      if(Date.now()+delay>=deadline)break;
      await new Promise(resolve=>setTimeout(resolve,delay));
     }
    }
    if(attempts){const {error:historyError}=await db.from("ispi_notification_delivery_history").insert({user_id:job.user_id,job_id:job.id,source_type:kind,source_id:current.source_id,device_id:device.id,notify_at:current.notify_at,status:result,attempts,http_status:httpStatus});if(historyError)console.error("Delivery history write failed",job.id,historyError.code);}
   }
   const state=delivered?'sent':'failed';
   await db.from("ispi_notification_jobs").update({status:state,updated_at:new Date().toISOString()}).eq("id",job.id).eq("status","processing").eq("updated_at",current.updated_at);
   if(delivered)sent++;else failed++;
  }catch(e){console.error("Dispatch failed",job.id,e);failed++;await db.from("ispi_notification_jobs").update({status:"failed",updated_at:new Date().toISOString()}).eq("id",job.id).eq("status","processing").eq("updated_at",job.updated_at)}
 }
 return json({claimed:(jobs||[]).length,sent,failed});
});
