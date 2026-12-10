import test from 'node:test';
import assert from 'node:assert/strict';
import sodium from 'libsodium-wrappers';
import { preparePairing, uploadDevice, removePairing } from './githubPush.js';

test('pair, encrypt, update only on changes and revoke the device schedule', async t => {
  await sodium.ready;
  const b64 = sodium.base64_variants.ORIGINAL;
  const repo = sodium.crypto_box_keypair();
  const writes = [];
  const store = new Map();
  const token = 'github_pat_fixture';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.ok(url.startsWith('https://api.github.com/repos/lordofblackwood/habits-push-sender/actions/secrets'));
    if (url.endsWith('public-key')) return Response.json({key:sodium.to_base64(repo.publicKey,b64),key_id:'fixture'});
    if (options.method === 'GET') return Response.json({secrets:[{name:'HABITS_DEVICE_1'}]});
    assert.ok(url.endsWith('HABITS_DEVICE_2'));
    if (options.method === 'DELETE') return new Response(null,{status:204});
    const { key_id, encrypted_value } = JSON.parse(options.body);
    assert.equal(key_id,'fixture');
    const clear = sodium.to_string(sodium.crypto_box_seal_open(sodium.from_base64(encrypted_value,b64),repo.publicKey,repo.privateKey));
    assert.ok(!clear.includes(token)); writes.push(JSON.parse(clear));
    return new Response(null,{status:201});
  });
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k) ?? null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)
  }});
  t.after(()=>delete globalThis.localStorage);
  const pub = await preparePairing(token);
  const input = {today:'2026-12-10',rules:[],timeZone:'UTC',subscription:{endpoint:'fixture'}};
  await uploadDevice(input); await uploadDevice(input);
  assert.equal(writes.length,1); assert.equal(writes[0].vapid.publicKey,pub);
  assert.equal(Buffer.from(pub,'base64url').length,65);
  await uploadDevice({...input,today:'2026-12-11'}); assert.equal(writes.length,2);
  await removePairing(); assert.equal(store.size,0);
});
