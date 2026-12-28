// Read every supported page instead of discarding historical chats at 20.
// A provider-side maximum, timeout, or repeated page is explicitly reported.
export async function listChats(cfg,fetcher=fetch){
  const all=new Map();let error='',limited=false;
  const limit=100;
  for(let offset=0;offset<=1000;offset+=limit){
    let data;
    try{
      const url=`https://api.avito.ru/messenger/v2/accounts/${encodeURIComponent(cfg.userId)}/chats?limit=${limit}&offset=${offset}&chat_types=u2i,u2u,a2u`;
      const r=await fetcher(url,{headers:{Authorization:'Bearer '+cfg.oauthToken},signal:AbortSignal.timeout(12000)});
      if(!r.ok){error='Авито вернул HTTP '+r.status+' при загрузке страницы '+(offset/limit+1);break}
      data=await r.json();if(!Array.isArray(data.chats)){error='Авито вернул неожиданный формат списка диалогов';break}
    }catch{error='Авито: загрузка страницы не завершена';break}
    const before=all.size;
    for(const c of data.chats)if(c?.id)all.set(String(c.id),c);
    if(data.chats.length<limit)break;
    if(all.size===before){error='Авито вернул повторную страницу; сохранена доступная часть';break}
    if(offset===1000)limited=true;
  }
  return {chats:[...all.values()],error,limited,complete:!error&&!limited};
}
