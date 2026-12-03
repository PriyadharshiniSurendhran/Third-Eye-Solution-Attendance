import {createHash,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {day,instant,iso,local,minutes,shift} from './time.mjs';

export function createApp({db,readMigration,hosted=false}){
  const port=Number(process.env.PORT||3000);
  const origin=process.env.APP_ORIGIN||'http://localhost:'+port;
  const secure=origin.startsWith('https://');
  const production=hosted||process.env.NODE_ENV==='production';
  const demo=process.env.DEMO==='1';
  const uploadLimit=hosted?3*1024*1024:10000000;
  const host=process.env.HOST||'127.0.0.1';
  const localEmployee=process.env.LOCAL_OPEN_EMPLOYEE;
  const localSessions=new Map();
  if(localEmployee && (production||host!=='127.0.0.1'||origin!=='http://localhost:'+port)){
    throw new Error('LOCAL_OPEN_EMPLOYEE requires a non-production localhost server.');
  }
  function localBrowser(req){
    return Boolean(localEmployee && req.socket.remoteAddress==='127.0.0.1' &&
      req.headers.host==='localhost:'+port && req.headers['sec-fetch-site']==='same-origin' &&
      !Object.keys(req.headers).some(name=>name==='forwarded'||name==='via'||name.startsWith('x-forwarded-')));
  }
  if(production && (demo||!secure)) throw new Error('Production requires an HTTPS APP_ORIGIN and DEMO disabled.');
  const {get,all,run,transaction}=db;
  const hash=(value)=>createHash('sha256').update(value).digest('hex');
  function password(value,salt=randomBytes(16).toString('hex')){
    return salt+':'+scryptSync(value,salt,64).toString('hex');
  }
  function matches(value,encoded){
    return timingSafeEqual(Buffer.from(password(value,encoded.split(':')[0])),Buffer.from(encoded));
  }
  function fail(message,status=400){throw Object.assign(new Error(message),{status});}
  function str(value,max=200,min=1){
    if(typeof value!=='string'||value.trim().length<min||value.length>max)fail('Please check the required text fields.');
    return value.trim();
  }
  const optional=(value,max=200)=>value?str(value,max):null;
  function choice(value,allowed){if(!allowed.includes(value))fail('Invalid option.');return value;}
  function date(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||iso(Date.parse(value)).slice(0,10)!==value)fail('Enter a valid date.');
    return value;
  }
  function clock(value){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))fail('Enter a valid time.');return value;}
  function integer(value,min,max){
    if(value===''||value==null||!Number.isInteger(Number(value))||Number(value)<min||Number(value)>max)fail('Invalid number.');
    return Number(value);
  }
  function days(value){if(!/^[0-6](,[0-6]){0,6}$/.test(value))fail('Use comma-separated weekdays, with Sunday as 0.');return [...new Set(value.split(','))].join(',');}
  function secret(value){
    if(typeof value!=='string'||value.length<12||value.length>128)fail('Use a password between 12 and 128 characters.');
    return password(value);
  }
  async function createEmployee(b){
    const username=str(b.username,40);
    if(!/^[a-z0-9_-]+$/i.test(username))fail('Employee IDs use letters, numbers, dashes and underscores.');
    if((await get('SELECT id FROM users WHERE username=?',username)))fail('This employee ID is already in use.',409);
    return (await run("INSERT INTO users(username,role,password,name,barcode) VALUES (?,'EMPLOYEE',?,?,?)",username,secret(b.password),str(b.name),randomBytes(12).toString('hex'))).lastInsertRowid;
  }
  async function initialize(){
    await transaction(async()=>{
   if(db.remote)await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)');
   const version=db.remote?(await get('SELECT COALESCE(MAX(version),0) AS version FROM schema_migrations')).version:
     (await get('PRAGMA user_version')).user_version;
   for(const number of [1,2]){
     if(number<=version)continue;
     await db.exec(readMigration(number));
     if(db.remote)await run('INSERT INTO schema_migrations(version) VALUES (?)',number);
     else await db.exec('PRAGMA user_version='+number);
   }
   if(!(await get("SELECT id FROM users WHERE role='ADMIN'"))){
     const initial=demo?'Admin@12345':process.env.ADMIN_PASSWORD;
     if(!initial)throw new Error('Set ADMIN_PASSWORD for initialization, or DEMO=1 for local development.');
     (await run("INSERT INTO users(username,role,password,name) VALUES ('admin','ADMIN',?,'Administrator')",demo?password(initial):secret(initial)));
     if(demo){
       for(const [username,name,designation,department] of [
         ['EMP-001','Ananya Rao','Operations Lead','Operations'],['EMP-002','Karthik Menon','Support Specialist','Customer Success'],['EMP-003','Meera Shah','People Coordinator','People Operations']
       ]){
         const id=(await createEmployee({username,name,password:'Welcome@2026!'}));
         (await run('UPDATE users SET designation=?,department=?,joined=? WHERE id=?',designation,department,local(Date.now(),'Asia/Kolkata').slice(0,10),id));
       }
     }
   }
    });
  }

  let initialization;
  function ready(){
    if(!initialization)initialization=initialize().catch(error=>{initialization=null;throw error;});
    return initialization;
  }
  const publicFields='id,username,role,name,department,designation,phone,email,joined,start,end,days,active,barcode,photo,must_change';
  const settings=async ()=>(await get('SELECT * FROM settings'));
  const today=async ()=>local(Date.now(),(await settings()).timezone).slice(0,10);
  const employee=async (id)=>{
    const result=(await get("SELECT "+publicFields+" FROM users WHERE id=? AND role='EMPLOYEE'",integer(id,1,Number.MAX_SAFE_INTEGER)));
    if(!result)fail('Employee not found.',404);
    return result;
  };
  const audit=async (actor,action,entity,id,detail=null)=>(await run('INSERT INTO audit(actor,action,entity,record,detail,created) VALUES (?,?,?,?,?,?)',actor,action,entity,id,detail===null?null:JSON.stringify(detail),iso()));
  const notify=async (id,message,key=null)=>(await run('INSERT OR IGNORE INTO notifications(recipient,message,created,event_key) VALUES (?,?,?,?)',id,message,iso(),key));
  const notifyAdmins=async(message,key=null)=>{
    for(const {id} of await all("SELECT id FROM users WHERE role='ADMIN' AND active=1"))await notify(id,message,key);
  };
  async function shiftSettings(person,dateValue,s){
    const assigned=(await get('SELECT start,end,days FROM employee_shift_assignments WHERE employee=? AND effective<=? ORDER BY effective DESC LIMIT 1',person.id,dateValue));
    const defaults=(await get('SELECT start,end,days FROM default_shift_history WHERE effective<=? ORDER BY effective DESC LIMIT 1',dateValue))||s;
    return {start:assigned?.start||defaults.start,end:assigned?.end||defaults.end,days:assigned?.days||defaults.days};
  }
  async function schedule(person,dateValue,s){
    const current=(await shiftSettings(person,dateValue,s));
    return shift(dateValue,current.start,current.end,s.timezone);
  }
  const requestTypes=['Full-Day Leave','Half-Day Leave','Short-Time Permission','Late Arrival Permission','Early Departure Permission'];
  async function approved(employeeId,dateValue){
    return (await all("SELECT * FROM requests WHERE employee=? AND status='Approved' AND start_date<=? AND end_date>=?",employeeId,day(dateValue,1),dateValue));
  }
  function coverage(from,to,requests,zone){
    if(!from||!to||from>=to)return 0;
    const intervals=requests.map(r=>[
      Math.max(Date.parse(from),Date.parse(instant(r.start_date,r.start_time||'00:00',zone))),
      Math.min(Date.parse(to),Date.parse(r.end_time?instant(r.end_date,r.end_time,zone):instant(day(r.end_date,1),'00:00',zone)))
    ]).filter(([a,b])=>a<b).sort(([a],[b])=>a-b);
    let duration=0,end=-Infinity;
    for(const [a,b] of intervals){duration+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}
    return Math.floor(duration/60000);
  }
  async function calculate(row,s){
    const requests=(await approved(row.employee,row.date));
    const latePermission=coverage(row.scheduled_in,row.check_in,requests,s.timezone);
    const earlyPermission=coverage(row.check_out,row.scheduled_out,requests,s.timezone);
    const late=Math.max(0,minutes(row.scheduled_in,row.check_in)-latePermission);
    return {...row,late:late>s.grace?late:0,early:row.check_out?Math.max(0,minutes(row.check_out,row.scheduled_out)-earlyPermission):0,
      overtime:row.check_out?minutes(row.scheduled_out,row.check_out):0,permission:latePermission+earlyPermission};
  }
  async function saveAttendance(row,s){
    const value=(await calculate(row,s));
    (await run(`INSERT INTO attendance(employee,date,scheduled_in,scheduled_out,check_in,check_out,late,early,overtime,permission)
      VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(employee,date) DO UPDATE SET check_in=excluded.check_in,check_out=excluded.check_out,
      late=excluded.late,early=excluded.early,overtime=excluded.overtime,permission=excluded.permission`,
      value.employee,value.date,value.scheduled_in,value.scheduled_out,value.check_in,value.check_out,value.late,value.early,value.overtime,value.permission));
    return (await get('SELECT * FROM attendance WHERE employee=? AND date=?',value.employee,value.date));
  }
  async function scan(b,actor){
    const person=(await get("SELECT "+publicFields+" FROM users WHERE id=? AND barcode=? AND role='EMPLOYEE' AND active=1",actor,str(b.barcode,100).toLowerCase()));
    if(!person)fail('Enter the barcode assigned to your employee account.',404);
    const mode=choice(b.mode,['Check in','Check out']);
    const s=(await settings()),now=iso(),current=local(now,s.timezone).slice(0,10);
    const open=(await get('SELECT * FROM attendance WHERE employee=? AND check_out IS NULL ORDER BY date DESC LIMIT 1',person.id));
    const previous=day(current,-1), previousShift=(await schedule(person,previous,s));
    let dateValue=current;
    if(previousShift[1]>=now && local(previousShift[1],s.timezone).slice(0,10)===current)dateValue=previous;
    if(mode==='Check in'){
      if(open && open.scheduled_out>=iso(Date.now()-12*3600000))fail('An active check-in already exists.',409);
      if((await get('SELECT id FROM attendance WHERE employee=? AND date=?',person.id,dateValue)))fail('Attendance already recorded for this shift.',409);
    } else {
      if(!open||open.scheduled_out<iso(Date.now()-12*3600000))fail('No active check-in. Use an attendance correction for older shifts.',409);
      if(Date.parse(now)-Date.parse(open.check_in)<30000)fail('Scan recorded recently. Try again after 30 seconds.',409);
    }
    const [scheduled_in,scheduled_out]=(await schedule(person,dateValue,s));
    const row=mode==='Check in'?{employee:person.id,date:dateValue,scheduled_in,scheduled_out,check_in:now,check_out:null}:{...open,check_out:now};
    const saved=(await saveAttendance(row,s));
    (await audit(actor,mode,'attendance',saved.id,{timestamp:now}));
    return {...saved,name:person.name};
  }
  async function report(query,only){
    const s=await settings(),now=iso(),current=local(now,s.timezone).slice(0,10);
    const from=date(query.get('from')||current),to=date(query.get('to')||current);
    if(to<from||day(from,366)<to)fail('Choose a date range of at most 367 days.');
    const [records,holidayRows,leave,correctionRows,defaults,assignmentRows,people]=await Promise.all([
      all('SELECT * FROM attendance WHERE date BETWEEN ? AND ? AND (? IS NULL OR employee=?)',from,to,only,only),
      all('SELECT date FROM holidays WHERE date BETWEEN ? AND ?',from,to),
      all("SELECT employee,start_date,end_date FROM requests WHERE type='Full-Day Leave' AND status='Approved' AND end_date>=? AND start_date<=? AND (? IS NULL OR employee=?)",from,to,only,only),
      all(`SELECT audit.record,audit.detail,audit.created,users.name AS admin
        FROM audit JOIN users ON users.id=audit.actor JOIN attendance ON attendance.id=audit.record
        WHERE audit.entity='attendance' AND audit.action='Correct attendance'
          AND attendance.date BETWEEN ? AND ? AND (? IS NULL OR attendance.employee=?)
        ORDER BY audit.id`,from,to,only,only),
      all('SELECT * FROM default_shift_history WHERE effective<=? ORDER BY effective DESC',to),
      all('SELECT * FROM employee_shift_assignments WHERE effective<=? AND (? IS NULL OR employee=?) ORDER BY effective DESC',to,only,only),
      all("SELECT id,username,name,department,active,joined FROM users WHERE role='EMPLOYEE' AND (? IS NULL OR id=?) ORDER BY name",only,only),
    ]);
    const holidays=new Set(holidayRows.map(row=>row.date));
    const stored=new Map(records.map(row=>[row.employee+':'+row.date,row]));
    const corrections=new Map();
    for(const event of correctionRows){
      const events=corrections.get(event.record)||[];
      events.push({...JSON.parse(event.detail),admin:event.admin,created:event.created});
      corrections.set(event.record,events);
    }
    const assignments=new Map();
    for(const assignment of assignmentRows){
      const entries=assignments.get(assignment.employee)||[];
      entries.push(assignment);
      assignments.set(assignment.employee,entries);
    }
    const result=[];
    for(const person of people){
      if((query.get('employee')&&String(person.id)!==query.get('employee'))||(query.get('department')&&person.department!==query.get('department')))continue;
      for(let d=from;d<=to;d=day(d,1)){
        const saved=stored.get(person.id+':'+d);
        if(!saved&&(!person.active||d>current||(person.joined&&d<person.joined)))continue;
        const assigned=assignments.get(person.id)?.find(item=>item.effective<=d);
        const fallback=defaults.find(item=>item.effective<=d)||s;
        if(!saved&&!holidays.has(d)&&!(assigned?.days||fallback.days).split(',').includes(String(new Date(d+'T00:00:00Z').getUTCDay())))continue;
        const [scheduled_in,scheduled_out]=saved?[saved.scheduled_in,saved.scheduled_out]:
          shift(d,assigned?.start||fallback.start,assigned?.end||fallback.end,s.timezone);
        const onLeave=leave.some(r=>r.employee===person.id&&r.start_date<=d&&d<=r.end_date);
        const status=saved?(!saved.check_out&&now>scheduled_out?'Incomplete Attendance':saved.late?'Late':saved.early?'Early Departure':saved.permission?'Permission':saved.overtime?'Overtime':'Present'):
          holidays.has(d)?'Holiday':onLeave?'On Leave':now>iso(Date.parse(scheduled_in)+s.grace*60000)?'Absent':'Scheduled';
        if(query.get('status')&&query.get('status')!==status)continue;
        result.push({employee:person.id,username:person.username,name:person.name,department:person.department,date:d,scheduled_in,scheduled_out,late:0,early:0,overtime:0,permission:0,...saved,status,corrections:saved?corrections.get(saved.id)||[]:[]});
      }
    }
    return result.sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
  }
  async function reminders(){
    const now=iso(),soon=iso(Date.now()+86400000),s=(await settings());
    if(s.deadline_reminders)await run(`INSERT OR IGNORE INTO notifications(recipient,message,created,event_key)
      SELECT admins.id,'Overdue task: '||tasks.title,?,'overdue-'||tasks.id
      FROM tasks CROSS JOIN users AS admins
      WHERE tasks.status IN ('Assigned','In Progress','Rejected') AND tasks.due<?
        AND admins.role='ADMIN' AND admins.active=1
      UNION ALL
      SELECT employee,'Due within 24 hours: '||title,?,'due-'||id
      FROM tasks WHERE status IN ('Assigned','In Progress','Rejected') AND due BETWEEN ? AND ?`,now,now,now,now,soon);
    if(s.attendance_reminders)await run(`INSERT OR IGNORE INTO notifications(recipient,message,created,event_key)
      SELECT admins.id,'Missing check-out: '||employees.name,?,'incomplete-'||attendance.id
      FROM attendance JOIN users AS employees ON employees.id=attendance.employee
      CROSS JOIN users AS admins
      WHERE attendance.check_out IS NULL AND attendance.scheduled_out<?
        AND admins.role='ADMIN' AND admins.active=1`,now,now);
  }
  const taskList=async (user)=>(await all(`SELECT t.*,u.name,u.username,s.id AS submission_id,s.description AS completion,s.file AS report,s.created AS submitted,
    (SELECT comment FROM reviews WHERE submission=s.id ORDER BY id DESC LIMIT 1) AS review_comment,
    CASE WHEN t.status IN ('Assigned','In Progress','Rejected') AND t.due<? THEN 'Overdue' ELSE t.status END AS display_status
    FROM tasks t JOIN users u ON u.id=t.employee LEFT JOIN submissions s ON s.id=(SELECT MAX(id) FROM submissions WHERE task=t.id)
    WHERE (?='ADMIN' OR t.employee=?) ORDER BY t.id DESC`,iso(),user.role,user.id));
  const requestList=async (user)=>(await all(`SELECT r.*,u.name,u.username FROM requests r JOIN users u ON u.id=r.employee
    WHERE (?='ADMIN' OR r.employee=?) ORDER BY r.id DESC`,user.role,user.id));
  async function saveFile(file,owner,imageOnly=false){
    if(!file)return null;
    const mime=choice(file.mime,imageOnly?['image/png','image/jpeg']:['application/pdf','image/png','image/jpeg']);
    const maximum=Math.min((await settings()).max_upload,uploadLimit);
    if(typeof file.data!=='string'||file.data.length>Math.ceil(maximum/3)*4){
      fail('Choose a file no larger than '+Math.floor(maximum/1024/1024)+' MB.');
    }
    const content=Buffer.from(file.data,'base64');
    const signatures={'application/pdf':'255044462d','image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff'};
    if(content.length>maximum||!content.subarray(0,8).toString('hex').startsWith(signatures[mime]))fail('The file type or size is not allowed.');
    return (await run('INSERT INTO files(owner,name,mime,content) VALUES (?,?,?,?)',owner,str(file.name,240),mime,content)).lastInsertRowid;
  }
  async function body(req){
    const chunks=[];let size=0;
    for await(const chunk of req){
      size+=chunk.length;
      if(size>(hosted?4500000:15000000))fail('Request is too large.',413);
      chunks.push(chunk);
    }
    let value;
    try{value=JSON.parse(Buffer.concat(chunks).toString());}catch{fail('Invalid JSON.');}
    if(!value||typeof value!=='object'||Array.isArray(value))fail('Invalid request body.');
    return value;
  }
  async function session(req){
    const bearer=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const cookie=req.headers.cookie?.match(/(?:^|; )staff_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    const token=bearer||cookie;
    const tokenHash=token&&hash(token);
    const temporary=tokenHash&&localSessions.get(tokenHash);
    if(temporary&&temporary.expires<=Date.now())localSessions.delete(tokenHash);
    if(temporary&&temporary.expires>Date.now()&&!bearer&&localBrowser(req)){
      const user=(await get("SELECT "+publicFields+" FROM users WHERE id=? AND username=? AND role='EMPLOYEE' AND active=1",temporary.id,localEmployee));
      if(user)return {user:{...user,must_change:0},token:tokenHash,expires:temporary.expires,temporary:true};
    }
    const login=token&&(await get(`SELECT ${publicFields.split(',').map(field=>'users.'+field).join(',')},sessions.expires AS session_expires
      FROM sessions JOIN users ON users.id=sessions.user_id
      WHERE sessions.token=? AND sessions.expires>? AND users.active=1`,tokenHash,Date.now()));
    if(!login)fail('Sign in to continue.',401);
    const {session_expires:expires,...user}=login;
    return {user,token:tokenHash,expires};
  }
  function cookie(res,value,age){
    res.setHeader('Set-Cookie','staff_session='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(secure?'; Secure':''));
  }
  async function login(req,res,b){
    const username=str(b.username,64),value=b.password,address=req.socket.remoteAddress||'unknown';
    if(typeof value!=='string'||value.length>128)fail('Invalid credentials.',401);
    const now=Date.now(),attempt=(await get('SELECT * FROM attempts WHERE address=? AND expires>?',address,now));
    if(attempt?.count>=12)fail('Too many attempts. Try again in 15 minutes.',429);
    const account=(await get('SELECT id,password,active FROM users WHERE username=?',username));
    const valid=matches(value,account?.password||fallbackPassword);
    if(!valid||!account?.active){
      await run(`INSERT INTO attempts(address,count,expires) VALUES (?,1,?)
        ON CONFLICT(address) DO UPDATE SET
          count=CASE WHEN attempts.expires>? THEN attempts.count+1 ELSE 1 END,
          expires=CASE WHEN attempts.expires>? THEN attempts.expires ELSE excluded.expires END`,
        address,now+900000,now,now);
      fail('Invalid credentials.',401);
    }
    const token=randomBytes(32).toString('hex'),expires=now+28800000;
    (await transaction(async ()=>{
      (await run('DELETE FROM sessions WHERE expires<=?',now));
      (await run('DELETE FROM attempts WHERE expires<=?',now));
      (await run('INSERT INTO sessions VALUES (?,?,?)',hash(token),account.id,expires));
      (await audit(account.id,'Sign in','user',account.id));
    }));
    const user=(await get('SELECT '+publicFields+' FROM users WHERE id=?',account.id));
    if(b.client==='native')return {user,token,expires};
    cookie(res,token,28800);
    return {user,expires};
  }
  const fallbackPassword=password(randomBytes(32).toString('hex'));
  function employeeFields(b){
    const start=b.start?clock(b.start):null,end=b.end?clock(b.end):null;
    if(Boolean(start)!==Boolean(end)||start&&start===end)fail('Provide two distinct shift times or leave both blank.');
    return [str(b.name),optional(b.department),optional(b.designation),optional(b.phone,40),optional(b.email,254),
      b.joined?date(b.joined):null,start,end,b.days?days(b.days):null];
  }
  const ok={ok:true};
  async function api(req,res,url){
    const route=url.pathname.slice('/api/v1'.length), q=url.searchParams, method=req.method;
    const writing=method==='POST';
    if(method!=='GET'&&!writing)fail('Method not allowed.',405);
    if(writing){
      const native=route==='/login'||Boolean(req.headers.authorization);
      if(req.headers.origin?req.headers.origin!==origin:(!native||req.headers.cookie))fail('Invalid request origin.',403);
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail('JSON is required.',415);
    }
    const b=writing?await body(req):{};
    if(route==='/login'&&writing)return (await login(req,res,b));
    if(route==='/local-open'&&writing){
      if(!localBrowser(req))fail('Local employee access is unavailable.',404);
      const employee=(await get("SELECT id FROM users WHERE username=? AND role='EMPLOYEE' AND active=1",localEmployee));
      if(!employee)fail('The selected local employee is unavailable.',404);
      const token=randomBytes(32).toString('hex'),expires=Date.now()+8*3600000;
      for(const [key,value] of localSessions)if(value.expires<=Date.now())localSessions.delete(key);
      localSessions.set(hash(token),{id:employee.id,expires});
      (await audit(employee.id,'Open local employee portal','user',employee.id));
      cookie(res,token,28800);
      return ok;
    }
    const {user:u,token,expires,temporary}=(await session(req));
    if(route==='/me'&&!writing)return {user:u,expires,timezone:(await settings()).timezone,demo};
    if(route==='/logout'&&writing){localSessions.delete(token);(await run('DELETE FROM sessions WHERE token=?',token));cookie(res,'',0);return ok;}
    if(route==='/password'&&writing){
      if(temporary)fail('Sign in with your password to change it.',403);
      const old=(await get('SELECT password FROM users WHERE id=?',u.id)).password;
      if(typeof b.current!=='string'||b.current.length>128||!matches(b.current,old))fail('Current password is incorrect.',403);
      if(b.current===b.password)fail('Choose a different password.');
      const updated=secret(b.password);
      (await transaction(async ()=>{
        (await run('UPDATE users SET password=?,must_change=0 WHERE id=?',updated,u.id));
        (await run('DELETE FROM sessions WHERE user_id=? AND token<>?',u.id,token));
        (await audit(u.id,'Change password','user',u.id));
      }));return ok;
    }
    if(u.must_change)fail('Change your password to continue.',403);
    const admin=u.role==='ADMIN';
    if(route==='/dashboard'&&!writing){
      (await reminders());
      const preferences=await settings();
      const current=local(Date.now(),preferences.timezone).slice(0,10), own=admin?null:u.id;
      const [rows,workingShift,total,tasks,requests,activities]=await Promise.all([
        report(new URLSearchParams({from:day(current,admin?-61:-29),to:current}),own),
        shiftSettings(u,current,preferences),
        admin?get("SELECT COUNT(*) AS total FROM users WHERE role='EMPLOYEE' AND active=1").then(row=>row.total):1,
        taskList(u),
        requestList(u),
        admin?all('SELECT audit.action,audit.entity,audit.created,users.name FROM audit JOIN users ON actor=users.id ORDER BY audit.id DESC LIMIT 12'):[],
      ]);
      const daily=rows.filter(row=>row.date===current);
      return {today:current,settings:{timezone:preferences.timezone,...workingShift},daily,rows,total,tasks,requests,activities};
    }
    if(route==='/notifications'&&!writing){(await reminders());return (await all('SELECT * FROM notifications WHERE recipient=? ORDER BY id DESC LIMIT 100',u.id));}
    if(route==='/notifications/read'&&writing){(await run('UPDATE notifications SET read=1 WHERE recipient=?',u.id));return ok;}
    if(route==='/attendance'&&!writing)return (await report(q,admin?null:u.id));
    if(route==='/tasks'&&!writing)return (await taskList(u));
    if(route==='/tasks/history'&&!writing){
      const id=integer(q.get('id'),1,Number.MAX_SAFE_INTEGER);
      if(!(await get('SELECT id FROM tasks WHERE id=? AND (?=1 OR employee=?)',id,Number(admin),u.id)))fail('Task not found.',404);
      return (await all(`SELECT s.id,s.description,s.file,s.created,r.status,r.comment,r.created AS reviewed,u.name AS reviewer
        FROM submissions s LEFT JOIN reviews r ON r.submission=s.id LEFT JOIN users u ON u.id=r.admin
        WHERE s.task=? ORDER BY s.id DESC,r.id DESC`,id));
    }
    if(route==='/requests'&&!writing)return (await requestList(u));
    if(route.startsWith('/files/')&&!writing){
      const id=integer(route.split('/')[2],1,Number.MAX_SAFE_INTEGER);
      const file=(await get('SELECT * FROM files WHERE id=?',id));
      if(!file||(!admin&&file.owner!==u.id&&!(await get('SELECT id FROM tasks WHERE attachment=? AND employee=?',id,u.id))))fail('File not found.',404);
      const inline=(file.mime.startsWith('image/')&&q.get('inline')==='1');
      res.writeHead(200,{'Content-Type':file.mime,'Content-Disposition':(inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(file.name)});
      res.end(file.content);return;
    }
    if(route==='/profile'&&writing){
      (await transaction(async ()=>{
        const photo=(await saveFile(b.photo,u.id,true));
        (await run('UPDATE users SET phone=?,email=?,photo=COALESCE(?,photo) WHERE id=?',optional(b.phone,40),optional(b.email,254),photo,u.id));
        (await audit(u.id,'Update profile','user',u.id));
      }));return ok;
    }
    if(route==='/tasks/progress'&&writing){
      const id=integer(b.id,1,Number.MAX_SAFE_INTEGER);
      if(!(await run("UPDATE tasks SET status='In Progress' WHERE id=? AND employee=? AND status='Assigned'",id,u.id)).changes)fail('Task cannot be updated.',409);
      return ok;
    }
    if(route==='/tasks/submit'&&writing)return (await transaction(async ()=>{
      const task=(await get("SELECT * FROM tasks WHERE id=? AND employee=? AND status IN ('Assigned','In Progress','Rejected')",integer(b.id,1,Number.MAX_SAFE_INTEGER),u.id));
      if(!task)fail('Task cannot be submitted.',409);
      if(task.mandatory&&!b.file)fail('Attach the required report.');
      const file=(await saveFile(b.file,u.id));
      (await run('INSERT INTO submissions(task,description,file,created) VALUES (?,?,?,?)',task.id,str(b.description,5000),file,iso()));
      (await run("UPDATE tasks SET status='Submitted' WHERE id=?",task.id));
      (await audit(u.id,'Submit report','task',task.id));
      (await notifyAdmins(u.name+' submitted '+task.title));
      return ok;
    }));
    if(route==='/requests'&&writing)return (await transaction(async ()=>{
      if(admin)fail('Employee access required.',403);
      const type=choice(b.type,requestTypes),requestedDate=date(b.start_date);
      let start=requestedDate;
      const preferences=await settings(),zone=preferences.timezone;
      let end=date(b.end_date),startTime=null,endTime=null;
      if(type==='Half-Day Leave'&&b.half){
        const half=choice(b.half,['First half','Second half']);
        const [shiftStart,shiftEnd]=await schedule(u,start,preferences);
        const midpoint=Math.floor((Date.parse(shiftStart)+Date.parse(shiftEnd))/120000)*60000;
        const from=local(half==='First half'?shiftStart:midpoint,zone);
        const to=local(half==='First half'?midpoint:shiftEnd,zone);
        start=from.slice(0,10);
        startTime=from.slice(11,16);endTime=to.slice(11,16);end=to.slice(0,10);
      }else if(type!=='Full-Day Leave'){
        startTime=type==='Late Arrival Permission'&&!b.start_time?(await shiftSettings(u,start,preferences)).start:clock(b.start_time);
        endTime=clock(b.end_time);
      }
      if(requestedDate<day(local(Date.now(),zone).slice(0,10),preferences.leave_notice)||end<start||end>day(start,366)||(start===end&&startTime&&endTime<=startTime))fail('Choose a valid advance request period and meet the configured minimum notice.');
      if(startTime&&instant(start,startTime,zone)<iso())fail('Choose a future start time.');
      const file=(await saveFile(b.file,u.id));
      const id=(await run('INSERT INTO requests(employee,type,start_date,end_date,start_time,end_time,reason,file) VALUES (?,?,?,?,?,?,?,?)',u.id,type,start,end,startTime,endTime,str(b.reason,3000),file)).lastInsertRowid;
      (await audit(u.id,'Submit request','request',id));
      (await notifyAdmins(u.name+' requested '+type));
      return ok;
    }));
    if(route==='/requests/cancel'&&writing){
      const id=integer(b.id,1,Number.MAX_SAFE_INTEGER);
      if(!(await run("UPDATE requests SET status='Cancelled' WHERE id=? AND employee=? AND status='Pending'",id,u.id)).changes)fail('Request cannot be cancelled.',409);
      return ok;
    }
    if(route==='/attendance/scan'&&writing){
      if(admin)fail('Employee access required.',403);
      return transaction(()=>scan(b,u.id));
    }
    if(!admin)fail('Administrator access required.',403);
    if(route==='/employees'&&!writing)return (await all("SELECT "+publicFields+" FROM users WHERE role='EMPLOYEE' ORDER BY name"));
    if(route==='/employees'&&writing)return (await transaction(async ()=>{
      const id=b.id?(await employee(b.id)).id:(await createEmployee(b));
      const photo=(await saveFile(b.photo,id,true));
      const fields=employeeFields(b);
      const effective=b.effective?date(b.effective):(await today());
      if(effective<(await today()))fail('Schedule changes must start today or later.');
      const [start,end,workingDays]=fields.slice(6);
      (await run('UPDATE users SET name=?,department=?,designation=?,phone=?,email=?,joined=?,start=?,end=?,days=?,photo=COALESCE(?,photo) WHERE id=?',...fields,photo,id));
      (await run('INSERT OR REPLACE INTO employee_shift_assignments VALUES (?,?,?,?,?)',id,effective,start,end,workingDays));
      (await audit(u.id,b.id?'Edit employee':'Create employee','user',id));
      return ok;
    }));
    if(route==='/employees/status'&&writing)return (await transaction(async ()=>{
      const person=(await employee(b.id)),active=integer(b.active,0,1);
      (await run('UPDATE users SET active=? WHERE id=?',active,person.id));
      if(!active)(await run('DELETE FROM sessions WHERE user_id=?',person.id));
      (await audit(u.id,active?'Activate employee':'Deactivate employee','user',person.id));
      return ok;
    }));
    if(route==='/employees/password'&&writing)return (await transaction(async ()=>{
      const person=(await employee(b.id));
      (await run('UPDATE users SET password=?,must_change=1 WHERE id=?',secret(b.password),person.id));
      (await run('DELETE FROM sessions WHERE user_id=?',person.id));
      (await audit(u.id,'Reset password','user',person.id));
      return ok;
    }));
    if(route==='/attendance/correct'&&writing)return (await transaction(async ()=>{
      const person=(await employee(b.employee)),d=date(b.date),s=(await settings());
      const before=(await get('SELECT * FROM attendance WHERE employee=? AND date=?',person.id,d));
      const zone=s.timezone;
      const [scheduled_in,scheduled_out]=before?[before.scheduled_in,before.scheduled_out]:(await schedule(person,d,s));
      const parse=(value)=>{
        if(typeof value!=='string'||value.length!==16||value[10]!=='T')fail('Enter a date and time.');
        return instant(date(value.slice(0,10)),clock(value.slice(11)),zone);
      };
      const check_in=parse(b.check_in),check_out=b.check_out?parse(b.check_out):null;
      if(check_in>iso()||check_out&&(check_out<check_in||check_out>iso()))fail('Check-out must follow check-in. Times cannot be in the future.');
      const saved=(await saveAttendance({employee:person.id,date:d,scheduled_in,scheduled_out,check_in,check_out},s));
      (await audit(u.id,'Correct attendance','attendance',saved.id,{reason:str(b.reason,2000),before,after:saved}));
      (await notify(person.id,'Attendance corrected for '+d));
      return saved;
    }));
    if(route==='/tasks'&&writing)return (await transaction(async ()=>{
      const ids=Array.isArray(b.employees)?b.employees:[b.employee];
      if(!ids.length||ids.length>100||(b.id&&ids.length!==1))fail('Choose between 1 and 100 employees, or one employee when editing.');
      const task=b.id?await get('SELECT * FROM tasks WHERE id=?',integer(b.id,1,Number.MAX_SAFE_INTEGER)):null;
      if(b.id&&!task)fail('Task not found.',404);
      const people=[];
      for(const id of new Set(ids.map(id=>integer(id,1,Number.MAX_SAFE_INTEGER)))){
        const person=await employee(id);
        if(!person.active&&task?.employee!==person.id)fail('Choose an active employee.');
        people.push(person);
      }
      const zone=(await settings()).timezone;
      const assigned=date(b.assigned),due=instant(date(b.due?.slice(0,10)),clock(b.due?.slice(11)),zone);
      if(local(due,zone).slice(0,10)<assigned)fail('Deadline precedes assignment date.');
      const title=str(b.title),description=str(b.description,5000),priority=choice(b.priority,['Low','Medium','High','Urgent']);
      const mandatory=b.mandatory===true?1:0;
      const file=await saveFile(b.file,u.id);
      if(task){
        const person=people[0],reassigned=task.employee!==person.id;
        if(reassigned&&(!['Assigned','In Progress'].includes(task.status)||await get('SELECT id FROM submissions WHERE task=?',task.id))){
          fail('Only tasks without submitted work can be reassigned.',409);
        }
        await run('UPDATE tasks SET employee=?,title=?,description=?,priority=?,assigned=?,due=?,mandatory=?,attachment=?,status=? WHERE id=?',
          person.id,title,description,priority,assigned,due,mandatory,file??task.attachment,reassigned?'Assigned':task.status,task.id);
        await audit(u.id,reassigned?'Reassign task':'Edit task','task',task.id,reassigned?{from:task.employee,to:person.id}:null);
        if(reassigned){
          await notify(task.employee,'Task reassigned: '+task.title);
          await notify(person.id,'New task: '+title);
        }
        return ok;
      }
      for(const person of people){
        const id=(await run('INSERT INTO tasks(employee,title,description,priority,assigned,due,mandatory,attachment) VALUES (?,?,?,?,?,?,?,?)',
          person.id,title,description,priority,assigned,due,mandatory,file)).lastInsertRowid;
        await audit(u.id,'Assign task','task',id);
        await notify(person.id,'New task: '+title);
      }
      return ok;
    }));
    if(route==='/tasks/review'&&writing)return (await transaction(async ()=>{
      const task=(await get("SELECT * FROM tasks WHERE id=? AND status IN ('Submitted','Under Review')",integer(b.id,1,Number.MAX_SAFE_INTEGER)));
      if(!task)fail('This task is unavailable for review.',409);
      const submission=(await get('SELECT id FROM submissions WHERE task=? ORDER BY id DESC LIMIT 1',task.id));
      if(submission.id!==Number(b.submission_id))fail('This submission changed. Refresh and review the latest report.',409);
      const status=choice(b.status,['Under Review','Verified','Rejected']);
      const comment=status==='Rejected'?str(b.comment,2000):optional(b.comment,2000)||'';
      (await run('INSERT INTO reviews(submission,admin,status,comment,created) VALUES (?,?,?,?,?)',submission.id,u.id,status,comment,iso()));
      (await run('UPDATE tasks SET status=? WHERE id=?',status,task.id));
      (await audit(u.id,status,'task',task.id,{submission:submission.id,comment}));
      if(status!=='Under Review')(await notify(task.employee,status+': '+task.title));
      return ok;
    }));
    if(route==='/requests/review'&&writing)return (await transaction(async ()=>{
      const r=(await get("SELECT * FROM requests WHERE id=? AND status='Pending'",integer(b.id,1,Number.MAX_SAFE_INTEGER)));
      if(!r)fail('This request has already been resolved.',409);
      const status=choice(b.status,['Approved','Rejected']), comment=optional(b.comment,2000);
      (await run('UPDATE requests SET status=?,comment=?,reviewer=?,reviewed=? WHERE id=?',status,comment,u.id,iso(),r.id));
      if(status==='Approved')for(const row of (await all('SELECT * FROM attendance WHERE employee=? AND date BETWEEN ? AND ?',r.employee,day(r.start_date,-1),r.end_date)))(await saveAttendance(row,(await settings())));
      (await audit(u.id,status,'request',r.id,{comment}));
      (await notify(r.employee,r.type+' was '+status.toLowerCase()));
      return ok;
    }));
    if(route==='/settings'&&!writing)return {settings:(await settings()),holidays:(await all('SELECT * FROM holidays ORDER BY date')),sessions:(await all('SELECT expires FROM sessions WHERE user_id=? AND expires>?',u.id,Date.now())),audit:(await all('SELECT audit.*,users.name FROM audit JOIN users ON users.id=actor ORDER BY audit.id DESC LIMIT 100'))};
    if(route==='/settings'&&writing)return (await transaction(async ()=>{
      const tz=str(b.timezone,100),start=clock(b.start),end=clock(b.end);
      try{local(Date.now(),tz);}catch{fail('Enter an IANA timezone such as Asia/Kolkata.');}
      if(start===end)fail('Shift start and end must differ.');
      const workingDays=days(b.days),effective=(await today());
      (await run('UPDATE settings SET timezone=?,grace=?,start=?,end=?,days=?,max_upload=?,leave_notice=?,deadline_reminders=?,attendance_reminders=?',
        tz,integer(b.grace,0,180),start,end,workingDays,integer(b.max_upload,1024,10000000),integer(b.leave_notice??0,0,90),
        b.deadline_reminders===false?0:1,b.attendance_reminders===false?0:1));
      (await run('INSERT OR REPLACE INTO default_shift_history VALUES (?,?,?,?)',effective,start,end,workingDays));
      (await audit(u.id,'Update settings','settings',1));
      return ok;
    }));
    if(route==='/settings/holiday'&&writing)return (await transaction(async ()=>{
      const d=date(b.date);
      if(b.remove===true)(await run('DELETE FROM holidays WHERE date=?',d));
      else (await run('INSERT OR REPLACE INTO holidays VALUES (?,?)',d,str(b.name)));
      (await audit(u.id,b.remove?'Remove holiday':'Save holiday','settings',1,{date:d}));
      return ok;
    }));
    if(route==='/settings/sessions'&&writing){
      (await run('DELETE FROM sessions WHERE user_id=? AND token<>?',u.id,token));
      return ok;
    }
    fail('Route not found.',404);
  }
  async function handle(req,res){
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
    try{
      const url=new URL(req.url,origin);
      if(url.pathname.startsWith('/api/v1/')){
        await ready();
        const result=await api(req,res,url);
        if(!res.writableEnded){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));}
        return;
      }
      fail('Page not found.',404);
    }catch(error){
      if(res.headersSent){res.destroy();return;}
      if(!error.status)console.error(error);
      res.writeHead(error.status||500,{'Content-Type':'application/json'});
      res.end(JSON.stringify({error:error.status?error.message:'An unexpected error occurred.'}));
    }
  }
  let tail=Promise.resolve();
  function queue(work){
    if(db.remote)return work();
    const result=tail.then(work);
    tail=result.catch(()=>{});
    return result;
  }
  return {
    handleRequest:(req,res)=>queue(()=>handle(req,res)),
    refreshReminders:()=>queue(()=>transaction(reminders)),
    ready,host,port,origin,
  };
}
