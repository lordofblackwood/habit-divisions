import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

test('private device schedules persist, can be replaced, and are removed on opt-out', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'habits-push-test-'));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.js'], {cwd: new URL('./',import.meta.url), env:{...process.env,PORT:'0',DATA_DIR:dir},stdio:['ignore','pipe','inherit']});
    const [line]=await once(child.stdout,'data');
    return 'http://127.0.0.1:'+line.toString().match(/port (\d+)/)[1];
  };
  const stop = async () => {const closed=once(child,'exit'); child.kill(); await closed; child=null;};
  const token=randomBytes(32).toString('hex');
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const sub={endpoint:'https://web.push.apple.com/test',keys:{auth:randomBytes(16).toString('base64url'),p256dh:randomBytes(65).toString('base64url')}};
  const jobs=[{habit:'a'.repeat(64),at:Date.now()+3600000}];
  const put=(url,s,j,opts=headers)=>fetch(url+'/schedule',{method:'PUT',headers:opts,body:JSON.stringify({subscription:s,jobs:j})});
  try {
    let url=await start();
    const key=await (await fetch(url+'/key')).text();
    assert.equal(key.length,87);
    assert.equal((await put(url,{...sub,endpoint:'http://localhost/'},jobs)).status,400);
    assert.equal((await put(url,sub,jobs)).status,204);
    assert.equal((await put(url,sub,[],{...headers,Authorization:'Bearer '+'b'.repeat(64)})).status,403);
    await stop(); url=await start();
    assert.equal(await (await fetch(url+'/key')).text(),key);
    const db=new DatabaseSync(join(dir,'habits.sqlite'));
    assert.equal(db.prepare('SELECT count(*) AS n FROM jobs').get().n,1);
    assert.equal((await put(url,sub,[])).status,204);
    assert.equal(db.prepare('SELECT count(*) AS n FROM jobs').get().n,0);
    assert.equal((await fetch(url+'/schedule',{method:'DELETE',headers})).status,204);
    assert.equal(db.prepare('SELECT count(*) AS n FROM devices').get().n,0);
    db.close();
  } finally { if(child) await stop();await rm(dir,{recursive:true,force:true}); }
});
