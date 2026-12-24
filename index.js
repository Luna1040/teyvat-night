// Only listen to the host's World Info load event. No keyboard handlers, timers for polling, or DOM observers.
const api=globalThis.SillyTavern;
const ctx=api?.getContext?.();
const hook=(ctx?.eventTypes??ctx?.event_types)?.WORLDINFO_ENTRIES_LOADED;
const marker='local-zh-v3';
const book='提瓦特夜话·按需资料 3.2';
let worker,serial=0,told=false,failed=false;
const pending=new Map();
function inform(ok,s){
    if(ok? told : failed)return;
    if(ok)told=true;else failed=true;
    console[ok?'info':'warn']('[提瓦特夜话] '+s);
    globalThis.toastr?.[ok?'info':'warning']?.(s,'提瓦特夜话');
}
function active(c){
    if(!c || (c.groupId!=null && c.groupId!=='' && c.groupId!==false) || c.characterId==null)return false;
    const card=c.characters?.[c.characterId]?.data;
    return card?.extensions?.teyvat_night===marker;
}
function stop(){
    worker?.terminate();worker=undefined;
    for(const q of pending.values()){clearTimeout(q.timer);q.resolve(null);}
    pending.clear();
}
function fail(){
    stop();
    inform(false,'未能读取随行世界书。请在扩展管理中确认「提瓦特夜话」安装完整，更新后刷新页面。');
}
function query(messages){
    if(!worker){
        worker=new Worker(new URL('./worker.js?v=3.2.0',import.meta.url),{type:'module',name:'TeyvatNight'});
        worker.onerror=fail;
        worker.onmessageerror=fail;
        worker.onmessage=({data})=>{
            if(data.error){fail();return;}
            const item=pending.get(data.id);
            if(!item)return;
            pending.delete(data.id);
            clearTimeout(item.timer);
            item.resolve(data.entries);
        };
    }
    const id=++serial;
    return new Promise(resolve=>{
        const timer=setTimeout(fail,10000);
        pending.set(id,{resolve,timer});
        worker.postMessage({id,messages});
    });
}
function lastMessages(c){
    const list=[],chat=c.chat??[];
    for(let i=chat.length-1;i>=0 && list.length<4;i--){
        const m=chat[i];
        if(!m || m.is_system || typeof m.mes!=='string' || !m.mes.trim())continue;
        list.push(m.mes);
    }
    return list.reverse();
}
async function onLore(payload){
    if(!Array.isArray(payload?.characterLore))return;
    const c=api.getContext();
    if(!active(c)){if(worker)stop();return;}
    if(failed)return;
    if(payload.characterLore.some(x=>x.world===book))return;
    const id=c.characterId,chatId=c.chatId;
    const messages=lastMessages(c);
    try{
        const rows=await query(messages);
        const now=api.getContext();
        if(!rows || !active(now) || now.characterId!==id || now.chatId!==chatId)return;
        const current=lastMessages(now);
        if(current.length!==messages.length || current.some((x,i)=>x!==messages[i]))return;
        for(const row of rows){
            payload.characterLore.push({
                uid:row.uid,world:book,comment:row.comment,content:row.content,order:row.order,
                position:1,constant:true,key:[],keysecondary:[],selective:false,
                excludeRecursion:true,preventRecursion:true,delayUntilRecursion:false,
                probability:100,useProbability:false,disable:false,ignoreBudget:false,
                group:'',scanDepth:1,matchWholeWords:false,displayIndex:row.uid,
            });
        }
        inform(true,'随行世界书已就绪（3.2.0）。本次匹配 '+rows.length+' 条。');
    }catch{fail();}
}
if(ctx?.eventSource && hook){
    ctx.eventSource.on(hook,onLore);
}else{
    inform(false,'当前酒馆缺少世界书加载事件，可以使用免插件小卡。');
}
