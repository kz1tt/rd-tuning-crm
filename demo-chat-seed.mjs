// Public presentation only. All people/messages below are fictional examples.
// Private VK testing and production never call this function.
export function seedPublicInbox(store,now=Date.now()){
  const iso=minutes=>new Date(now+minutes*60000).toISOString();
  const staff=[{id:'st-mgr-1',name:'Алексей Соколов'},{id:'st-mgr-2',name:'Мария Орлова'}];
  const orders=store.crmState.orders||[];
  const byOrder=id=>orders.find(o=>o.id===id);
  const known=new Set(store.chats.map(c=>c.id));
  const channels={avito:'Авито',vk:'ВКонтакте',max:'MAX',whatsapp:'WhatsApp'};
  function chat({id,channel,name,phone='',car,orderId='',minutes=-10,unread=0,messages,employee=0,note='',remindAt=null}){
    const o=byOrder(orderId),clientName=o?.clientName||name,clientPhone=o?.clientPhone||phone,agent=staff[employee];
    const records=messages.map((m,i)=>{
      const [dir,text,photo]=m,at=iso(minutes-(messages.length-1-i)*3);
      return {id:id+'-msg-'+i,dir,text,at,sender:dir==='in'?clientName:agent.name,
        ...(dir==='out'?{senderId:agent.id,senderRole:'manager',status:'read'}:{}),
        ...(photo?{attachments:[{type:'image',url:photo,name:'Тестовое фото автомобиля'}]}:{})};
    });
    return {id,channel,externalChatId:'demo-'+id,demoSample:true,clientName,clientPhone,carHint:o?.carModel||car,
      listingTitle:'Тестовый диалог · '+channels[channel],orderId:o?.id||'',updatedAt:records.at(-1).at,unread,
      assignedTo:records.some(m=>m.dir==='out')?agent.name:'',assignedId:records.some(m=>m.dir==='out')?agent.id:'',
      ...(channel==='whatsapp'?{wabaWindowUntil:iso(1440)}:{}),...(note?{internalNote:note}:{}),...(remindAt?{remindAt}:{}),messages:records};
  }
  const curated=[
    {id:'ch-avito-1',channel:'avito',name:'Дмитрий К.',car:'BMW X5 G05',orderId:'RD-2424',minutes:-4,unread:1,messages:[
      ['in','Здравствуйте! Хочу оклеить BMW X5 защитной плёнкой. Сколько это будет стоить?'],
      ['out','Добрый день! Вас интересуют зоны риска или полная оклейка кузова?'],
      ['in','Зоны риска. Ещё подскажите, сколько времени займёт работа.'],
      ['out','Обычно 1–2 дня. Стоимость от 85 000 ₽. Могу подобрать ближайший свободный бокс.'],
      ['in','Отлично, а завтра есть время?']
    ]},
    {id:'demo-vk-1',channel:'vk',name:'Анна Морозова',car:'Audi Q7',minutes:-12,unread:2,employee:1,messages:[
      ['in','Добрый день! Делаете полировку и керамику на Audi Q7?'],
      ['out','Здравствуйте! Да, конечно. Есть ли на кузове глубокие царапины?'],
      ['in','В основном мелкие, после мойки. Можно показать фото?'],
      ['in','И получится ли приехать на осмотр в пятницу?']
    ]},
    {id:'demo-max-1',channel:'max',name:'Елена Волкова',car:'Porsche Cayenne Coupe',orderId:'RD-2419',minutes:-20,employee:0,messages:[
      ['in','Здравствуйте! Как продвигается оклейка Porsche?'],
      ['out','Добрый день! Установили плёнку на переднюю часть кузова. Вот тестовый фотоотчёт.','assets/porsche-cayenne.jpg'],
      ['in','Отлично, спасибо. Жду сообщение о готовности.'],
      ['out','Обязательно сообщим, когда можно забирать машину.']
    ]},
    {id:'demo-wa-1',channel:'whatsapp',name:'Игорь Савельев',car:'Mercedes-AMG G63',orderId:'RD-2420',minutes:-34,unread:1,employee:1,messages:[
      ['in','Добрый день! У меня остались бонусы с прошлого визита?'],
      ['out','Здравствуйте! Сейчас посмотрю вашу карточку.'],
      ['in','Хорошо, спасибо. Хочу использовать их при оплате.']
    ]},
    {id:'demo-vk-2',channel:'vk',name:'Михаил Орлов',orderId:'RD-2418',car:'BMW M4 Competition',minutes:-48,employee:0,messages:[
      ['in','Подскажите, во сколько будет готова машина?'],
      ['out','Ориентировочно завтра после 18:00. Напишем, когда закончим контроль.']
    ],remindAt:iso(90),note:'Уточнить у мастера время выдачи'},
    {id:'demo-avito-2',channel:'avito',name:'Роман Лебедев',car:'Toyota Camry',minutes:-64,unread:1,messages:[
      ['in','Сколько стоит комплексная химчистка салона Toyota Camry?']
    ]},
    {id:'demo-max-2',channel:'max',name:'Сергей Тихонов',orderId:'RD-2421',car:'Audi RS6 Avant',minutes:-90,employee:1,messages:[
      ['in','Спасибо за работу, всё отлично. Нужно ли приезжать на осмотр?'],
      ['out','Спасибо! Рекомендуем контрольный осмотр через 14 дней.']
    ]},
    {id:'demo-wa-2',channel:'whatsapp',name:'Марина Ковалева',car:'Kia K5',minutes:-135,employee:0,messages:[
      ['in','Добрый день, интересует тонировка задней полусферы.'],
      ['out','Здравствуйте! Можем подобрать оттенок и забронировать время.'],
      ['in','Давайте пока на следующую неделю.'],
      ['out','Хорошо, напомню вам ближе к дате.']
    ],remindAt:iso(1440)}
  ];
  for(const sample of curated){
    if(sample.id==='ch-avito-1'&&known.has(sample.id)){
      const old=store.chats.find(c=>c.id===sample.id);
      // Upgrade only the untouched original sample; preserve interactive edits.
      if(old?.messages?.length===2&&old.messages[0]?.id==='m-101'&&old.messages[1]?.id==='m-102'){
        const c=chat(sample);c.clientName=old.clientName;c.clientPhone=old.clientPhone;c.externalChatId=old.externalChatId;
        store.chats=store.chats.map(item=>item===old?c:item);
      }
    }else if(!known.has(sample.id)){store.chats.push(chat(sample));known.add(sample.id)}
  }
  // Enough older conversations to exercise the real 100-chat boundary and archive.
  // They contain no actual personal data or provider identifiers.
  const cars=['Volkswagen Tiguan','Toyota RAV4','Hyundai Sonata','Audi A6','BMW 3 Series','Geely Monjaro','Kia Sportage','Skoda Kodiaq'];
  const topics=['полировке кузова','тонировке','химчистке салона','оклейке зон риска'];
  const channelKeys=Object.keys(channels);
  for(let i=1;i<=100;i++){
    const id='demo-history-'+String(i).padStart(3,'0');if(known.has(id))continue;
    const topic=topics[i%topics.length];
    store.chats.push(chat({id,channel:channelKeys[i%channelKeys.length],name:'Клиент · демо '+String(i).padStart(3,'0'),car:cars[i%cars.length],
      minutes:-(200+i*720),employee:i%2,messages:[['in','Здравствуйте! Хотел уточнить цену и сроки по '+topic+'.'],['out','Добрый день! Подготовили расчёт. Можем согласовать удобное время.'],['in','Спасибо, всё понятно.'],['out','Хорошего дня! Будем рады видеть вас в студии.']]}));
  }
  store.chats.sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  store.seedVersion=3;
}
