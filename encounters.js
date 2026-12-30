import {lexicon,locate,sceneVoice} from './scene.js?v=3.4.0';

const silence=/(?:空无一人|没有别人|没有其他人|没人营业|空荡荡的店|店里没人|打烊了|闭店了|店里空着|无人值守|四下无人|不要其他人|别加其他人|谢绝打扰|不要安排|别让人搭话|不要搭话|别来打扰|不想被打扰|独处|没人在场|不许加人|只写环境|只写景|别加人|别安排|不要路人|不要旁人|无人打扰|没有客人也没有店员)/u;
const other=/(?:来了谁|遇到谁|碰见谁|谁在|有谁|谁来|谁从|谁会|谁正|碰上|邂逅|遇见|陌生人|巧遇|搭话|走过来|打招呼|偶遇|路人|掌柜|掌勺|店员|老板|伙计|厨师|大厨|调酒|招牌菜|问路|店主|堂主|客卿|看病|抓药|借书|买花|点菜|菜单|点单|找人|看诊|问问|买一|来一|招呼|开门|要一|找个)/u;
const special=[
 ['往生堂',/客卿|讲究的先生|往生堂的那位先生|鉴定古物/u,'钟离'],
 ['不卜庐',/学徒|小姑娘|采药的小|看柜台的女孩/u,'七七'],
 ['神里屋敷',/家主|社奉行大人/u,'神里绫人'],
 ['神里屋敷',/大小姐|小姐|白鹭/u,'神里绫华'],
 ['梅洛彼得堡',/医务室|护士|诊疗/u,'希格雯'],
 ['天使的馈赠',/吟游诗人|喝酒的诗人|弹唱/u,'温迪'],
 ['西风骑士团',/借书|还书|图书管理/u,'丽莎'],
 ['西风骑士团',/骑兵队长/u,'凯亚'],
 ['西风骑士团',/侦察骑士/u,'安柏'],
 ['蒙德城',/弹唱|吟游诗人/u,'温迪'],
 ['大巴扎',/舞者|舞台|跳舞/u,'妮露'],
];
const wanmin={n:'万民堂',a:['卯师傅的饭馆','万民堂饭馆','万民堂餐馆','万民堂餐厅'],c:'香菱',s:'璃月港吃虎岩的家常饭馆。老板卯师傅也是掌勺师傅，照应灶火、桌号与老客。女儿香菱在店时常试新味、跑堂问口味，外出采料时由父亲招呼。锅巴可帮忙传物。招牌水煮黑背鲈香辣，也可问水晶虾、扣三丝。油锅爆响时，前厅得有人把后厨的话再传一遍。'};
const beats=[
 ['收账',/结账|结帐|买单|付钱|收钱|算账|打包|付账|付了|摩拉够|找零/u,'卯师傅拿单子核对桌号、分量和打包的那份。隔桌有人举碗追问添饭算没算，找零钱的手要先腾出来。别替客人掏钱。'],
 ['试味',/吃了|咬了|夹了|尝了|动筷|入口|好吃|好辣|太辣|尝一|咸了|淡了|辣得|舀起|咬下|吃一口/u,'从筷子停在哪道菜、汤还剩多少看反应。香菱若在会好奇哪种味先冒出来，卯师傅先顾客人要不要茶。邻桌也可能想照着加一份。'],
 ['上菜',/上菜|端上|菜来了|齐了|催菜|等了|还没好|等上菜|什么时候好|菜呢|等菜|传菜|等了好久/u,'认准前文点的菜。热盘得借道，卯师傅朝前厅报哪桌先出，等得急的食客可能把同名的菜认成自己的。让端菜人核实，别重问整桌点什么。'],
 ['下单',/来一|要一|点一|点了|我要|就要|就这个|就它|就这|就点|少辣|不辣|微辣|不放|不吃|不要辣|不要葱|忌口|换成|加一|尝尝|两份|一份|一碗|不吃辣|清淡/u,'把客人刚说的分量、忌口传进灶间，记住改动。卯师傅可以隔着锅沿确认，后桌正在争论同一道菜哪种辣度最下饭。已有订单就接着做。'],
 ['荐菜',/招牌|点菜|菜单|推荐|拿手|吃什么|有什么菜|有啥|什么好吃|有什么好吃|点单|点餐|有什么特色/u,'有人招呼客人时，另一人手上的活不停。香菱若在，可按客人说的口味荐一道，再由卯师傅提醒哪道刚出锅或得等。邻桌有人正拿鱼汤拌饭。'],
];
const entrance=[
 '卯师傅从灶边抬头看来了几位，香菱若在可拎着茶壶把人接过去。拼桌的码头工正把箩筐从板凳上挪下，嘴上还在算今天卸了几船货。',
 '门边有人端着热汤借过，香菱若在先扶稳托盘再朝空位招手。卯师傅隔着锅声应着催菜的熟客，靠窗两桌正在打听哪道鱼先好。',
 '跑堂的香菱若在，手里可能还端着上一桌的菜。卯师傅先问是一位还是等人，邻桌的茶客给同伴留了座，忙着撤下占位的包袱。'
];
function service(turns){
    const text=turns.at(-1)||'';
    const explicit=beats.find(([,re])=>re.test(text));
    if(explicit)return explicit;
    if(turns.length===1)return ['入店',null,entrance[Array.from(text).reduce((v,t)=>v+t.codePointAt(0),0)%3]];
    if(/旁边|别桌|隔壁|邻桌|食客|说什么|听听|闲聊|聊什么|家常|竖起耳朵/u.test(text))return ['邻桌',null,'给隔桌一件有来有回的小事，比如码头工抱怨换班错过饭点，摊主替他留着热菜却要赶着收摊。只透露座位上听得见的话，有人搭腔才回应。'];
    for(const prev of turns.slice(0,-1).reverse()){
        const beat=beats.find(([,re])=>re.test(prev));
        if(beat)return ['续席',null,'上文已到'+beat[0]+'。续接未完的问答，保留座位、菜名、忌口、付款与在场者，不要重新进店。锅铲、邻桌传菜或添茶可以打断一句话。'];
    }
    return ['续席',null,'延续座位与刚才那件事。邻桌有人等菜、聊家常或收拾碗碟，能给客人搭话的机会，不要再次迎客。'];
}
export function buildEncounters(sites){
    const list=[wanmin,...sites],find=lexicon(list);
    return function encounter(history,mask,party){
        const frame=locate(history,find,mask);
        const {site,since,arrived,asking}=frame;
        const current=history.at(-1)||'';
        const result={...frame,staff:'',entries:[]};
        if(frame.direct.some(m=>m.item===wanmin)&&(!site||arrived&&/(?:请问|我想问|听说|想知道|打听|知道|什么地方|卖什么|什么店|什么关系|哪里|在哪)/u.test(current)&&!/(?:进店|走进|进了|来到|推开|店内|老板|店员|堂内|店里)/u.test(current))&&!/万民堂水煮鱼/u.test(current)){
            result.entries.push({uid:10000,comment:'地理｜万民堂',content:'【万民堂·资料】'+wanmin.s+' 仅作背景，未确认发生入店。',order:949});
            return result;
        }
        if(!site||asking&&!arrived&&frame.direct.some(r=>r.item!==site))return result;
        const turns=history.slice(since),last=turns.join('\n'),n=site.n;
        const id=10000+list.indexOf(site)*10;
        const add=(off,title,content,order=949)=>result.entries.push({uid:id+off,comment:title,content,order});
        const quiet=turns.reduce((was,t)=>silence.test(t)||was&&!/我.{0,6}(?:招呼|喊|叫|开口|起身去找|问|搭话)|打扰一下|请问|过来一下|老板[，！]|麻烦来/u.test(t),false);
        if(quiet){
            if(n==='万民堂')add(0,'地理｜万民堂','【万民堂】璃月港吃虎岩的家常饭馆。遵从现场安静或无人设定，只留灶台、板凳和菜单等可见细节。');
            return result;
        }
        const active=other.test(current)||/走进|进了|踏进|推开|迈进|拜访|门口|遇到|跨入|推门|进入|来到|上门|到达|敲门|走到|到了|来到了|进店|进馆|酒馆喝|落座|柜台|借阅|回到|我要去|巡逻|走入|坐在|往里走/u.test(turns[0])||!party.length&&!arrived;
        let staff=special.find(([place,rx])=>place===n&&rx.test(current))?.[2]||site.c;
        if(n==='万民堂'){
            const absent=/(?:香菱|她)(?:今天|现在|这会儿|已经|恰好|正在|刚刚|还|又|好像|听说|正好|早就|暂时|也|说是|却|似乎|刚|这天|今日|去|正|刚好|并|这次|今儿|又去|出门){0,4}(?:不在|出门|外出|没来|不在店|离开|出去|出去了|不当班|找食材|采集食材|去采|不在家|没回来|采料)|只有卯师傅|香菱没在|香菱休假|别让香菱|不要香菱/u;
            let gone=false;
            for(const t of turns){
                if(absent.test(t))gone=true;
                if(/香菱.{0,5}(?:回来了|推门回来|进了店|返回店里|赶回|回到店|回店)/u.test(t))gone=false;
            }
            if(gone){staff='';result.absent='香菱';}
            add(0,'地理｜万民堂','【万民堂】'+wanmin.s+(gone?'':'日常营业默认父女都在，进门有人接话，另一人继续手上的活。让食客之间有半句来往，场上另有交代时照现场演。'));
            const [stage,,beat]=service(turns);
            const respect=party.includes('雷电将军')?'来客的威仪或雷纹可以引人留意，普通食客未必认得异国神明。雷纹饰物不能当成她佩有神之眼的证据。':party.includes('琴')?'可先留意佩剑、衣着和她礼貌而利落的问话。未受介绍的食客未必知道她是代理团长。':'凭行装与点菜的言语接话。看见神之眼最多知道客人是持有者。';
            add(1,'堂内｜'+stage,'【万民堂·'+stage+'】'+(gone?'香菱当前不在店，卯师傅兼顾前厅，请熟客搭把手。':beat)+' '+respect,962);
        }else{
            if(!active&&party.length&&!arrived&&!turns.slice(0,-1).some(t=>other.test(t)||/走进|进入|推开|拜访|来到/u.test(t)))return result;
            add(0,'现场｜'+n,'【'+n+'·现场】'+site.s,947);
            if(!active||staff&&(last.includes(staff+'不在')||last.includes(staff+'已经离开')))staff='';
        }
        result.staff=staff;
        add(2,'互动｜'+n,'【接戏】'+sceneVoice+(staff?' '+staff+'是此地可接话的人选，若上文另有安排则以现场为准。':''),980);
        return result;
    };
}
