// Test-side external providers following the supplied Avito Swagger and published MAX/Mega contracts.
import fs from 'node:fs';import path from 'node:path';
const network=globalThis.fetch;let avitoCallback='',id=0,maxReady=false;
globalThis.fetch=async (input,opts={})=>{
  const u=new URL(String(input));if(['127.0.0.1','localhost'].includes(u.hostname))return network(input,opts);
  const j=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.avito.ru'){
    if(u.pathname==='/token/')return j({access_token:'synthetic-avito-token',expires_in:3600});
    if(opts.headers?.Authorization!=='Bearer synthetic-avito-token')return j({error:'auth'});
    if(u.pathname==='/messenger/v3/webhook'){avitoCallback=JSON.parse(opts.body).url;fs.writeFileSync(path.join(process.env.CRM_DATA_DIR,'test-avito-callback.txt'),avitoCallback);return j({ok:true})}
    if(u.pathname==='/messenger/v1/subscriptions')return j({subscriptions:[{url:avitoCallback,version:'3'}]});
    if(u.pathname.endsWith('/chats')){const offset=Number(u.searchParams.get('offset'));if(u.searchParams.get('chat_types')!=='u2i,u2u,a2u')throw Error('Missing chat types');return j({chats:Array.from({length:Math.min(100,235-offset)},(_,i)=>({id:'c'+(offset+i),users:[{id:123,name:'Studio'},{id:456,name:'Test Client'}],updated:Math.floor(Date.now()/1000),last_message:{id:'last'+(offset+i),direction:'in',type:'text',content:{text:'initial'}}}))});}
    if(u.pathname.endsWith('/messages/')&&opts.method==='GET'){const off=Number(u.searchParams.get('offset'));return j(Array.from({length:off===0?100:10},(_,i)=>({id:'history-'+(off+i),direction:'in',created:Math.floor(Date.now()/1000)-off-i,type:'text',content:{text:'old history '+(off+i)}})))}
    if(u.pathname.endsWith('/getVoiceFiles'))return j({voices_urls:{'synthetic-voice':'https://voice.avito.ru/voice.mp4'}});
    if(u.pathname.endsWith('/read')&&opts.method==='POST')return j({ok:true});
    if(u.pathname.endsWith('/uploadImages')){if(!opts.body.get('uploadfile[]'))throw Error('Image parameter wrong');return j({'img-id':{'640x480':'https://img.k.avito.ru/test.jpg'}})}
    if(u.pathname.endsWith('/messages/image')){if(JSON.parse(opts.body).image_id!=='img-id')throw Error('Image id wrong');return j({id:'av-out-'+(++id),type:'image',direction:'out'})}
    if(u.pathname.endsWith('/messages')&&opts.method==='POST'){const body=JSON.parse(opts.body);if(body.type!=='text'||!body.message?.text)throw Error('Message request wrong');return j({id:'av-out-'+(++id),type:'text',direction:'out',content:body.message})}
    if(u.pathname.includes('/chats/'))return j({id:'new',users:[{id:123,name:'Studio'},{id:456,name:'Test Client'}],context:{value:{title:'Test listing'}}});
  }
  if(u.hostname==='voice.avito.ru')return new Response(new Uint8Array([0,1,2,3]),{headers:{'Content-Type':'audio/mp4'}});
  if(u.hostname==='platform-api2.max.ru'){
    if(opts.headers?.Authorization!=='synthetic-max-token')return j({success:false,code:'auth.error'});
    if(u.pathname==='/me')return j({user_id:555,name:'Test bot',is_bot:true});
    if(u.pathname==='/subscriptions'){const body=JSON.parse(opts.body);if(!body.url.startsWith('https://')||!body.secret||body.update_types?.[0]!=='message_created')throw Error('Wrong subscription');return j({success:true})}
    if(u.pathname==='/uploads')return j({url:'https://iu.oneme.ru/uploadImage?fake=1'});
    if(u.pathname==='/messages'){
      if(u.searchParams.get('user_id')!=='777')throw Error('Wrong MAX peer');const b=JSON.parse(opts.body);
      if(b.text==='reject')return j({success:false,code:'test.error'});
      if(b.attachments?.length){if(b.attachments[0].payload.token!=='synthetic-image-token')throw Error('Wrong MAX attachment');if(!maxReady){maxReady=true;return j({success:false,code:'attachment.not.ready'})}}
      return j({message:{body:{mid:'max-out-'+(++id)}}});
    }
  }
  if(u.hostname==='iu.oneme.ru'){
    if(opts.headers?.Authorization!=='synthetic-max-token'||!opts.body.get('data'))throw Error('MAX upload request wrong');return j({photos:{'1':{token:'synthetic-image-token'}}});
  }
  if(u.hostname==='qa.megapbx.ru'){
    if(u.pathname==='/recording.mp3')return new Response(new Uint8Array([0x49,0x44,0x33,0]),{headers:{'Content-Type':'audio/mpeg'}});
    if(u.pathname!=='/sys/crm_api.wcgp'||opts.headers?.['Content-Type']!=='application/json')throw Error('Wrong VATS endpoint');
    const body=JSON.parse(opts.body);if(body.token!=='synthetic-mega-api-token')return j({error:'auth'});
    if(body.cmd==='accounts')return j([{name:'Owner',ext:'100'}]);
    if(body.cmd==='makeCall'&&body.phone==='+70000000001'&&body.user==='100')return j({ok:true});
  }
  throw Error('Unexpected mocked provider request: '+u.hostname+u.pathname);
};
