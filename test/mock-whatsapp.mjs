// Test-only Meta API; no actual outbound requests.
const network=globalThis.fetch;let count=0;
globalThis.fetch=async (input,opts={})=>{
  const u=new URL(String(input));if(['127.0.0.1','localhost'].includes(u.hostname))return network(input,opts);
  if(!['graph.facebook.com','lookaside.fbsbx.com'].includes(u.hostname))throw Error('Unexpected external request in WA test');
  const j=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});
  if(opts.headers?.Authorization!=='Bearer synthetic-wa-token')return j({error:{code:190}});
  if(u.pathname.endsWith('/phone_numbers'))return j({data:[{id:'12345',display_phone_number:'+70000000000'}]});
  if(u.pathname.endsWith('/message_templates'))return j({data:[{name:'ready',language:'ru',status:'APPROVED',components:[{type:'BODY',text:'Авто готово.'}]},{name:'pending',language:'ru',status:'PENDING',components:[{type:'BODY',text:'Нет'}]},{name:'vars',language:'ru',status:'APPROVED',components:[{type:'BODY',text:'Привет {{1}}'}]}]});
  if(u.pathname.endsWith('/media')){if(!opts.body?.get('file'))throw Error('Missing media');return j({id:'54321'})}
  if(u.pathname.endsWith('/messages')){const b=JSON.parse(opts.body);if(b.messaging_product!=='whatsapp'||b.to!=='70000000001')throw Error('Incorrect recipient');if(b.type==='text'&&b.text.body==='reject')return j({error:{code:131026}});if(b.type==='template'&&(b.template.name!=='ready'||b.template.language.code!=='ru'))throw Error('Incorrect template');if(b.type==='image'&&b.image.id!=='54321')throw Error('Incorrect image id');return j({messages:[{id:'wamid.test-'+(++count)}]})}
  if(u.hostname==='lookaside.fbsbx.com')return new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':'image/png'}});
  if(u.pathname.endsWith('/98765'))return j({url:'https://lookaside.fbsbx.com/media/98765',mime_type:'image/png',file_size:8});
  throw Error('Unhandled Meta method '+u.pathname);
};
