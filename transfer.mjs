import fs from 'node:fs';
import {filename,dataDir,openStore,exportSnapshot,restoreSnapshot} from './storage.mjs';
const [, ,operation,file]=process.argv;
if(!file)throw Error('Укажите путь к JSON-файлу');
if(operation==='export'){
  if(!fs.existsSync(filename))throw Error('База ещё не создана.');
  const db=openStore();
  try{fs.writeFileSync(file,exportSnapshot({...db.snapshot,chats:db.fullSnapshot(db.snapshot.chats||[])}),{flag:'wx',mode:0o600})}finally{db.close()}
  console.log('Экспорт завершён',file);
}else if(operation==='restore'){
  restoreSnapshot(JSON.parse(fs.readFileSync(file,'utf8')),dataDir);
  console.log('Копия восстановлена',dataDir);
}else throw Error('Укажите export или restore');
