import {replay} from './scene.js?v=3.4.0';
import {buildEncounters} from './encounters.js?v=3.4.0';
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
    const encounter=buildEncounters(catalog.sites||[]);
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
        return {name,match:new RegExp(list.join('|'),'u'),full:new RegExp('^(?:'+list.join('|')+')$','u'),...named.get(name)};
    });
    // Evaluate each shared pattern once for each scan depth and request.
    const seen=Array.from({length:6},()=>new Uint32Array(terms.length));
    const matched=Array.from({length:6},()=>new Uint8Array(terms.length));

    let stamp=0;
    const byName=new Map(patterns.map(p=>[p.name,p]));
    const matchCast=t=>patterns.filter(p=>p.match.test(t));
    const profileOf=t=>{
        const s=searchText(t||'');
        return s&&(byName.get(s)||patterns.find(p=>p.full.test(s)));
    };
    return function select(messages,meta={}) {
        const {history}=replay(messages);
        const lines=history.slice(-4),mask=(meta.mask||'').slice(-history.length);
        const latest=history.at(-1)||'';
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
        const cast=dialogue.map(matchCast);
        const departed=new Set();
        let persona=profileOf(meta.persona),anchor=[],previous=[],latestGuest=[],companions=[];
        for(let i=1;i<=Math.min(messages.length,24);i++){
            if(meta.mask?.at(-i)==='a')continue;
            const as=messages.at(-i).match(/(?:我(?:来)?(?:扮演|饰演|用的角色是|是|以)|我的角色是|我扮作|我用的是|我扮的[是叫])[\s「“]*([一-鿿·]{1,14})/u);
            if(!as)continue;
            const who=searchText(as[1]),role=matchCast(who).find(p=>{
                const m=p.match.exec(who);
                return m.index===0&&!/^(?:的|团长的|先生的|小姐的|大人的|老师的)/u.test(who.slice(m[0].length));
            });
            if(role){persona=role;break;}
        }
        // Rescue the last relevant party, even when the last several turns
        // only used pronouns. Never replay an old greeting or topic.
        for(let i=0;i<history.length;i++){
            const t=history.at(-1-i),human=mask.at(-1-i)!=='a';
            if(/^(?:她|他|他们|她们|大家|对方|同伴)(?:已经|终于|先|刚刚|转身|转过身)?(?:独自)?(?:告辞|告别|离开|走了|走远|回去了|先走了)|^(?:道别后|告别后|仅剩我)/u.test(t)){
                cast.splice(i+1);break;
            }
            const txt=dialogue[i]??searchText(t).replace(nonActors,' ');
            const people=(cast[i]||matchCast(txt)).filter(p=>{
                const m=p.match.exec(txt);
                if(!m)return false;
                const post=txt.slice(m.index+m[0].length),pre=txt.slice(0,m.index);
                if(!human&&/[“「『][^”」』]*$/u.test(pre)&&!/[”」』][：:]/u.test(post))return false;
                if(/^(?:今天|先|刚|已经|刚刚|独自|早已|却|也|转身|和我道别后|向我告别后|向我们告别后){0,3}(?:走了|走远|离开了|先走|告辞|告别|不在|回去了|退场|没来)/u.test(post)||/(?:告别了?|送走了?|没有|送别了?)$/u.test(pre)){
                    if(!anchor.includes(p))departed.add(p);
                    return false;
                }
                if(departed.has(p)||/(?:谈起|提起|提到了?|说起|听说|怎么看|如何看|评价|记得|想念|想起|听过|聊起|关于|问起|认识|知道|说说|谈论|觉得|见过|讨论)(?:那位|过|一下)?[“「]?$|(?:信里写着|回忆着)$/u.test(pre))return false;
                return true;
            });
            if(people.length){
                if(!anchor.length)anchor=people.slice(0,6);
                if(human&&!latestGuest.length)latestGuest=people.slice(0,4);
                if(!companions.length&&people.length>1&&/和|与|跟|、|一起|同行|都在/u.test(t))companions=people.slice(0,4);
                if(i&&!previous.length)previous=people.slice(0,6);
            }
            if(previous.length&&latestGuest.length&&i>=3&&(!/她们|他们|你们|两位|大家|各自/u.test(latest)||companions.length))break;
        }
        const party=[...new Set([...(persona?[persona]:[]),...anchor,...latestGuest])].filter(p=>!departed.has(p));
        const frame=encounter(history,mask,party.map(p=>p.name));
        if(frame.absent)departed.add(byName.get(frame.absent));
        const staff=byName.get(frame.staff);
        if(frame.blocked&&!frame.site&&!cast[0]?.length&&!/一起|我们|同行/u.test(latest)){
            anchor=[];latestGuest=[];
            for(const p of party)if(p!==persona)departed.add(p);
        }
        if(persona)frame.entries.push({uid:9800,order:1040,comment:'视角｜'+persona.name,content:'【玩家视角】'+persona.name+'由玩家扮演，所附人物资料仅供把握外形和已知关系。让旁人接话，别替玩家说话、点单或决定。'});
        const waiting=cast[0]?.length&&previous.length&&followup.test(latest)&&/(?:评价|怎么看|觉得|关于|认识|谈谈|见过|听说|谈起|说说|如何看|聊聊|提到|提起)/u.test(latest);
        const plural=/她们|他们|你们|两位|大家|各自/u.test(latest);
        const aside=/问.{0,6}(?:同伴|同行|伙伴|朋友)|转向.{0,5}(?:同伴|同行|朋友)|你自己|你本人/u.test(latest);
        const addressingStaff=/掌柜|卯师傅|伙计|前台|店员|店主|老板|厨师|调酒师|柜台|掌勺|点菜|荐菜/u.test(latest);
        const active=waiting?previous:cast[0]?.length?cast[0]:plural&&companions.length?companions:
            aside&&latestGuest.length?latestGuest:staff&&addressingStaff?[staff]:anchor;
        const recent=[...new Set([...active,...(staff&&!aside&&(!cast[0]?.length||!party.length)?[staff]:[])])].filter(p=>!departed.has(p)&&p!==persona);
        const main=[...new Set([...(persona?[persona]:[]),...active,...(staff?[staff]:[]),...latestGuest])];
        for(const p of main){
            if(departed.has(p)||rank.has(p.profile))continue;
            rank.set(p.profile,970);ids.push(p.profile);
        }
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
        for(let i=0;i<cast.length;i++)for(const actor of cast[i]){
            if(departed.has(actor))continue;
            const {profile}=actor;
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
        const present=new Set([...main,...cast.slice(0,3).flat()].filter(p=>!departed.has(p)).map(p=>p.name));
        for(const [id,x,y] of pairs)if(present.has(x)&&present.has(y))ids.push(id);
        for(const p of recent){scan(p.scenes);scan(p.opinions);}
        if(cast[0]?.length && followup.test(rev[0])){
            for(const p of previous)if(!recent.includes(p)&&p!==persona&&!departed.has(p))scan(p.opinions);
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
        return chosen.concat(frame.entries).sort((a,b)=>b.order-a.order);
    };
}
