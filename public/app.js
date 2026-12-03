import {barcode} from './barcode.js';
const root=document.querySelector('#app'), dialog=document.querySelector('#dialog'), toastBox=document.querySelector('#toast');
const icons={
 dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 employees:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 3a4 4 0 0 1 0 8',
 scan:'M3 7V4h4m10 0h4v3m0 10v3h-4m-10 0H3v-3M7 8v8m4-8v8m3-8v8m3-8v8',
 attendance:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3 2',
 tasks:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8m-8 4h8',
 verification:'m9 12 2 2 4-4m5 2a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
 requests:'M3 6h18v15H3zM7 3v6m10-6v6M3 11h18',
 notifications:'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8m-8 12a2 2 0 0 0 4 0',
 settings:'M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4',
 menu:'M4 6h16M4 12h16M4 18h16'
};
const icon=(name)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>';
const esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={dashboard:'Dashboard',employees:'Employees',scan:'Scan attendance',attendance:'Attendance reports',tasks:'Tasks',verification:'Task verification',requests:'Leave & permissions',notifications:'Notifications',settings:'Settings'};
const state={user:null,timezone:'Asia/Kolkata',employees:[],query:{},notifications:[],data:null};
const admin=()=>state.user?.role==='ADMIN';
const navigation=()=>admin()?Object.keys(paths).filter(key=>key!=='scan'):['dashboard','scan','attendance','tasks','requests','notifications'];
const page=()=>navigation().includes(location.hash.slice(1))?location.hash.slice(1):'dashboard';
const dateOnly=(distance=0)=>{
  const local=new Intl.DateTimeFormat('en-CA',{timeZone:state.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  return new Date(Date.parse(local+'T00:00:00Z')+distance*86400000).toISOString().slice(0,10);
};
const time=(value,full=false)=>value?new Intl.DateTimeFormat('en-IN',{timeZone:state.timezone,...(full?{dateStyle:'medium',timeStyle:'short'}:{timeStyle:'short'})}).format(new Date(value)):'—';
const brand=()=>'<div class="brand"><img src="/third-eye-solution.jpg" alt="Third Eye Solution" width="387" height="198"></div>';
const btn=(label,action,style='')=>'<button type="button" class="btn '+style+'" data-action="'+esc(action)+'">'+esc(label)+'</button>';
const link=(label,url,style='')=>'<a class="btn '+style+'" href="'+esc(url)+'">'+esc(label)+'</a>';
const status=(value)=>{
  const style=['Present','Active','Approved','Verified','Overtime'].includes(value)?'good':['Pending','Late','Submitted','In Progress','Under Review','Permission','Early Departure'].includes(value)?'warn':['Absent','Inactive','Rejected','Overdue','Incomplete Attendance'].includes(value)?'bad':'';
  return '<span class="pill '+style+'">'+esc(value)+'</span>';
};
const avatar=(p,large=false)=>p.photo?'<img class="avatar '+(large?'large':'')+'" alt="" src="/api/v1/files/'+p.photo+'?inline=1">':'<span class="avatar '+(large?'large':'')+'">'+esc(p.name.split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase())+'</span>';
const title=(name,description,actions='')=>'<header class="title"><div><h1>'+esc(name)+'</h1><p>'+esc(description)+'</p></div><div class="actions">'+actions+'</div></header>';
const panel=(name,content,description='')=>'<section class="panel"><h2>'+esc(name)+'</h2>'+(description?'<p class="sub">'+esc(description)+'</p>':'')+content+'</section>';
const list=(rows,empty)=>rows.length?'<ul class="list">'+rows.map(([label,detail])=>'<li><span>'+label+'</span><span>'+detail+'</span></li>').join('')+'</ul>':'<p class="empty">'+esc(empty)+'</p>';
const table=(headers,rows,empty='No records found.')=>rows.length?'<div class="table"><table><thead><tr>'+headers.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">'+esc(empty)+'</p>';
const options=(values,selected)=>values.map(value=>{
  const [key,label]=Array.isArray(value)?value:[value,value];
  return '<option value="'+esc(key)+'"'+(String(key)===String(selected??'')?' selected':'')+'>'+esc(label)+'</option>';
}).join('');
function input(label,name,value='',type='text',attributes=''){
  return '<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attributes+'></label>';
}
const select=(label,name,values,value)=>'<label>'+esc(label)+'<select name="'+name+'">'+options(values,value)+'</select></label>';
const textarea=(label,name,required=true)=>'<label class="wide">'+esc(label)+'<textarea name="'+name+'" maxlength="5000" '+(required?'required':'')+'></textarea></label>';
const upload=(label,name='file',images=false)=>input(label,name,'','file','accept="'+(images?'image/png,image/jpeg':'application/pdf,image/png,image/jpeg')+'"');
const metric=(label,value,symbol)=>'<div class="metric"><div class="metric-label">'+esc(label)+'<span class="metric-icon">'+icon(symbol)+'</span></div><strong>'+esc(value)+'</strong></div>';
const download=(id,label)=>id?link(label,'/api/v1/files/'+id):'—';
const pageCache=new Map();
const pageCacheDuration=15000;
let cacheRevision=0;
let notificationRefreshUntil=0;
let refreshId=0;
function invalidatePageCache(){
  pageCache.clear();
  notificationRefreshUntil=0;
  cacheRevision++;
  refreshId++;
}
let toastTimer;
function toast(message,error=false){
  clearTimeout(toastTimer);toastBox.className=error?'error':'';toastBox.textContent=message;toastBox.hidden=false;
  toastTimer=setTimeout(()=>toastBox.hidden=true,4200);
}
async function api(path,body){
  const response=await fetch('/api/v1'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const payload=await response.json();
  if(!response.ok){
    const error=Object.assign(new Error(payload.error),{status:response.status});
    if(error.status===401&&state.user){invalidatePageCache();state.user=null;state.scan=null;login();}
    throw error;
  }
  if(body!==undefined)invalidatePageCache();
  return payload;
}
function formDialog(label,fields,submit,onSave,formAction){
  dialog.innerHTML='<div class="modal-head"><h2>'+esc(label)+'</h2>'+btn('Close','close')+'</div><form class="form"><div class="form-grid">'+fields+'</div><div class="actions dialog-foot"><button class="btn primary">'+esc(submit)+'</button></div></form>';
  if(formAction)formAction(dialog.querySelector('form'));
  dialog.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();
    busy(event.submitter,async()=>{
      await onSave(await serialize(event.currentTarget));
      dialog.close();toast('Changes saved.');await refresh();
    });
  });
  dialog.showModal();
}
function infoDialog(label,content){
  dialog.innerHTML='<div class="modal-head"><h2>'+esc(label)+'</h2>'+btn('Close','close')+'</div>'+content;
  dialog.showModal();
}
async function serialize(form){
  const result={};
  for(const [key,value] of new FormData(form)){
    if(!(value instanceof File)){result[key]=value;continue;}
    if(!value.size)continue;
    if(value.size>10000000)throw new Error('File exceeds the maximum upload size.');
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(value);
    });
    result[key]={name:value.name,mime:value.type,data};
  }
  if(form.querySelector('[name=employees]'))result.employees=new FormData(form).getAll('employees');
  for(const checkbox of form.querySelectorAll('input[type=checkbox]:not([name=employees])'))result[checkbox.name]=checkbox.checked;
  return result;
}
async function busy(button,work){
  if(button)button.disabled=true;
  try{await work();}catch(error){toast(error.message,true);}finally{if(button)button.disabled=false;}
}
function login(force=false){
  const description=force?'Choose a new password before opening your console.':'Use your administrator username or employee ID.';
  root.innerHTML='<main class="login"><section class="login-intro">'+brand()+'<div><h1>Staff portal</h1><p>Manage employee records, attendance, tasks and time-off requests in one workspace.</p></div></section><section class="login-main"><div class="login-card"><h2>'+(force?'Change your password':'Sign in')+'</h2><p class="muted">'+description+'</p><form class="form" id="'+(force?'forced':'login')+'">'+
    (force?input('Current password','current','','password','required autocomplete="current-password"')+input('New password','password','','password','required minlength="12" autocomplete="new-password"'):input('Username or employee ID','username','','text','required autocomplete="username"')+input('Password','password','','password','required autocomplete="current-password"'))+
    '<button class="btn primary">'+(force?'Update password':'Sign in')+'</button></form>'+(force?'<p>'+btn('Sign out','logout')+'</p>':'')+'</div></section></main>';
}
function shell(contents){
  const current=page(),unread=state.notifications.filter(n=>!n.read).length;
  root.innerHTML='<div class="shell"><aside class="sidebar">'+brand()+'<div class="console">'+(admin()?'Admin Console':'Employee Console')+'</div><nav class="nav" aria-label="Main navigation">'+navigation().map(key=>'<a href="#'+key+'" aria-label="'+esc(paths[key])+'" title="'+esc(paths[key])+'"'+(key===current?' aria-current="page"':'')+'>'+icon(key)+'<span>'+esc(paths[key])+'</span></a>').join('')+'</nav><div class="sidebar-footer">'+esc(state.user.name)+'</div></aside><div class="workspace"><header class="top"><button class="icon" type="button" data-action="sidebar" aria-label="Toggle navigation">'+icon('menu')+'</button><span class="crumb">'+(admin()?'Admin':'Employee')+' / '+esc(paths[current])+'</span>'+
   (admin()?'<form id="search"><input type="search" name="search" aria-label="Search employees" placeholder="Search employees" value="'+esc(state.query.search)+'"></form>':'')+
   '<a class="icon" href="#notifications" aria-label="Notifications">'+icon('notifications')+(unread?'<span class="count">'+unread+'</span>':'')+'</a><details><summary aria-label="Account menu">'+avatar(state.user)+'</summary><div class="menu">'+btn('Profile','profile')+btn('Change password','password')+btn('Sign out','logout')+'</div></details></header><main class="main">'+contents+'</main></div></div>';
}
const chartPeriods=[['last-week','Last week'],['this-week','This week'],['last-7','Last 7 days'],['this-month','This month'],['last-month','Last month']];
function chartDates(today,period){
  const anchor=Date.parse(today+'T00:00:00Z'),weekday=(new Date(anchor).getUTCDay()+6)%7;
  const move=(value,days)=>new Date(Date.parse(value+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
  const month=today.slice(0,7)+'-01',week=move(today,-weekday);
  const previousMonthEnd=move(month,-1);
  const [from,to]={
    'last-week':[move(week,-7),move(week,-1)],
    'this-week':[week,today],
    'last-7':[move(today,-6),today],
    'this-month':[month,today],
    'last-month':[previousMonthEnd.slice(0,7)+'-01',previousMonthEnd],
  }[period];
  return Array.from({length:Math.round((Date.parse(to)-Date.parse(from))/86400000)+1},(_,i)=>move(from,i));
}
function chart(rows,dates){
  const period=dates.length;
  const buckets=dates.map(d=>{
    const group=rows.filter(r=>r.date===d);
    return {date:d,present:group.filter(r=>r.check_in).length,absent:group.filter(r=>r.status==='Absent').length};
  });
  const maximum=Math.max(1,...buckets.map(b=>Math.max(b.present,b.absent)));
  const step=570/period;
  const columns=buckets.map((b,i)=>{
    const x=45+(i+.5)*step,w=Math.min(22,step*.34),a=145*b.present/maximum,c=145*b.absent/maximum;
    return '<g><title>'+b.date+': '+b.present+' checked in, '+b.absent+' absent</title><rect class="present" x="'+(x-w)+'" y="'+(166-a)+'" width="'+w+'" height="'+a+'" rx="2"/><rect class="absent" x="'+(x+2)+'" y="'+(166-c)+'" width="'+w+'" height="'+c+'" rx="2"/>'+(period===7||i%5===0?'<text text-anchor="middle" x="'+x+'" y="191">'+b.date.slice(5)+'</text>':'')+'</g>';
  }).join('');
  return '<svg class="chart" role="img" aria-label="Attendance chart over '+period+' days" viewBox="0 0 635 201">'+[21,69,118,166].map(y=>'<path class="gridline" d="M45 '+y+'H615"/>').join('')+'<text x="12" y="25">'+maximum+'</text><text x="12" y="170">0</text>'+columns+'</svg><div class="legend"><span>Checked in</span><span>Absent</span></div>';
}
function dashboard(data){
  const {daily,rows,tasks,requests,today}=data;
  const verified=tasks.filter(t=>t.status==='Verified').length,reports=tasks.filter(t=>['Submitted','Under Review'].includes(t.status)).length;
  const pending=requests.filter(r=>r.status==='Pending').length;
  if(!admin()){
    const record=daily[0];
    return title('Welcome, '+state.user.name.split(' ')[0],today)+
      '<div class="grid metrics">'+metric('Today’s attendance',record?.status||'Off schedule','attendance')+
      metric('Check-in',time(record?.check_in),'scan')+metric('Check-out',time(record?.check_out),'attendance')+
      metric('Verified tasks',verified,'verification')+'</div><div class="grid columns"><div>'+
      panel('Assigned shift',list([['Scheduled hours',esc(data.settings.start+' – '+data.settings.end)],['Late duration',esc((record?.late||0)+' min')]],''),data.settings.timezone)+
      panel('Today’s tasks',list(tasks.filter(t=>t.assigned===today).map(t=>[esc(t.title),status(t.display_status)]),'No tasks assigned today.'))+'</div><div>'+
      panel('Pending reports',list(tasks.filter(t=>t.mandatory&&['Assigned','In Progress','Rejected'].includes(t.status)).map(t=>[esc(t.title),status(t.display_status)]),'No reports to submit.'))+
      panel('Leave request status',list(requests.slice(0,5).map(r=>[esc(r.type),status(r.status)]),'No requests yet.'))+
      panel('Recent notifications',list(state.notifications.slice(0,5).map(n=>[esc(n.message),esc(time(n.created))]),'No notifications yet.'))+'</div></div>';
  }
  const period=state.query.period||'last-7',employee=state.query.chartEmployee||'';
  const dates=chartDates(today,period);
  const chartRows=rows.filter(row=>!employee||String(row.employee)===employee);
  const metrics=[['Total employees',data.total,'employees'],['Present today',daily.filter(r=>r.check_in).length,'verification'],
    ['Absent today',daily.filter(r=>r.status==='Absent').length,'employees'],['Late arrivals',daily.filter(r=>r.late).length,'attendance'],
    ['Employees on leave',daily.filter(r=>r.status==='On Leave').length,'requests'],['Pending task reports',reports,'tasks'],
    ['Pending requests',pending,'notifications'],['Overtime today',daily.reduce((n,r)=>n+r.overtime,0)+' min','attendance']];
  const stats=chartRows.filter(r=>r.date>=dates[0]&&r.date<=dates.at(-1));
  return title('Workforce overview',new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeZone:state.timezone}).format(new Date()),btn('Add employee','employee-add'))+
    '<div class="grid metrics">'+metrics.map(m=>metric(...m)).join('')+'</div><div class="grid columns"><div>'+
    '<section class="panel"><div class="section-head"><h2>Attendance overview</h2><div class="actions">'+'<form id="dashboard-chart" class="filters">'+select('Period','period',chartPeriods,period)+select('Employee','employee',[['','All employees'],...personOptions()],employee)+'</form>'+'</div></div><p class="sub">'+stats.filter(r=>r.check_in).length+' check-ins · '+stats.reduce((sum,r)=>sum+r.overtime,0)+' overtime minutes</p>'+chart(stats,dates)+'</section>'+
    panel('Recent activity',list(data.activities.slice(0,7).map(r=>[esc(r.action+' · '+r.name),esc(time(r.created,true))]),'Activity will appear here.'))+'</div><div>'+
    panel('Pending approvals',list([[link('Task reports','#verification'),status(reports+' pending')],[link('Leave and permissions','#requests'),status(pending+' pending')]],''))+
    panel('Quick actions','<p class="actions">'+btn('Assign task','task-add')+link('Attendance reports','#attendance')+'</p>')+'</div></div>';
}
function employees(data){
  const search=(state.query.search||'').toLowerCase();
  const filtered=data.filter(p=>(!search||[p.name,p.username,p.department,p.designation].some(v=>v?.toLowerCase().includes(search)))&&
    (!state.query.employeeStatus||String(p.active)===state.query.employeeStatus));
  state.exportRows=filtered.map(p=>[p.username,p.name,p.department,p.designation,p.phone,p.email,p.joined,p.active?'Active':'Inactive']);
  state.exportHeaders=['Employee ID','Name','Department','Designation','Phone','Email','Joining date','Status'];
  return title('Employees','Manage employee records and account access.',btn('Export CSV','csv')+btn('Add employee','employee-add','primary'))+
    '<section class="panel"><form class="filters" id="employee-filter">'+input('Search','search',state.query.search,'search','placeholder="Name or employee ID"')+
    select('Account status','employeeStatus',[['','All statuses'],['1','Active'],['0','Inactive']],state.query.employeeStatus)+'<button class="btn">Apply filters</button></form>'+
    table(['Employee','Department','Designation','Shift','Status','Actions'],filtered.map(p=>[
      '<div class="person">'+avatar(p)+'<div><strong>'+esc(p.name)+'</strong><small>'+esc(p.username)+'</small></div></div>',
      esc(p.department||'—'),esc(p.designation||'—'),esc(p.start?p.start+' – '+p.end:'Default shift'),
      status(p.active?'Active':'Inactive'),'<div class="actions">'+btn('Details','employee-detail:'+p.id)+btn('Edit','employee-edit:'+p.id)+'</div>'
    ]))+'</section>';
}
function scanPage(){
  return title('Scan attendance','Record your check-in or check-out with your employee barcode.')+
    '<section class="panel scanner"><h2>Manual barcode entry</h2><p class="sub">Enter the barcode on your employee ID card, then choose Check in or Check out.</p><form class="form" id="scan">'+
    select('Scan mode','mode',['Check in','Check out'],state.query.mode)+input('Employee barcode','barcode','','text','required autocomplete="off" autofocus spellcheck="false"')+
    '<div class="actions"><button class="btn primary">Record scan</button></div></form>'+
    (state.scan?'<p class="notice">'+esc(state.scan.name+' · '+time(state.scan.check_out||state.scan.check_in,true)+' · '+state.scan.late+' min late · '+state.scan.overtime+' min overtime')+'</p>':'')+'</section>';
}
const personOptions=(activeOnly=false)=>state.employees.filter(p=>!activeOnly||p.active).map(p=>[p.id,p.username+' · '+p.name]);
function attendance(data){
  const q=state.query.attendance||{};
  state.exportHeaders=['Employee ID','Name','Department','Date','Assigned in','Check-in','Late minutes','Assigned out','Check-out','Early minutes','Permission minutes','Overtime minutes','Status','Corrections'];
  state.exportRows=data.map(r=>[r.username,r.name,r.department,r.date,time(r.scheduled_in,true),time(r.check_in,true),r.late,time(r.scheduled_out,true),time(r.check_out,true),r.early,r.permission,r.overtime,r.status,r.corrections.map(e=>e.admin+' — '+e.reason).join(' | ')]);
  return title('Attendance reports','Review shift attendance, exceptions and correction history.',
   btn('CSV','csv')+btn('Excel','excel')+btn('Print / PDF','print'))+
   '<section class="panel"><form class="filters" id="attendance-filter">'+
   input('From','from',q.from||dateOnly(),'date','required')+input('To','to',q.to||dateOnly(),'date','required')+
   (admin()?select('Employee','employee',[['','All employees'],...personOptions()],q.employee)+select('Department','department',[['','All departments'],...new Set(state.employees.map(p=>p.department).filter(Boolean))],q.department):'')+
   '<button class="btn">Apply filters</button></form>'+
   '<p class="sub">'+data.length+' records · '+data.filter(r=>r.check_in).length+' check-ins · '+data.reduce((sum,r)=>sum+r.overtime,0)+' overtime minutes</p>'+
   table(['Employee','Date','Assigned in','Check-in','Late','Assigned out','Check-out','Early','Permission','Overtime','Status','Corrections'],data.map(r=>[
     esc(r.name+' · '+r.username),esc(r.date),esc(time(r.scheduled_in)),esc(time(r.check_in)),r.late,esc(time(r.scheduled_out)),esc(time(r.check_out)),r.early,r.permission,r.overtime,status(r.status),
     r.corrections.length?btn(String(r.corrections.length),'audit-attendance:'+r.id):'—'
   ]))+'</section>';
}
function tasks(data,review=false){
  const rows=review?data.filter(t=>t.submission_id):data;
  const actions=admin()&&!review?btn('Assign task','task-add','primary'):'';
  return title(review?'Task verification':'Tasks',review?'Review submitted reports and record your decision.':'Track assignments, deadlines and completion.',actions)+
    '<section class="panel">'+table(['Task',...(admin()?['Employee']:[]),'Due','Status',...(review?['Submitted','Report']:[]),'Actions'],rows.map(t=>[
      '<strong>'+esc(t.title)+'</strong><div class="muted">'+esc(t.priority)+'</div>',...(admin()?[esc(t.name+' · '+t.username)]:[]),
      esc(time(t.due,true)),status(t.display_status),...(review?[esc(time(t.submitted,true)),download(t.report,'Download')]:[]),
      '<div class="actions">'+btn('Details','task-detail:'+t.id)+(admin()&&!review?btn('Edit','task-edit:'+t.id):'')+(review&&['Submitted','Under Review'].includes(t.status)?btn('Review','task-review:'+t.id,'primary'):'')+
      (!admin()&&['Assigned','In Progress','Rejected'].includes(t.status)?btn(t.status==='Rejected'?'Resubmit':'Submit','task-submit:'+t.id,'primary'):'')+'</div>'
    ]),review?'No reports have been submitted.':'No tasks found.')+'</section>';
}
const types=['Full-Day Leave','Half-Day Leave','Short-Time Permission','Late Arrival Permission','Early Departure Permission'];
function requests(data){
  const q=state.query.requests||{};
  const rows=data.filter(r=>(!q.employee||String(r.employee)===q.employee)&&(!q.from||r.end_date>=q.from)&&(!q.to||r.start_date<=q.to)&&(!q.status||r.status===q.status));
  return title('Leave & permissions','Track leave requests and approved time away.',admin()?'':btn('New request','request-add','primary'))+
    '<section class="panel"><form class="filters" id="request-filter">'+(admin()?select('Employee','employee',[['','All employees'],...personOptions()],q.employee):'')+
    input('From','from',q.from,'date')+input('To','to',q.to,'date')+select('Status','status',[['','All statuses'],'Pending','Approved','Rejected','Cancelled'],q.status)+'<button class="btn">Apply filters</button></form>'+
    table(['Request',...(admin()?['Employee']:[]),'Dates','Status','Actions'],rows.map(r=>[
      esc(r.type),...(admin()?[esc(r.name+' · '+r.username)]:[]),esc(r.start_date+(r.end_date===r.start_date?'':' – '+r.end_date)),status(r.status),
      '<div class="actions">'+btn('Details','request-detail:'+r.id)+(r.status==='Pending'?btn(admin()?'Review':'Cancel request',(admin()?'request-review:':'request-cancel:')+r.id,admin()?'primary':'danger'):'')+'</div>'
    ]), 'No requests found.')+'</section>';
}
function notifications(data){
  return title('Notifications','Updates on assignments, attendance and requests.',btn('Mark all as read','read'))+
    panel('Inbox',list(data.map(n=>[esc(n.message),esc(time(n.created,true))+(n.read?'':' '+status('Unread'))]),'You have no notifications.'));
}
function settingsPage(data){
  const s=data.settings;
  return title('Settings','Manage organization schedules, restrictions and administrator access.')+
    '<div class="grid columns"><div>'+panel('Institution schedule','<form class="form" id="settings"><div class="form-grid">'+
    input('Timezone','timezone',s.timezone,'text','required')+input('Grace period (minutes)','grace',s.grace,'number','min="0" max="180" required')+
    input('Default in-time','start',s.start,'time','required')+input('Default out-time','end',s.end,'time','required')+
    input('Working days (0 = Sunday)','days',s.days,'text','required')+input('Max upload (bytes)','max_upload',s.max_upload,'number','min="1024" max="10000000" required')+
    input('Minimum leave notice (days)','leave_notice',s.leave_notice,'number','min="0" max="90" required')+
    '<label class="check"><input type="checkbox" name="deadline_reminders" '+(s.deadline_reminders?'checked':'')+'> Task deadline notifications</label>'+
    '<label class="check"><input type="checkbox" name="attendance_reminders" '+(s.attendance_reminders?'checked':'')+'> Incomplete attendance notifications</label>'+
    '</div><div><button class="btn primary">Save settings</button></div></form>','Applies to employees without a schedule override.')+
    panel('Holidays','<p>'+btn('Add holiday','holiday-add')+'</p>'+list(data.holidays.map(h=>[esc(h.name+' · '+h.date),btn('Remove','holiday-remove:'+h.date,'danger')]),'No holidays configured.'))+'</div><div>'+
    panel('Administrator account','<p class="actions">'+btn('Edit profile','profile')+btn('Change password','password')+'</p>')+
    panel('Sessions','<p class="sub">'+data.sessions.length+' active administrator session(s).</p>'+btn('Sign out other sessions','sessions'))+'</div></div>'+
    panel('Audit logs',table(['Time','Administrator or employee','Action','Record'],data.audit.map(a=>[esc(time(a.created,true)),esc(a.name),esc(a.action),esc(a.entity+' '+(a.record??''))])));
}
const handlers={dashboard,employees,scan:scanPage,attendance,tasks,verification:d=>tasks(d,true),requests,notifications,settings:settingsPage};
function renderPage(current,next){
  state.data=next;
  if(current==='dashboard')state.timezone=next.settings.timezone;
  shell(handlers[current](next||state.notifications));
  if(current==='scan')document.querySelector('[name=barcode]')?.focus();
}
async function refresh({navigation=false}={}){
  const id=++refreshId;
  if(!navigation || !state.user){
    const data=await api('/me');
    if(id!==refreshId)return;
    Object.assign(state,data);
  }
  if(state.user.must_change){invalidatePageCache();login(true);return;}
  const current=page();
  if(current==='scan'){
    renderPage(current,null);
    return;
  }
  const urls={dashboard:'/dashboard',employees:'/employees',attendance:'/attendance?'+new URLSearchParams(state.query.attendance||{}),tasks:'/tasks',verification:'/tasks',requests:'/requests',settings:'/settings'};
  const resource=urls[current]||'/'+current;
  const key=state.user.role+':'+state.user.id+':'+current+':'+resource;
  const cached=pageCache.get(key);
  if(navigation){
    if(cached && cached.until>Date.now() && state.expires>Date.now()){
      if(cached.people)state.employees=cached.people;
      renderPage(current,cached.data);
    }else{
      state.data=null;
      shell('<h1>'+esc(paths[current])+'</h1><p role="status">Loading…</p>');
    }
  }
  const revision=cacheRevision;
  const needsNotes=current==='notifications'||(current==='dashboard'&&!admin());
  const needsPeople=admin()&&['dashboard','attendance','requests'].includes(current);
  const isCurrent=()=>id===refreshId&&revision===cacheRevision&&current===page();
  const [next,notes,people]=await Promise.all([
    urls[current]?api(resource):null,
    needsNotes?api('/notifications'):null,
    needsPeople?api('/employees'):null,
  ]);
  if(!isCurrent())return;
  if(notes){
    state.notifications=notes;
    notificationRefreshUntil=Date.now()+30000;
  }
  if(current==='employees')state.employees=next;
  if(people)state.employees=people;
  renderPage(current,next);
  if(!needsNotes&&notificationRefreshUntil<=Date.now()){
    notificationRefreshUntil=Date.now()+30000;
    api('/notifications').then(latest=>{
      if(revision!==cacheRevision)return;
      state.notifications=latest;
      const icon=root.querySelector('.top a[href="#notifications"]');
      if(!icon)return;
      const unread=latest.filter(note=>!note.read).length;
      icon.querySelector('.count')?.remove();
      if(unread)icon.insertAdjacentHTML('beforeend','<span class="count">'+unread+'</span>');
    }).catch(()=>{
      if(revision===cacheRevision)notificationRefreshUntil=0;
    });
  }
  if(pageCache.size>=24)pageCache.delete(pageCache.keys().next().value);
  pageCache.set(key,{data:next,people:current==='employees'?next:people,until:Date.now()+pageCacheDuration});
}
const required='required maxlength="200"';
const passwordInput=(label,name)=>input(label,name,'','password','required minlength="12" maxlength="128" autocomplete="new-password"');
function employeeForm(p={}){
  formDialog(p.id?'Edit employee':'Add employee',
    (p.id?'':input('Employee ID','username','','text','required maxlength="40" pattern="[A-Za-z0-9_\\-]+" title="Letters, numbers, dashes and underscores"')+passwordInput('Initial password','password'))+
    input('Full name','name',p.name,'text',required)+input('Designation','designation',p.designation)+
    input('Department','department',p.department)+input('Phone','phone',p.phone,'tel')+input('Email','email',p.email,'email')+
    input('Joining date','joined',p.joined||dateOnly(),'date')+input('Assigned in-time','start',p.start,'time')+
    input('Assigned out-time','end',p.end,'time')+input('Working days (0 = Sunday)','days',p.days,'text','placeholder="Default working days"')+
    input('Schedule effective date','effective',dateOnly(),'date','required min="'+dateOnly()+'"')+
    upload('Profile photo','photo',true),'Save employee',b=>api('/employees',{...b,id:p.id}));
}
function detail(label,value){return '<li><span>'+esc(label)+'</span><span>'+esc(value||'—')+'</span></li>';}
function employeeDetail(p){
  infoDialog('Employee details','<div class="id-card">'+avatar(p,true)+'<h3>'+esc(p.name)+'</h3><span>'+esc(p.username)+'</span>'+barcode(p.barcode)+'</div>'+
    '<div class="no-print"><ul class="list">'+detail('Department',p.department)+detail('Designation',p.designation)+detail('Email',p.email)+detail('Phone',p.phone)+detail('Joined',p.joined)+detail('Barcode value',p.barcode)+'</ul></div>'+
    '<div class="actions dialog-foot">'+btn('Print ID card','print')+btn('Reset password','employee-password:'+p.id)+btn(p.active?'Deactivate':'Activate','employee-status:'+p.id,p.active?'danger':'primary')+'</div>');
}
function confirmAction(label,message,submit,save){
  if(dialog.open)dialog.close();
  formDialog(label,'<p class="wide">'+esc(message)+'</p>',submit,save);
}
function taskForm(task=null){
  const people=personOptions(true);
  if(!people.length&&!task){toast('Create an active employee first.',true);return;}
  const label=task?'Edit task':'Assign task';
  let due='';
  if(task){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:state.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(task.due));
    const {year,month,day,hour,minute}=Object.fromEntries(parts.map(part=>[part.type,part.value]));
    due=year+'-'+month+'-'+day+'T'+hour+':'+minute;
    if(!people.some(([id])=>id===task.employee))people.unshift([task.employee,task.name+' · '+task.username]);
  }
  const assignees=task?select('Employee','employee',people,task.employee):
    '<fieldset class="wide"><legend>Employees</legend>'+people.map(([id,name])=>'<label class="check"><input type="checkbox" name="employees" value="'+esc(id)+'"> '+esc(name)+'</label>').join('')+'</fieldset>';
  formDialog(label,assignees+input('Task title','title',task?.title,'text',required)+textarea('Task overview','description')+
    select('Priority','priority',['Low','Medium','High','Urgent'],task?.priority||'Medium')+
    input('Assigned date','assigned',task?.assigned||dateOnly(),'date','required')+input('Due date and time','due',due,'datetime-local','required')+
    '<label class="check"><input type="checkbox" name="mandatory" '+(task?.mandatory?'checked':'')+'> Report required</label>'+upload('Reference file'),
    task?'Save task':'Assign task',b=>api('/tasks',{...b,id:task?.id}),form=>{if(task)form.elements.description.value=task.description;});
}
async function taskDetail(t){
  const history=await api('/tasks/history?id='+t.id);
  infoDialog(t.title,'<p>'+esc(t.description)+'</p><ul class="list">'+detail('Priority',t.priority)+detail('Assigned',t.assigned)+detail('Due',time(t.due,true))+detail('Status',t.display_status)+detail('Report required',t.mandatory?'Yes':'No')+
    (t.completion?detail('Completion description',t.completion):'')+(t.review_comment?detail('Review comments',t.review_comment):'')+'</ul><div class="actions">'+
    (t.attachment?download(t.attachment,'Reference file'):'')+(t.report?download(t.report,'Submitted report'):'')+
    (!admin()&&t.status==='Assigned'?btn('Start task','task-start:'+t.id,'primary'):'')+'</div>'+
    (history.length?'<h3>Submission history</h3>'+list(history.map(r=>[
      esc(time(r.created,true)+' · '+r.description)+(r.status?'<div class="muted">'+esc(r.status+' · '+r.reviewer+' · '+time(r.reviewed,true)+(r.comment?' · '+r.comment:''))+'</div>':''),
      download(r.file,'Report')
    ]),''):''));

}
function requestDetail(r){
  infoDialog(r.type,'<ul class="list">'+detail('Employee',r.name)+detail('Start',r.start_date+' '+(r.start_time||''))+
    detail('End',r.end_date+' '+(r.end_time||''))+detail('Reason',r.reason)+detail('Status',r.status)+detail('Comments',r.comment)+'</ul>'+
    (r.file?download(r.file,'Supporting file'):''));
}
function closeDialog(){if(dialog.open)dialog.close();}
function csv(){
  const values=[state.exportHeaders,...state.exportRows].map(row=>row.map(value=>{
    let v=String(value??'');
    if(/^[\s]*[=+@-]/.test(v))v="'"+v;
    return '"'+v.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  saveBlob(new Blob(['\uFEFF',values],{type:'text/csv;charset=utf-8'}),page()+'.csv');
}
function saveBlob(blob,name){
  const url=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function excel(){
  const xml=(value)=>esc(String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''));
  const rows=[state.exportHeaders,...state.exportRows].map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="'+(typeof v==='number'?'Number':'String')+'">'+xml(v)+'</Data></Cell>').join('')+'</Row>').join('');
  saveBlob(new Blob(['<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Attendance"><Table>',rows,'</Table></Worksheet></Workbook>'],{type:'application/vnd.ms-excel'}),'attendance.xml');
}
const actionHandlers={
  close:closeDialog,sidebar:()=>document.body.classList.toggle('compact'),
  print:()=>window.print(),csv,excel,
  logout:async()=>{
    await api('/logout',{});closeDialog();state.user=null;state.query={};state.notifications=[];state.employees=[];state.data=null;state.scan=null;
    history.replaceState(null,'',location.pathname+'?signin');login();
  },
  profile:()=>formDialog('Edit profile',input('Phone','phone',state.user.phone,'tel')+input('Email','email',state.user.email,'email')+upload('Profile photo','photo',true),'Save profile',b=>api('/profile',b)),
  password:()=>formDialog('Change password',input('Current password','current','','password','required autocomplete="current-password"')+passwordInput('New password','password'),'Update password',b=>api('/password',b)),
  read:async()=>{await api('/notifications/read',{});await refresh();},
  'employee-add':()=>employeeForm(),
  'employee-edit':id=>employeeForm(state.employees.find(p=>p.id===id)),
  'employee-detail':id=>employeeDetail(state.employees.find(p=>p.id===id)),
  'employee-password':id=>{closeDialog();formDialog('Reset employee password',passwordInput('Temporary password','password'),'Reset password',b=>api('/employees/password',{...b,id}));},
  'employee-status':id=>{
    const p=state.employees.find(person=>person.id===id);
    confirmAction(p.active?'Deactivate employee':'Activate employee',p.name,p.active?'Deactivate':'Activate',()=>api('/employees/status',{id,active:p.active?0:1}));
  },
  'audit-attendance':id=>{
    const item=state.data.find(r=>r.id===id);
    infoDialog('Attendance corrections',list(item.corrections.map(r=>[esc(r.admin+' · '+r.reason),esc(time(r.created,true))]),'No corrections.'));
  },
  'task-add':async()=>{
    const id=refreshId;
    state.employees=await api('/employees');
    if(id===refreshId)taskForm();
  },
  'task-edit':async taskId=>{
    const id=refreshId,task=state.data.find(item=>item.id===taskId);
    state.employees=await api('/employees');
    if(id===refreshId&&task)taskForm(task);
  },
  'task-detail':id=>taskDetail(state.data.find(t=>t.id===id)),
  'task-start':async id=>{await api('/tasks/progress',{id});closeDialog();toast('Task started.');await refresh();},
  'task-submit':id=>{
    const task=state.data.find(t=>t.id===id);
    formDialog(task.status==='Rejected'?'Resubmit task':'Submit task',textarea('Completion details','description')+
      upload(task.mandatory?'Report file (required)':'Report file'),'Submit report',b=>api('/tasks/submit',{...b,id}));
  },
  'task-review':id=>{
    const task=state.data.find(t=>t.id===id);
    formDialog('Review task','<div class="wide"><strong>'+esc(task.title)+'</strong><p>'+esc(task.completion)+'</p>'+(task.report?download(task.report,'Download report'):'')+'</div>'+
      select('Decision','status',['Under Review','Verified',['Rejected','Reject and request resubmission']],'Verified')+textarea('Review comments','comment',false),
      'Save review',b=>api('/tasks/review',{...b,id,submission_id:task.submission_id}));
  },
  'request-add':()=>formDialog('New leave or permission request',select('Request type','type',types)+
    input('Start date','start_date',dateOnly(),'date','required')+input('End date','end_date',dateOnly(),'date','required')+
    select('Half day','half',['First half','Second half'])+input('Start time','start_time','','time')+input('End time','end_time','','time')+textarea('Reason','reason')+upload('Supporting file'),
    'Submit request',b=>api('/requests',{...b,end_date:b.end_date||b.start_date}),form=>{
      const update=()=>{
        const type=form.elements.type.value;
        const single=['Half-Day Leave','Late Arrival Permission'].includes(type);
        const toggle=(name,visible)=>{
          const field=form.elements[name];
          field.required=visible;field.disabled=!visible;field.closest('label').hidden=!visible;
        };
        toggle('half',type==='Half-Day Leave');
        toggle('end_date',!single);
        toggle('start_time',!single&&type!=='Full-Day Leave');
        toggle('end_time',!['Full-Day Leave','Half-Day Leave'].includes(type));
      };
      form.elements.type.addEventListener('change',update);update();
    }),
  'request-detail':id=>requestDetail(state.data.find(r=>r.id===id)),
  'request-review':id=>{
    const r=state.data.find(r=>r.id===id);
    formDialog('Review request','<div class="wide"><strong>'+esc(r.type+' · '+r.name)+'</strong><p>'+esc(r.reason)+'</p>'+
      (r.file?download(r.file,'Supporting file'):'')+'</div>'+select('Decision','status',['Approved','Rejected'],'Approved')+textarea('Comments','comment',false),
      'Save decision',b=>api('/requests/review',{...b,id}));
  },
  'request-cancel':id=>confirmAction('Cancel request','Cancel this pending request?','Cancel request',()=>api('/requests/cancel',{id})),
  'holiday-add':()=>formDialog('Add holiday',input('Date','date',dateOnly(),'date','required')+input('Holiday name','name','','text',required),'Save holiday',b=>api('/settings/holiday',b)),
  'holiday-remove':d=>confirmAction('Remove holiday','Remove the holiday on '+d+'?','Remove holiday',()=>api('/settings/holiday',{date:d,remove:true})),
  sessions:()=>confirmAction('Sign out other sessions','Other administrator sessions will end immediately.','Sign out sessions',()=>api('/settings/sessions',{}))
};
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');
  if(!button)return;
  const [action,target]=button.dataset.action.split(':');
  const id=target&&/^\d+$/.test(target)?Number(target):target;
  const handler=actionHandlers[action];
  if(handler)busy(button,()=>handler(id));
});
document.addEventListener('submit',event=>{
  const form=event.target;
  if(!root.contains(form))return;
  event.preventDefault();
  busy(event.submitter,async()=>{
    const values=await serialize(form);
    switch(form.id){
      case 'login':
        await api('/login',values);await refresh();break;
      case 'forced':
        await api('/password',values);toast('Password updated.');await refresh();break;
      case 'search':
        state.query.search=values.search;
        if(page()==='employees')await refresh();else location.hash='employees';
        break;
      case 'employee-filter':
        Object.assign(state.query,values);shell(employees(state.data));break;
      case 'request-filter':
        state.query.requests=values;shell(requests(state.data));break;
      case 'attendance-filter':
        state.query.attendance=values;await refresh();break;
      case 'scan':
        state.query.mode=values.mode;
        try{
          values.barcode=values.barcode.trim().replace(/^\*([0-9a-f]{24})\*$/i,'$1');
          state.scan=await api('/attendance/scan',values);
          shell(scanPage());toast(values.mode+' recorded.');
        }finally{
          const field=document.querySelector('#scan [name=barcode]');if(field){field.value='';field.focus();}
        }
        break;
      case 'settings':
        await api('/settings',values);toast('Settings saved.');await refresh();break;
    }
  });
});
document.addEventListener('change',event=>{
  const form=event.target.form;
  if(form?.id!=='dashboard-chart')return;
  state.query.period=form.elements.period.value;
  state.query.chartEmployee=form.elements.employee.value;
  shell(dashboard(state.data));
});
window.addEventListener('hashchange',()=>{
  closeDialog();
  if(state.user&&!state.user.must_change)busy(null,()=>refresh({navigation:true}));
});
async function openPortal(){
  try{await refresh();}
  catch(error){
    if(error.status===401&&!new URLSearchParams(location.search).has('signin')){
      try{await api('/local-open',{});await refresh();return;}
      catch(localError){if(localError.status!==404&&localError.status!==401)toast(localError.message,true);}
    }else if(error.status!==401)toast(error.message,true);
    login();
  }
}
openPortal();
