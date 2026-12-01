import {randomBytes,scryptSync} from 'node:crypto';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

function reset(){
  const username=process.argv[2];
  if(!username)throw new Error('Enter the account username or employee ID.');
  const filename=resolve(process.env.DATA_DIR||'data','staff.sqlite');
  if(!existsSync(filename))throw new Error('Staff database not found. Run from the project directory and use the same DATA_DIR as the app.');
  const db=new DatabaseSync(filename);
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
    const account=db.prepare('SELECT id,username,active FROM users WHERE username=?').get(username);
    if(!account?.active)throw new Error('Active account not found.');
    process.stderr.write('Temporary password (12–128 characters, input hidden): ');
    const result=process.stdin.isTTY?awaitPassword():null;
    if(result===null)throw new Error('Run this command from an interactive terminal.');
    return result.then(value=>{
      if(value.length<12||value.length>128)throw new Error('Use 12 to 128 characters.');
      const salt=randomBytes(16).toString('hex');
      const password=salt+':'+scryptSync(value,salt,64).toString('hex');
      db.exec('BEGIN IMMEDIATE');
      try{
        const updated=db.prepare('UPDATE users SET password=?,must_change=1 WHERE id=? AND active=1').run(password,account.id);
        if(!updated.changes)throw new Error('Account is no longer active.');
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(account.id);
        db.prepare("INSERT INTO audit(actor,action,entity,record,detail,created) VALUES (?,'Local password recovery','user',?,?,?)")
          .run(account.id,account.id,JSON.stringify({source:'local maintenance command'}),new Date().toISOString());
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
      console.log('Password reset for '+account.username+'. Existing sessions were signed out.');
    }).finally(()=>db.close());
  }catch(error){db.close();throw error;}
}
function awaitPassword(){
  const input=process.stdin;
  return new Promise((resolve,reject)=>{
    let value='';
    const finish=()=>{
      input.setRawMode(false);
      input.removeListener('data',read);
      input.destroy();
      process.stderr.write('\n');
    };
    function read(chunk){
      for(const char of chunk){
        if(char==='\u0003'||char==='\u0004'){
          finish();reject(new Error('Password reset cancelled.'));return;
        }
        if(char==='\r'||char==='\n'){
          finish();resolve(value);return;
        }
        if(char==='\u007f'||char==='\b')value=[...value].slice(0,-1).join('');
        else if(char>=' '&&value.length<=128)value+=char;
      }
    }
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.on('data',read);
    input.resume();
  });
}
try{await reset();}catch(error){console.error(error.message);process.exitCode=1;}
