import {lexicon,locate,replay,sceneVoice} from './scene.js?v=3.3.0';

// A portable book contains data only. No external URLs or executable matchers.
export async function unpack(payload){
    if(typeof payload!=='string'||!payload.length||payload.length>1200000)throw Error('资料大小异常');
    const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks=[];
    let size=0;
    for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        if((size+=value.length)>2500000){await reader.cancel();throw Error('资料包过大');}
        chunks.push(value);
    }
    return JSON.parse(await new Blob(chunks).text());
}
const wantRoute=/怎么走|怎么去|在哪|找不到|通往|带路|带我去|通道|问路|经过哪里|怎么到|去哪里|方向|路线|往哪|如何去|从哪|怎么进|什么地方/u;
const wantNext=/附近|旁边|周围|周边|逛逛|四周|选择|接着去|有哪|去处|能去|还有哪|能做什么|有什么|可以去哪|哪几家|还有什么|转转|有什么店|下一站|看看周围/u;
const interaction=/进来|进门|走进|来一|要一|进了|来到|推开|推门|请问|你好|坐下|坐在|招呼|搭话|问问|靠近|排队|落座|店员|柜台|进店|是谁|有什么|看见谁|看到什么|遇到谁|干什么/u;
const quiet=/空无一人|没有别人|只有我一人|我独处|别打扰|不想被打扰|只写景|不要旁人|独自一人待着|不想搭话|不要安排其他人|没有其他人|四下无人/u;
const has=(t,keys)=>keys.some(x=>t.includes(x));
export function makeAtlas(book){
    const {places,goods,clues,periods,guide}=book;
    if(book.schema!==1||!places.length||!goods.length||places.length+goods.length>1800)throw Error('资料版本不匹配');
    const all=[...places,...goods].map((v,id)=>({...v,id})), byName=new Map(all.map(v=>[v.n,v]));
    const matchPlace=lexicon(all.slice(0,places.length)),scanItems=lexicon(all.slice(places.length));
    const scan=text=>matchPlace(text).filter(({word,at})=>{
        const after=text.slice(at+word.length);
        return !/^(?:之遗|校袍|录取通知书|入学信|许可表|同意书|车票|特快车票|一段校史)/u.test(after);
    });
    return (messages,meta={})=>{
        const {history}=replay(messages),text=history.at(-1)||'',mask=(meta.mask||'').slice(-history.length);
        let period=null;
        for(let i=1;i<=Math.min(messages.length,24)&&!period;i++){
            if(meta.mask?.at(-i)==='a')continue;
            period=periods.find(p=>has(messages.at(-i),p.keys));
        }
        const allowed=o=>o&&(!period||!period.exclude.includes(o.era));
        const f=locate(history,scan,mask);
        let site=f.site;
        const ref=wantRoute.test(text)||f.asking, explore=wantNext.test(text);
        const legacy=history.slice(0,-1);
        const previous=legacy.length&&ref?locate(legacy,scan,mask.slice(0,-1)).site:null;
        const results=new Map();
        function add(uid,comment,content,order){
            if(!results.has(uid)||results.get(uid).order<order)results.set(uid,{uid,comment,content,order});
        }
        function include(row,order){
            if(!row)return;
            const kind=row.id<places.length?'地点':'物品';
            const version=row.era==='通用'?'':!allowed(row)?' · 仅供对照，不属于当前年代':' · '+row.era;
            add(row.id,kind+'｜'+row.n,'【'+row.n+' · '+row.p+version+'】'+row.d,order);
        }
        const mention=[...new Set(f.direct.map(v=>v.item))];
        const picked=[...new Set(scanItems(text).map(m=>m.item))];
        if(!picked.length&&/再来一杯|续一杯|再添一杯|再来一瓶|再要一杯|再给我一杯/u.test(text)){
            for(const earlier of legacy.slice(f.since).reverse()){
                const drink=scanItems(earlier).reverse().find(m=>m.item.p==='饮料')?.item;
                if(drink){picked.push(drink);break;}
            }
        }
        const scope=site?[site.n,site.p]:[];
        const suggest=[];
        // Concrete actions such as borrowing a book or fitting a robe also
        // work when the player doesn't know the proper name of the shop.
        for(const [keys,targets,areas] of clues){
            if(!has(text,keys)||areas.length&&!areas.some(a=>scope.includes(a)))continue;
            for(const name of targets){
                const o=byName.get(name);
                if(o?.p==='饮料'&&picked.some(r=>r.p==='饮料'))continue;
                if(allowed(o)&&!suggest.includes(o))suggest.push(o);
            }
        }
        const intended=suggest.find(o=>o.id<places.length);
        let inferred=false;
        if(!site&&intended&&!ref&&!f.blocked){site=intended;inferred=true;}
        add(5000,'常驻｜时空与视角','【叙事】'+guide+' '+(period?.note||book.fallback),1100);
        if(site)include(site,1030);
        if(previous&&previous!==site)include(previous,1010);
        for(const r of mention.slice(-4))include(r,1000);
        for(const r of picked.slice(0,5))include(r,991);
        if(site&&allowed(site)){
            const local=history.slice(f.since),isQuiet=local.some(x=>quiet.test(x));
            const arriving=f.arrived||inferred;
            const context=isQuiet?'此处保持安静或无人，保留能观察到的环境反馈。':ref?'先给出问路或查问的结果，别替提问者动身。':inferred?'这是符合需求的去处，先说明怎么找到或由谁引见，别直接转移来客。':arriving?'入场时可选用眼前的一件小事。':'沿用交谈进度、物件归属与刚才的动作，别重复初遇。';
            const prompt=(!ref&&!isQuiet&&(arriving||interaction.test(text)||local.length<=2||explore))?site.s:'';
            add(6000+site.id,'互动｜'+site.n,'【'+site.n+'·现场】'+context+(prompt||'')+' '+sceneVoice,1020);
            if(ref||explore||site.menu?.length&&/点菜|菜单|有什么卖|推荐|来点|买什么|吃什么|喝什么|有什么好吃的|卖什么|橱窗/u.test(text)){
                const nearby=site.to.map(k=>byName.get(k)).filter(allowed);
                const display=(site.menu||[]).map(k=>byName.get(k)).filter(allowed);
                const links=nearby.length?'相关去处或线索有'+nearby.map(x=>x.n).join('、')+'。关联不保证直通，先按可见入口、权限与交通方式判断，秘密通道须有线索才知道。':'';
                const menu=display.length?'此处可按情境提到'+display.map(x=>x.n).join('、')+'，不必逐样罗列。':'';
                if(links||menu)add(9000+site.id,'关联｜'+site.n,'【'+site.n+'·参考】'+links+menu,936);
                if(explore&&nearby.length)include(nearby[0],827);
            }
            if(!ref&&!picked.length&&site.menu?.length&&(arriving||interaction.test(text)||/点心|菜单|推荐|零食|卖什么|尝尝|饿了|给我一杯/u.test(text))){
                const list=site.menu.map(n=>byName.get(n)).filter(allowed);
                for(const obj of list.slice(0,2))include(obj,865);
            }
        }
        for(const o of suggest.slice(0,3))include(o,961);
        if(!picked.length&&/这[个根本杯种瓶块盒份颗把只张包件碗串盘袋套款枚封些]|那[个根本杯种瓶块盒份颗把只张包件碗串盘袋套款枚封些]|它|还要一|再来|尝一|喝了|咬下|吃了|打开|拆开|收起来|多少钱|怎么用|翻开|挥动|拿起来|拿起/u.test(text)){
            for(const prior of legacy.slice(Math.max(f.since,legacy.length-6)).reverse()){
                const obj=scanItems(prior).at(-1)?.item;
                if(obj){include(obj,975);break;}
            }
        }
        if((ref||explore||/哪里买|能买到|哪儿卖|谁卖|去哪买|哪里有|哪能买/u.test(text))&&picked.length){
            for(const link of picked[0].to.map(n=>byName.get(n)).filter(allowed).slice(0,2))include(link,900);
        }
        return [...results.values()].sort((a,b)=>b.order-a.order).slice(0,11);
    };
}
