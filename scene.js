// Stateless replay. Edits, retries and branches all use the visible messages.
const boundary=/(?:换个?场景|切换场景|转场|清空场景|场景重置|镜头(?:切到|转向|转到)|另起一幕|重新开局|新的一幕|所有人都离开|散场了|只剩(?:下)?我(?:一个人)?|我独自离开|我独自一人来到|我告别了大家|换个故事)/gu;
const away=/(?:离开了?|走出(?:了)?|告别了?|从|远离了?|出了|走出了|并没去|没有去|不去|不在|回忆起|听说过|说起|提到|谈起|想起|还记得|讲起|知道|谈论|听说|打听|想到|想去|准备去|打算去|怎么去|如何去|哪里是|路过)(?:那家|这家|这座|了)?[「“『]?$|(?:从|告别|想起|说起|听说|离开|离开了|提到|出了|走出).{1,5}的$/u;
const towards=/(?:走进|来到|进了|到达|抵达|前往|去到|来到了|推开|跨入|迈进|踏入|钻进|闯进|回到|赶到|进去|坐进|跑进|混进|赶往|进入|落座|推门|在|到了|进|到|去|往|去往|回)(?:了|这家|那家|这座|那座|这间|那间|了这家|了那家)?[「“『]?$/u;
const ask=/(?:在哪里|在哪儿|在哪[呀？?，。]|在哪$|是什么地方|是干什么的|怎么走|如何到达|怎么去|的路线|路线图|聊一聊|有什么区别|位置在|介绍一下|介绍下|据说|想打听|回忆起|有没有听说|听说过|提到了?|听闻|是否去过|去过没有)/u;
const exit=/(?:走出店门|走出了?大门|出店去了|走出门去|离开这里|离开了这里|离开这家店|我们离开了|我离开了[。！\s]|在别处|已在别处)/u;
export function replay(input){
    const history=input.slice(-24).map(s=>String(s).trim().replaceAll('\x01',' '));
    let reset=false;
    for(let i=history.length-1;i>=0;i--){
        let at=-1;
        for(const m of history[i].matchAll(boundary))at=m.index+m[0].length;
        if(at<0)continue;
        history[i]=history[i].slice(at);
        history.splice(0,i);reset=true;break;
    }
    return {history,reset};
}
export function lexicon(items){
    const keys=new Map();
    for(const item of items){
        for(const k of [item.n,...item.a]){
            if(k.length>=2 && !keys.has(k))keys.set(k,item);
        }
    }
    const parts=[...keys.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^$(){}|[\]\\]/gu,'\\$&'));
    const rx=new RegExp(parts.join('|')||'(?!)','gu');
    return text=>Array.from(text.matchAll(rx),m=>({item:keys.get(m[0]),word:m[0],at:m.index}));
}
// A destination discussed in passing is available for reference, not an arrival.
export function locate(lines,find,mask=''){
    let site=null,since=0,direct=[],arrived=false,blocked=false;
    for(let i=0;i<lines.length;i++){
        const text=lines[i],last=i===lines.length-1;
        const hits=find(text);
        if(last)direct=hits;
        let candidate,weight=-1,end=-1;
        const user=mask[mask.length-lines.length+i]!=='a';
        if(exit.test(text)||/(?:离开|走出|出了|告别)(?:了)?(?:这家|这间|那家|这座|这个|了)?(?:饭馆|餐馆|店铺|餐厅|小店|店里|饭店|教室|酒馆|酒吧|图书馆|校园|商店|餐厅|房间|店门|大堂|大厅|大门)/u.test(text)){site=null;since=i;blocked=true;}
        for(const {item,word,at} of hits){
            const pre=text.slice(Math.max(0,at-16),at),post=text.slice(at+word.length,at+word.length+20);
            if(/(?:走向|朝|向着|前往|路过了?|快到|还未到|快走到)$/u.test(pre)&&/^(?:走去|走了过去|走|跑|赶|的路上|，|。|$)/u.test(post))continue;
            if(/(?:昨天|昨晚|上周|上次|从前|曾经|当年|明天|明晚|听说|上回|没去|还没到|未到|未进|没进|想象|梦见|路过|回忆)[^，。！？\n]{0,8}$/u.test(pre)||/^(?:出来了|出来后|走出来|走了出来|门外路过)/u.test(post))continue;
            if(away.test(pre)||/^(?:的传闻|的方向|的招牌菜是什么|的往事|的故事|水煮鱼|的地图|要怎么去|怎么去|怎么走|在哪里|在哪儿|在哪[？?，。]|在哪$)/u.test(post)){
                if(site===item&&/(?:离开|走出|从|出了|告别)/u.test(pre)){site=null;since=i;blocked=true;}
                continue;
            }
            // Prefer the establishment in "X城的Y店", not the wider district.
            const nested=candidate&&/^(?:(?:里面|里|内|边上|旁边|街上|附近)?的?|[·／/])$/u.test(text.slice(end,at));
            const go=(nested&&weight===4||towards.test(pre))&&!/(?:想去|想要去|准备去|打算去|明天去|要不要去|考虑去|听说在|如何去|怎么去|去过|能去|要去|不想去)$/u.test(pre);
            if((ask.test(text)||/(?:明天去|要不要去|打算去|想去|准备去|能去|要去|不想去)$/u.test(pre))&&!go)continue;
            if(!go&&site!==item&&/^(?:的|里有|是不是|吗|那儿)/u.test(post)&&site)continue;
            const score=go?4:(!site||site===item||text===word)?2:user?1:0;
            if(score>0&&(score>=weight||nested)){candidate=item;weight=score;end=at+word.length;}
        }
        if(candidate&&candidate!==site){
            site=candidate;since=i;arrived=last;blocked=false;
        }
    }
    return {site,since,direct,arrived,blocked,asking:ask.test(lines.at(-1)||'')};
}
export const sceneVoice='人在忙自己的事。有人进门或开口，先让一个合适的人用手头动作或一句合乎身份的话接住，旁人的小事能影响交谈，留给对方回应。每轮挑一两处，承接上轮的事，不重复迎客、不轮番报到。姓名、职务和秘密须有认得的理由，陌生人只凭看得见、听得到的线索判断。只写眼前，不代替玩家行动或回答。';
