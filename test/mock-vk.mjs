// Loaded with --import only in isolated test children. Never contact a real group.
import {setTimeout as delay} from 'node:timers/promises';
const response=value=>Response.json({response:value});
globalThis.fetch=async (input,options={})=>{
  const u=new URL(input);
  const {body}=options;
  if(u.hostname==='lp.vk.com' && u.searchParams.get('key')==='test-poll-key'){
    const initial=u.searchParams.get('ts')==='1';
    if(!initial) await delay(800,null,{signal:options.signal});
    const event={type:'message_new',group_id:123,object:{message:{
      peer_id:55,from_id:55,conversation_message_id:1,id:12,text:'Хочу оклейку'
    }}};
    return Response.json({ts:'2',updates:initial?[event,event]:[]});
  }
  if(u.hostname==='upload.vk.com' && body.get('photo')?.size)
    return Response.json({server:1,photo:'test',hash:'test'});
  if(u.hostname!=='api.vk.ru'||options.method!=='POST'||!body?.get('access_token'))throw Error('Unexpected request');
  if(body.get('access_token')!=='integration-test-token')
    return Response.json({error:{error_code:27}});
  switch(u.pathname.split('/').pop()){
    case 'groups.getTokenPermissions':return response({permissions:[{name:'messages'}]});
    case 'groups.getLongPollServer':return response({key:'test-poll-key',server:'https://lp.vk.com/wh123',ts:'1'});
    case 'groups.getLongPollSettings':return response({is_enabled:true,api_version:'5.199',events:{message_new:1}});
    case 'messages.getConversations':return response({count:0,items:[]});
    case 'users.get':return response([{id:+body.get('user_ids'),first_name:'Иван',last_name:'Тестовый'}]);
    case 'photos.getMessagesUploadServer':return response({upload_url:'https://upload.vk.com/photo'});
    case 'photos.saveMessagesPhoto':return response([{id:88,owner_id:-123}]);
    case 'messages.send':{
      if(!(Number(body.get('random_id'))>0)||!body.get('peer_id')||body.get('message')==='reject')
        return Response.json({error:{error_code:901}});
      if(body.get('message')==='фото'&&body.get('attachment')!=='photo-123_88')throw Error('Wrong attachment');
      return response(321);
    }
    default:throw Error('Unexpected VK method');
  }
};
