// This module runs in a dedicated worker. No access to the host UI or chat history.
// Resolve names once on a private search copy. Profiles, changes of speaker,
// dialogue, opinions and relationships all receive the same spelling.
const titles = {雷:'雷电将军',草:'纳西妲',风:'温迪',岩:'钟离',火:'玛薇卡',水:'芙宁娜'};
const deity = /(?<!前任|前代|历代|上代|初代|先代|上一任|上一代|旧|前|真·|致)([雷草风岩火水])(?:之)?神(?!大人|瞳|像|雕像|杂烩菜|之瞳|之像|之眼|之心|周本|副本|材料|芙卡洛斯|厄歌莉娅|大慈树王|巴尔(?!泽布)|雷电真|王座|的神座|龙王|兽|殿|庙|秘境|祭坛|的瞳|的雕像)/gu;
const ei = /(^|[\s，。,！？!?：:「“、]|遇见|看见|邀请|问问|我问|去找|我找|喊来|带着|请来|和|与|跟)影(?=$|[\s，。,！？!?：:」”、]|和|与|跟|在|说|看着|走|喜欢|不会|会做|会下厨|穿|今天|早安|晚安|来到|拿起|逛街|做饭|下厨)/gu;
function searchText(text) {
    return String(text).trim().replaceAll('\x01',' ')
        // Older forms like "稻妻的雷神" are also literal name keys.
        // Keep them from matching a collectible, statue or weekly boss.
        .replace(/(稻妻的?|须弥|纳塔)(?=(?:雷|草|火)神(?:瞳|像|雕像|周本|副本|之瞳|之像))/gu,'$1 ')
        .replace(deity,(_,element)=>titles[element])
        .replace(ei,'$1雷电将军');
}

export function makeIndex(catalog) {
    const {rows,terms,actors,schema,voiceRows}=catalog;
    if(schema!==3 || rows.length!==8478 || voiceRows!==9047)throw new Error('资料版本不匹配');
    const compiled=new Array(terms.length);
    const named=new Map(Object.keys(actors).map(name=>[name,[]]));
    const generic=[];
    for(let id=0;id<rows.length;id++){
        const name=rows[id][7];
        (name?named.get(name):generic).push(id);
    }
    // Evaluate each shared pattern once for each scan depth and request.
    const seen=Array.from({length:5},()=>new Uint32Array(terms.length));
    const matched=Array.from({length:5},()=>new Uint8Array(terms.length));
    let stamp=0,last=null,answer=null;
    return function select(messages) {
        const lines=messages.slice(-4);
        if(last && lines.length===last.length && lines.every((x,i)=>x===last[i]))return answer;
        if(++stamp>=0xffffffff){stamp=1;for(const row of seen)row.fill(0);}
        const buf=[''];
        const rev=lines.map(searchText).reverse();
        for(let i=1;i<=4;i++)buf.push('\x01'+rev.slice(0,i).join('\n\x01'));
        function any(keys,depth){
            for(const k of keys){
                if(seen[depth][k]!==stamp){
                    if(compiled[k]===undefined){
                        const raw=terms[k];
                        compiled[k]=raw.startsWith('/') && raw.endsWith('/') ? new RegExp(raw.slice(1,-1)) : raw;
                    }
                    const t=compiled[k];
                    matched[depth][k]=typeof t==='string' ? buf[depth].includes(t) : t.test(buf[depth]);
                    seen[depth][k]=stamp;
                }
                if(matched[depth][k])return true;
            }
            return false;
        }
        const ids=[];
        function scan(list){
            for(const id of list){
                const r=rows[id],d=r[3];
                if(r[4].length && !any(r[4],d))continue;
                if(r[5].length && !any(r[5],d))continue;
                ids.push(id);
            }
        }
        scan(generic);
        for(const [name,group] of named)if(any(actors[name],3))scan(group);
        ids.sort((a,b)=>rows[b][2]-rows[a][2] || a-b);
        const taken=new Set(),chosen=[];
        for(const uid of ids){
            const [comment,content,order,,, ,group]=rows[uid];
            if(group && taken.has(group))continue;
            if(group)taken.add(group);
            chosen.push({uid,comment,content,order});
        }
        last=lines;
        return answer=chosen;
    };
}
