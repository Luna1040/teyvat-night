// This module runs in a dedicated worker. No access to the host UI or chat history.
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
        const rev=lines.map(x=>String(x).trim().replaceAll('\x01',' ')).reverse();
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
