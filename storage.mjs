import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {openChatStorage} from './chat-storage.mjs';

const project=path.dirname(fileURLToPath(import.meta.url));
if(!['studio','demo'].includes(process.env.CRM_MODE||'demo')) throw Error('CRM_MODE должен быть demo или studio.');
export const demo=process.env.CRM_MODE!=='studio';
export const privateDemo=demo && process.env.CRM_DEMO_VK==='1';
export const dataDir=path.resolve(process.env.CRM_DATA_DIR || path.join(project,privateDemo?'data/vk-demo':demo?'data/demo':'data/studio'));
export const filename=path.join(dataDir,'studio.sqlite');
export const mediaDir=path.join(dataDir,'uploads');
export const backupDir=path.resolve(process.env.CRM_BACKUP_DIR || path.join(dataDir,'backups'));
const collections=['orders','clients','rolls','settings'];

export function validate(data) {
  if(!data || Number(data.seedVersion)<2 || !data.seedVersion || !Array.isArray(data.staff) ||
     !data.staff.some(row=>row.role==='owner') || !data.security || !data.loyalty) throw Error('Не удалось прочитать данные CRM. Исходный файл сохранён.');
  if(data.crmState)for(const kind of collections){
    if(kind==='settings'&&!data.crmState[kind])continue;
    const rows=data.crmState[kind];
    if(!Array.isArray(rows)||rows.some(o=>!o.id)||rows.length!==new Set(rows.map(o=>o.id)).size)throw Error('Проверьте записи и уникальность номеров в '+kind);
  }
  return data;
}

// Storage boundary. The application runs in one Node process. Every commit checks
// the previous database revision as well as the field checks in the domain layer.
export function openStore(dir=dataDir){
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,'studio.sqlite');
  const first=!fs.existsSync(file);
  const old=path.join(dir,'ops-db.json');
  const thisMode=demo?'demo':'studio';
  const imported=first&&fs.existsSync(old)?validate(JSON.parse(fs.readFileSync(old,'utf8'))):null;
  if(!first&&!fs.statSync(file).size)throw Error('Файл studio.sqlite пуст. Восстановите резервную копию.');
  const db=new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=4000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
  if(first)db.exec(fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const root=db.prepare('SELECT * FROM studio WHERE id=1').get();
  if(!first&&!root)throw Error('Отсутствует запись студии. Проверьте копию базы.');
  if(root&&root.mode!==thisMode)throw Error('Для демонстрации и рабочей базы нужны разные каталоги CRM_DATA_DIR');
  const chatStorage=openChatStorage(db);
  let revision=root?.revision||0;
  let cache=new Map();
  let snapshot=imported;
  if(root){
    snapshot=JSON.parse(root.document);
    // Legacy databases embed every chat in the root JSON. The first successful
    // revision commit atomically moves them to the new tables before removing it.
    if(!Array.isArray(snapshot.chats))snapshot.chats=chatStorage.load();
    snapshot.crmState=Object.fromEntries(collections.map(name=>[name,[]]));
    for(const row of db.prepare('SELECT * FROM crm_records ORDER BY position').all()){
      snapshot.crmState[row.kind].push(JSON.parse(row.document));
      cache.set(row.kind+':'+row.id,row);
    }
    validate(snapshot);
  }
  const storeRoot=db.prepare('INSERT INTO studio(id,revision,mode,document) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,document=excluded.document');
  const put=db.prepare('INSERT INTO crm_records(kind,id,position,document) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET position=excluded.position,document=excluded.document');
  const reorder=db.prepare('UPDATE crm_records SET position=? WHERE kind=? AND id=?');
  const drop=db.prepare('DELETE FROM crm_records WHERE kind=? AND id=?');
  function commit(data){
    const {crmState,chats=[],...meta}=validate(data);
    const next=new Map();
    db.exec('BEGIN IMMEDIATE');
    try{
      if((db.prepare('SELECT revision FROM studio WHERE id=1').get()?.revision||0)!==revision)
        throw Error('База изменена другим процессом. Перезапустите сервер.');
      for(const kind of collections){
        for(const [position,obj] of (crmState[kind]||[]).entries()){
          const id=obj.id,key=kind+':'+id,document=JSON.stringify(obj),prev=cache.get(key);
          if(prev?.document!==document)put.run(kind,id,position,document);
          else if(prev.position!==position)reorder.run(position,kind,id);
          next.set(key,{kind,id,position,document});
        }
      }
      for(const [key,r] of cache)if(!next.has(key))drop.run(r.kind,r.id);
      const finishChats=chatStorage.stage(chats);
      storeRoot.run(revision+1,thisMode,JSON.stringify(meta));
      db.exec('PRAGMA user_version=2');
      db.exec('COMMIT');
      finishChats();cache=next; revision++;
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  return {snapshot,commit,...chatStorage,close:()=>db.close(),get revision(){return revision}};
}

export function exportSnapshot(data,folder=mediaDir) {
  const media={};
  if(fs.existsSync(folder))for(const name of fs.readdirSync(folder)){
    const file=path.join(folder,name);
    if(fs.lstatSync(file).isFile()) media[name]=fs.readFileSync(file).toString('base64');
  }
  return JSON.stringify({format:'rd-studio-1',at:new Date().toISOString(),mode:demo?'demo':'studio',data:validate(data),media},null,2);
}
export function restoreSnapshot(snapshot,dir=dataDir) {
  if(snapshot.format!=='rd-studio-1'||snapshot.mode!==(demo?'demo':'studio'))throw Error('Проверьте формат копии и CRM_MODE.');
  const data=validate(snapshot.data);
  if(demo && !!data.security.privateDemo!==privateDemo)throw Error('Для этой копии проверьте CRM_DEMO_VK.');
  if(fs.existsSync(dir)&&fs.readdirSync(dir).length)throw Error('Для восстановления нужен новый пустой каталог CRM_DATA_DIR.');
  fs.mkdirSync(path.join(dir,'uploads'),{recursive:true});
  for(const [name,value] of Object.entries(snapshot.media||{})){
    if(!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(name))throw Error('Проверьте имя вложения');
    fs.writeFileSync(path.join(dir,'uploads',name),Buffer.from(value,'base64'),{flag:'wx'});
  }
  const store=openStore(dir);
  try{store.commit(data)}finally{store.close()}
}
