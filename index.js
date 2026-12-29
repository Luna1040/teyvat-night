// Only listen to the host's World Info load event. No keyboard handlers, timers for polling, or DOM observers.
const api=globalThis.SillyTavern;
const ctx=api?.getContext?.();
const hook=(ctx?.eventTypes??ctx?.event_types)?.WORLDINFO_ENTRIES_LOADED;
const version='3.3.0';
let worker,serial=0,told=false,failed=false,packed=null;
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
    const marker=card?.extensions?.teyvat_night;
    if(marker==='local-zh-v3')return 'teyvat';
    if(marker==='portable-zh-v1')return 'portable';
    return false;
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
function query(messages,meta){
    const load=!worker;
    if(!worker){
        worker=new Worker(new URL('./worker.js?v=3.3.0',import.meta.url),{type:'module',name:'TeyvatNight'});
        const current=worker;
        worker.onerror=()=>{if(current===worker)fail();};
        worker.onmessageerror=worker.onerror;
        worker.onmessage=({data})=>{
            if(current!==worker)return;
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
        worker.postMessage({id,messages,meta,portable:load?packed:undefined});
    });
}
function lastMessages(c){
    const list=[],chat=c.chat??[],roles=[];
    let persona='';
    for(let i=chat.length-1;i>=0 && list.length<24;i--){
        const m=chat[i];
        if(!m || m.is_system || typeof m.mes!=='string' || !m.mes.trim())continue;
        if(!persona&&m.is_user)persona=m.name;
        const text=m.mes;
        list.push(list.length>=4&&text.length>2200?text.slice(0,650)+'…'+text.slice(-1550):text);
        roles.push(m.is_user===false?'a':'u');
    }
    return {messages:list.reverse(),meta:{mask:roles.reverse().join(''),persona:String(c.name1||persona||'').slice(0,32)}};
}
async function onLore(payload){
    if(!Array.isArray(payload?.characterLore))return;
    const c=api.getContext();
    const mode=active(c);
    if(!mode){if(worker)stop();packed=null;told=failed=false;return;}
    const asset=mode==='portable'?c.characters[c.characterId].data.extensions.night_atlas:null;
    if(asset!==packed){stop();packed=asset;told=failed=false;}
    const label=mode==='portable'?'随行图志':'提瓦特夜话';
    const book=label+'·按需资料 '+version;
    if(mode==='portable'&&(!asset||typeof asset!=='string')){fail();return;}
    if(failed)return;
    if(payload.characterLore.some(x=>x.world===book))return;
    const id=c.characterId,chatId=c.chatId;
    const {messages,meta}=lastMessages(c);
    try{
        const rows=await query(messages,meta);
        const now=api.getContext();
        if(!rows || active(now)!==mode || asset!==packed || now.characterId!==id || now.chatId!==chatId)return;
        const current=lastMessages(now);
        if(current.meta.mask!==meta.mask||current.meta.persona!==meta.persona||current.messages.length!==messages.length || current.messages.some((x,i)=>x!==messages[i]))return;
        for(const row of rows){
            payload.characterLore.push({
                uid:row.uid,world:book,comment:row.comment,content:row.content,order:row.order,
                position:1,constant:true,key:[],keysecondary:[],selective:false,
                excludeRecursion:true,preventRecursion:true,delayUntilRecursion:false,
                probability:100,useProbability:false,disable:false,ignoreBudget:false,
                group:'',scanDepth:1,matchWholeWords:false,displayIndex:row.uid,
            });
        }
        const scene=rows.find(r=>r.comment.startsWith('互动｜'))?.comment.slice(3);
        inform(true,'随行世界书已就绪（'+version+'）。本次匹配 '+rows.length+' 条。'+(scene?'当前场景 '+scene:''));
    }catch{fail();}
}
if(ctx?.eventSource && hook){
    ctx.eventSource.on(hook,onLore);
}else{
    inform(false,'当前酒馆缺少世界书加载事件，可以使用免插件小卡。');
}
