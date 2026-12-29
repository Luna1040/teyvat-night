let index;
async function load(portable){
    if(portable!=null){
        const {makeAtlas,unpack}=await import('./atlas.js?v=3.3.0');
        return makeAtlas(await unpack(portable));
    }
    const [{makeIndex},response]=await Promise.all([
        import('./engine.js?v=3.3.0'),
        fetch(new URL('./catalog.json?v=3.3.0',import.meta.url),{mode:'same-origin',credentials:'same-origin'}),
    ]);
    if(!response.ok)throw new Error('读取本地资料失败 '+response.status);
    return makeIndex(await response.json());
}
self.onmessage=async ({data:{id,messages,meta,portable}})=>{
    try{
        const select=await (index??=load(portable));
        self.postMessage({id,entries:select(messages,meta)});
    }catch(err){
        self.postMessage({id,error:String(err.message)});
    }
};
