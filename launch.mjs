import { spawn } from 'node:child_process';
import { once } from 'node:events';

process.env.CRM_MODE='demo';
process.env.HOST='127.0.0.1';
process.env.PORT=process.env.CRM_DEMO_PORT||'4318';
delete process.env.CRM_REQUIRE_LOGIN;
delete process.env.CRM_DATA_DIR;
delete process.env.CRM_BACKUP_DIR;
const url='http://127.0.0.1:'+process.env.PORT+'/';
function show(){
  console.log('Демонстрационная база RD Tuning',url);
  if(process.platform==='win32'&&process.argv.includes('--open')){
    const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore',detached:true});
    child.unref();
  }
}
try {
  const running=await fetch(url+'health',{signal:AbortSignal.timeout(600)});
  const status=await running.json();
  if(status.service==='rd-tuning-crm'&&status.demo){show();process.exit(0)}
} catch {}
const {server}=await import('./server.mjs');
if(!server.listening)await once(server,'listening');
show();
console.log('Пока идёт показ, оставьте окно открытым. Для остановки нажмите Ctrl+C.');
