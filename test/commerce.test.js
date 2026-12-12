import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {application} from '../server.js';
import {connect} from '../database.js';

test('Commerçants, catalogue, stock, trésorerie et sessions',async t=>{
  assert.ok(process.env.DB_NAME?.endsWith('_test'),'Utiliser une base isolée dont le nom finit par _test');
  const db=await connect(process.env);
  t.after(()=>db.end());
  const server=application(db,{APP_URL:'https://127.0.0.1:39117'}).listen(39117,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const call=(path,cookie='',body,origin='https://127.0.0.1:39117')=>fetch('http://127.0.0.1:39117'+path,{
    method:body?'POST':'GET',body,redirect:'manual',headers:{cookie,origin,'dj-admin':'1','dj-user-id':'forged',
      'content-type':typeof body==='string'?'application/json':'application/x-www-form-urlencoded'}
  });
  for(const path of ['/','/connexion','/creer-un-compte','/abonnements.html','/juridique/cgu','/espace.html']){
    assert.equal((await call(path)).status,200,path);
  }
  assert.equal((await call('/compte')).status,303);
  const credentials=new URLSearchParams({email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()});
  const profile=new URLSearchParams({first:'A',last:'B',shop:'Marché',country:'CI',phone:'123',activity:'Commerce',
    'accord-cgu':'1','accord-confidentialite':'1'});
  async function register(info){
    const signup=await call('/creer-un-compte','',info);
    assert.equal(signup.status,303);
    const cookie=signup.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('/inscription',cookie,profile)).status,303);
    assert.match(await (await call('/compte',cookie)).text(),/Marché/);
    return cookie;
  }
  const cookie=await register(credentials);
  assert.equal((await call('/admin/juridique',cookie)).status,403);
  const scan='/api/scan?code=000120';
  const product=JSON.stringify({action:'create',name:'Café',price:400,qty:2});
  assert.equal((await call(scan,cookie,product,'https://example.com')).status,403);
  assert.equal((await call(scan,cookie,product)).status,200);
  assert.equal((await call(scan,cookie,product)).status,409);
  assert.match(await (await call('/catalogue',cookie)).text(),/Café/);
  const results=await Promise.all([1,2,3].map(()=>call(scan,cookie,JSON.stringify({action:'add'}))));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,200,409]);
  assert.equal((await (await call('/api/scan',cookie)).json())[0].count,2);
  const entry=JSON.stringify({type:'income',amount:800,method:'Espèces',day:'2026-12-10',id:crypto.randomUUID(),label:'Test',category:''});
  for(let i=0;i<2;i++) assert.equal((await call('/api/tresorerie',cookie,entry)).status,204);
  const report='/api/tresorerie?from=2026-12-01&to=2026-12-31';
  assert.equal((await (await call(report,cookie)).json()).length,1);
  const second=await register(new URLSearchParams({email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()}));
  assert.equal(await (await call(scan,second)).json(),null);
  assert.deepEqual(await (await call(report,second)).json(),[]);
  assert.equal((await call('/deconnexion',cookie,new URLSearchParams())).status,303);
  assert.equal((await call('/compte',cookie)).status,303);
  assert.equal((await call('/connexion','',credentials)).status,303);
});

import {importSnapshot} from '../migration.js';
import {storage} from '../database.js';
test('Import simulé, reprise et annulation sur conflit',async t=>{
  assert.ok(process.env.DB_NAME?.endsWith('_test'));
  const db=await connect(process.env);
  t.after(()=>db.end());
  const key='comptes/'+crypto.randomUUID()+'.json';
  const records=[{key,value:{shop:'Test'}}];
  await importSnapshot(db,records);
  assert.equal(await storage(db).head(key),undefined);
  await importSnapshot(db,records,true);
  await importSnapshot(db,records,true);
  await assert.rejects(importSnapshot(db,[{key:key+'2',value:{}},{key,value:{shop:'Conflit'}}],true));
  assert.equal(await storage(db).head(key+'2'),undefined);
  assert.equal((await (await storage(db).get(key)).json()).shop,'Test');
});
