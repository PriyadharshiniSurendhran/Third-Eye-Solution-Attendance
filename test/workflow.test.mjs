import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {day,instant,iso,local,minutes,shift} from '../time.mjs';

test('shift dates, grace inputs and overtime use institution time',()=>{
  const [start,end]=shift('2026-11-24','22:00','06:00','Asia/Kolkata');
  assert.equal(start,'2026-11-24T16:30:00.000Z');
  assert.equal(end,'2026-11-25T00:30:00.000Z');
  assert.equal(minutes(start,'2026-11-24T16:49:00Z'),19);
  assert.equal(minutes(end,'2026-11-25T01:25:00Z'),55);
  assert.throws(()=>instant('2026-03-08','02:30','America/New_York'),/does not exist/);
});

test('admin and employee workflows use isolated records and audited transitions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'staff-test-'));
  const port=18000+Math.floor(Math.random()*18000), origin='http://127.0.0.1:'+port;
  const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,HOST:'127.0.0.1',NODE_ENV:'test',APP_ORIGIN:origin,PORT:String(port),DATA_DIR:dir,DEMO:'1'},stdio:['ignore','pipe','pipe']});
  let output='';
  child.stderr.on('data',value=>output+=value);
  t.after(async()=>{
    if(child.exitCode===null){child.kill();await once(child,'exit');}
    await rm(dir,{recursive:true,force:true});
  });
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error(output);})]);
  const call=async(path,{token,body,status=200,headers={}}={})=>{
    const response=await fetch(origin+'/api/v1'+path,{
      method:body===undefined?'GET':'POST',
      headers:{...(body!==undefined?{'Content-Type':'application/json',Origin:origin}:{}),...(token?{Authorization:'Bearer '+token}:{}),...headers},
      body:body===undefined?undefined:JSON.stringify(body)
    });
    const result=await response.json();
    assert.equal(response.status,status,JSON.stringify(result));
    return result;
  };
  const login=(username,password,status=200)=>call('/login',{body:{client:'native',username,password},status});
  const mutate=(token,path,body,status=200)=>call(path,{token,body,status});
  await login('admin','wrong',401);
  const {token:admin}=await login('admin','Admin@12345');
  await call('/employees',{token:admin,status:403});
  await mutate(admin,'/password',{current:'Admin@12345',password:'New-Admin@2026!'});
  const now=local(Date.now(),'Asia/Kolkata');
  const today=now.slice(0,10);
  await mutate(admin,'/employees',{username:'EMP-100',name:'Asha Iyer',password:'Welcome@2026!',department:'Operations',days:'0,1,2,3,4,5,6'});
  const people=await call('/employees',{token:admin});
  const person=people.find(p=>p.username==='EMP-100');
  assert.ok(person.barcode);
  assert.ok(!('password' in person));
  const {token:employee}=await login('EMP-100','Welcome@2026!');
  const {token:other}=await login('EMP-001','Welcome@2026!');
  for(const token of [employee,other])await mutate(token,'/password',{current:'Welcome@2026!',password:'New-Employee@2026!'});
  await call('/employees',{token:employee,status:403});
  await mutate(admin,'/attendance/scan',{barcode:person.barcode,mode:'Check in'},403);
  await mutate(other,'/attendance/scan',{barcode:person.barcode,mode:'Check in'},404);
  await mutate(employee,'/attendance/scan',{barcode:person.barcode,mode:'Check out'},409);
  const scanned=await mutate(employee,'/attendance/scan',{barcode:person.barcode.toUpperCase(),mode:'Check in'});
  assert.equal(scanned.employee,person.id);
  await mutate(employee,'/attendance/scan',{barcode:person.barcode,mode:'Check in'},409);
  await mutate(employee,'/attendance/scan',{barcode:person.barcode,mode:'Check out'},409);
  // Move only the test clock fixture forward relative to check-in and shift end.
  const fixture=new DatabaseSync(join(dir,'staff.sqlite'));
  fixture.prepare('UPDATE attendance SET check_in=?,scheduled_out=? WHERE id=?')
    .run(iso(Date.now()-7200000),iso(Date.now()-3660000),scanned.id);
  fixture.close();
  const checkedOut=await mutate(employee,'/attendance/scan',{barcode:person.barcode,mode:'Check out'});
  assert.ok(checkedOut.check_out);
  assert.ok(checkedOut.overtime>=61);
  const yesterday=day(today,-1);
  const corrected=await mutate(admin,'/attendance/correct',{employee:person.id,date:yesterday,check_in:yesterday+'T09:30',check_out:yesterday+'T19:10',reason:'Clock reader maintenance'});
  assert.equal(corrected.late,30);
  assert.equal(corrected.overtime,70);
  await mutate(admin,'/attendance/correct',{employee:person.id,date:day(today,-2),check_in:day(today,-2)+'T09:00',reason:'Missing check-out'});
  const report=await call('/attendance?from='+day(today,-2)+'&to='+today,{token:employee});
  assert.ok(report.some(row=>row.status==='Incomplete Attendance'));
  assert.equal(report.find(row=>row.id===corrected.id).corrections[0].reason,'Clock reader maintenance');
  const otherReport=await call('/attendance?from='+day(today,-2)+'&to='+today+'&employee='+person.id,{token:other});
  assert.deepEqual(otherReport,[]);
  await mutate(admin,'/tasks',{employee:person.id,title:'Daily close',description:'Send the shift report.',assigned:today,due:day(today,2)+'T17:00',priority:'High',mandatory:true});
  const [task]=await call('/tasks',{token:employee});
  assert.equal((await call('/tasks',{token:other})).length,0);
  await mutate(other,'/tasks/submit',{id:task.id,description:'Attempt'},409);
  await mutate(employee,'/tasks/progress',{id:task.id});
  await mutate(employee,'/tasks/submit',{id:task.id,description:'Missing file'},400);
  const file={name:'report.pdf',mime:'application/pdf',data:Buffer.from('%PDF-1.7\n%%EOF').toString('base64')};
  await mutate(employee,'/tasks/submit',{id:task.id,description:'First report',file});
  const [submitted]=await call('/tasks',{token:admin});
  assert.equal(submitted.status,'Submitted');
  await call('/files/'+submitted.report,{token:other,status:404});
  const download=await fetch(origin+'/api/v1/files/'+submitted.report,{headers:{Authorization:'Bearer '+admin}});
  assert.equal(download.status,200);
  assert.equal(download.headers.get('content-type'),'application/pdf');
  await mutate(admin,'/tasks/review',{id:task.id,submission_id:submitted.submission_id,status:'Rejected',comment:'Add closing totals.'});
  await mutate(employee,'/tasks/submit',{id:task.id,description:'Corrected report',file});
  const [resubmitted]=await call('/tasks',{token:admin});
  await mutate(admin,'/tasks/review',{id:task.id,submission_id:submitted.submission_id,status:'Verified'},409);
  await mutate(admin,'/tasks/review',{id:task.id,submission_id:resubmitted.submission_id,status:'Verified'});
  assert.equal((await call('/tasks',{token:employee}))[0].status,'Verified');
  const history=await call('/tasks/history?id='+task.id,{token:employee});
  assert.deepEqual(history.map(r=>r.status),['Verified','Rejected']);
  await call('/tasks/history?id='+task.id,{token:other,status:404});
  const tomorrow=day(today,1);
  await mutate(employee,'/requests',{type:'Full-Day Leave',start_date:tomorrow,end_date:tomorrow,reason:'Family appointment'});
  const [request]=await call('/requests',{token:admin});
  await mutate(admin,'/requests/review',{id:request.id,status:'Approved'});
  assert.equal((await call('/requests',{token:employee}))[0].status,'Approved');
  const teammate=people.find(p=>p.username==='EMP-001');
  const assignment={title:'Team check',description:'Check stock.',assigned:today,due:day(today,2)+'T17:00',priority:'Medium'};
  await mutate(admin,'/tasks',{...assignment,employees:[person.id,teammate.id,person.id]});
  const employeeTasks=(await call('/tasks',{token:employee})).filter(t=>t.title===assignment.title);
  assert.equal(employeeTasks.length,1);
  assert.equal((await call('/tasks',{token:other})).filter(t=>t.title===assignment.title).length,1);
  await mutate(employee,'/tasks',{...assignment,id:employeeTasks[0].id,employee:teammate.id},403);
  await mutate(admin,'/tasks',{...assignment,id:task.id,employee:teammate.id},409);
  await mutate(admin,'/tasks',{...assignment,id:employeeTasks[0].id,employee:teammate.id,title:'Reassigned check'});
  assert.ok(!(await call('/tasks',{token:employee})).some(t=>t.id===employeeTasks[0].id));
  assert.ok((await call('/tasks',{token:other})).some(t=>t.title==='Reassigned check'));
  await mutate(employee,'/requests',{type:'Half-Day Leave',half:'Second half',start_date:tomorrow,end_date:tomorrow,reason:'Appointment'});
  await mutate(employee,'/requests',{type:'Late Arrival Permission',start_date:tomorrow,end_date:tomorrow,end_time:'10:30',reason:'Appointment'});
  const timedRequests=await call('/requests',{token:employee});
  assert.equal(timedRequests.find(r=>r.type==='Half-Day Leave').start_time,'13:30');
  assert.equal(timedRequests.find(r=>r.type==='Late Arrival Permission').start_time,'09:00');
  const notes=await call('/notifications',{token:employee});
  assert.ok(notes.some(n=>n.message.includes('Verified')));
  await mutate(employee,'/notifications/read',{});
  assert.ok((await call('/notifications',{token:employee})).every(n=>n.read===1));
  await call('/settings',{token:admin,body:{},headers:{Origin:'https://untrusted.invalid'},status:403});
  await mutate(admin,'/employees/status',{id:person.id,active:0});
  await call('/me',{token:employee,status:401});
  assert.ok((await call('/attendance?from='+yesterday+'&to='+today,{token:admin})).some(r=>r.id===scanned.id));
});
