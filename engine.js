// This module runs in a dedicated worker. No access to the host UI or chat history.
// Resolve names once on a private search copy. Profiles, changes of speaker,
// dialogue, opinions and relationships all receive the same spelling.
const titles = {雷:'雷电将军',草:'纳西妲',风:'温迪',岩:'钟离',火:'玛薇卡',水:'芙宁娜'};
const deity = /(?<!前任|前代|历代|上代|初代|先代|上一任|上一代|旧|前|真·|致)([雷草风岩火水])(?:之)?神(?!大人|瞳|像|雕像|杂烩菜|之瞳|之像|之眼|之心|周本|副本|材料|芙卡洛斯|厄歌莉娅|大慈树王|巴尔(?!泽布)|雷电真|王座|的神座|龙王|兽|殿|庙|秘境|祭坛|的瞳|的雕像)/gu;
const ei = /(^|[\s，。,！？!?：:「“、]|遇见|看见|邀请|怎么看|觉得|看着|给|关于|评价|提起|问问|我问|去找|我找|喊来|带着|请来|和|与|跟)影(?=$|[\s，。,！？!?：:」”、]|和|与|跟|在|说|看着|走|怎么样|一起|去|想喝|想吃|喜欢|不会|会做|会下厨|穿|今天|早安|晚安|来到|拿起|逛街|做饭|下厨)/gu;
function searchText(text) {
    return String(text).trim().replaceAll('\x01',' ')
        // Older forms like "稻妻的雷神" are also literal name keys.
        // Keep them from matching a collectible, statue or weekly boss.
        .replace(/(稻妻的?|须弥|纳塔)(?=(?:雷|草|火)神(?:瞳|像|雕像|周本|副本|之瞳|之像))/gu,'$1 ')
        .replace(deity,(_,element)=>titles[element])
        .replace(ei,'$1雷电将军');
}

// Follow-ups may name only the person being discussed, e.g. "你怎么看胡桃？".
const followup=/^(?:[^\x01\n：:]{1,18}[：:]\s*)?[“「『\s]*(?:你|您|她|他|我想问问你|那你|那您|那么|所以|关于|说到|说起|提起|对|至于|还有|能|问起|认识|见过|聊聊|知道|怎样看|谈谈|如何看|再|讲讲|想听|说说|告诉我|听说|觉得|评价|怎么看|是否|可以)/u;

export function makeIndex(catalog) {
    const {rows,terms,actors,schema,voiceRows}=catalog;
    if(schema!==4 || rows.length!==8478 || voiceRows!==9047)throw new Error('资料版本不匹配');
    const compiled=new Array(terms.length);
    const named=new Map(Object.keys(actors).map(name=>[name,{profile:null,scenes:[],opinions:[]}]));
    const generic=[], pairs=[], items=[];
    const usesNames=rows.map(([label])=>label.startsWith('档案｜')||label.includes('｜人物评价·')||label.includes('｜谈心·')||label.endsWith('｜心意·生日'));
    for(let id=0;id<rows.length;id++){
        const name=rows[id][7], label=rows[id][0];
        if(/^料理｜(?:冰淇淋|糖雕)·/u.test(label)){
            for(const k of rows[id][4])if(!terms[k].includes('的'))items.push(terms[k]);
        }
        if(label.startsWith('人物｜')) named.get(label.slice(3)).profile=id;
        else if(label.startsWith('关系｜')) pairs.push([id,...label.slice(3).split(' × ')]);
        else if(!name) generic.push(id);
        else if(label.includes('｜人物评价·')) named.get(name).opinions.push(id);
        else named.get(name).scenes.push(id);
    }
    // Keep the complete item and boss names for world lookup only.
    const nonActors=new RegExp([...items.filter(s=>/^[一-鿿·]+$/u.test(s)),'「(?:公子|仆人)」·征讨','「?(?:公子|仆人|阿蕾奇诺|达达利亚|雷电将军|散兵)」?周本'].join('|'),'gu');
    const patterns=Object.entries(actors).map(([name,ids])=>{
        const list=ids.map(i=>terms[i]).map(s=>s.startsWith('/')?s.slice(1,-1):s.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&'));
        return {name,match:new RegExp(list.join('|'),'u'),...named.get(name)};
    });
    // Evaluate each shared pattern once for each scan depth and request.
    const seen=Array.from({length:6},()=>new Uint32Array(terms.length));
    const matched=Array.from({length:6},()=>new Uint8Array(terms.length));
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
        const ids=[],rank=new Map();
        // Resolve the cast once, using the same alias rules everywhere.
        const dialogue=rev.map(text=>text.replace(nonActors,' '));
        const cast=dialogue.map(text=>patterns.filter(p=>p.match.test(text)));
        // Resolve a nickname in directed questions, without changing topic
        // keywords, place names or the text actually sent by the user.
        let direct=dialogue[0]??'';
        for(const p of cast[0]??[]){
            const hit=p.match.exec(direct);
            if(hit && !hit[0].includes(p.name) && !direct.includes(p.name)){
                direct=direct.slice(0,hit.index)+p.name+direct.slice(hit.index+hit[0].length);
            }
        }
        buf[5]='\x01'+direct;
        const recent=cast.slice(0,3).find(x=>x.length)??[];
        for(let i=0;i<cast.length;i++)for(const {profile} of cast[i]){
            if(rank.has(profile))continue;
            rank.set(profile,rows[profile][2]-i);
            ids.push(profile);
        }
        function scan(list){
            for(const id of list){
                const r=rows[id],d=r[3];
                if(r[4].length && !any(r[4],d))continue;
                if(r[5].length && !any(r[5],usesNames[id]?5:d))continue;
                ids.push(id);
            }
        }
        scan(generic);
        const present=new Set(cast.slice(0,3).flat().map(p=>p.name));
        for(const [id,x,y] of pairs)if(present.has(x)&&present.has(y))ids.push(id);
        for(const p of recent){scan(p.scenes);scan(p.opinions);}
        if(cast[0]?.length && followup.test(rev[0])){
            const previous=cast.slice(1,3).find(x=>x.length)??[];
            for(const p of previous)if(!recent.includes(p))scan(p.opinions);
        }
        const priority=id=>rank.get(id)??rows[id][2];
        ids.sort((a,b)=>priority(b)-priority(a) || a-b);
        const taken=new Set(),chosen=[];
        for(const uid of ids){
            const [comment,content,,,,,group]=rows[uid];
            if(group && taken.has(group))continue;
            if(group)taken.add(group);
            chosen.push({uid,comment,content,order:priority(uid)});
        }
        last=lines;
        return answer=chosen;
    };
}
