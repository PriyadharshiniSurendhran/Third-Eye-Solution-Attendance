import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createApp} from './app.mjs';
import {openLocalDatabase} from './lib/local-database.mjs';

const {handleRequest,refreshReminders,ready,host,port,origin}=createApp({
  db:openLocalDatabase(process.env.DATA_DIR),
  readMigration:number=>readFileSync(new URL('./migrations/00'+number+'.sql',import.meta.url),'utf8'),
});
const assets=new Map([
  ['/',['index.html','text/html; charset=utf-8']],
  ['/app.js',['app.js','text/javascript; charset=utf-8']],
  ['/barcode.js',['barcode.js','text/javascript; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],
  ['/third-eye-solution.jpg',['third-eye-solution.jpg','image/jpeg']],
]);

await ready();
createServer((req,res)=>{
  const asset=assets.get(new URL(req.url,origin).pathname);
  if(!asset||req.method!=='GET')return handleRequest(req,res);
  const [file,mime]=asset;
  res.writeHead(200,{
    'Content-Type':mime,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  });
  res.end(readFileSync(new URL('./public/'+file,import.meta.url)));
}).listen(port,host,()=>console.log('Staff Management listening at '+origin));
const reminderTimer=setInterval(()=>{
  refreshReminders().catch(error=>console.error('Reminder processing failed',error));
},60000);
reminderTimer.unref();
