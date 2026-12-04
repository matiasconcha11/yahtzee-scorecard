import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getPlatformProxy} from 'wrangler';
import worker from '../dist/server/index.js';
import {readFile} from 'node:fs/promises';
test('room authorization, concurrency, persistence, privacy and rematches',async()=>{
  const platform=await getPlatformProxy({configPath:'wrangler.jsonc',persist:false});
  const mf={getD1Database:async()=>platform.env.DB, dispatchFetch:(url,init)=>worker.fetch(new Request(url,init),platform.env),dispose:()=>platform.dispose()};
  try{
    const db=await mf.getD1Database('DB');const sql=await readFile('drizzle/0000_club.sql','utf8');for(const statement of sql.split('--> statement-breakpoint'))await db.prepare(statement.trim()).run();
    async function api(user,path,method='GET',body){const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:{...(user?{'x-local-user':user}:{}),'Origin':'http://localhost','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,...await r.json()};}
    assert.equal((await api(null,'/rooms','POST',{mode:'virtual'})).status,401);
    for(const [id,name]of [['a','Player 1'],['b','Player 2'],['c','Player 3']])assert.equal((await api(id,'/profile','PUT',{name})).status,200);
    let r=await api('a','/rooms','POST',{mode:'virtual'});const path='/rooms/'+r.code;
    assert.equal((await api('b',path)).status,403);
    assert.equal((await api('b',path+'/start','POST',{version:r.version})).status,403);
    r=await api('b',path+'/join','POST',{});assert.equal(r.game.players.length,2);
    r=await api('a',path+'/start','POST',{version:r.version});assert.equal(r.game.status,'playing');
    assert.equal((await api('c',path+'/join','POST',{})).status,400);
    assert.equal((await api('b',path+'/action','POST',{version:r.version,action:{type:'roll'}})).status,403);
    const version=r.version;
    const race=await Promise.all([0,1].map(()=>api('a',path+'/action','POST',{version,action:{type:'roll'}})));
    assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
    r=await api('a',path);
    assert.equal(r.game.rolls,1);assert.ok(r.game.dice.every(d=>d>=1&&d<=6));
    assert.equal((await api('a',path+'/action','POST',{version:r.version,action:{type:'undo'}})).status,400);
    // Finish a real-dice room to test the final result and rematch path without depending on random dice.
    r=await api('a','/rooms','POST',{mode:'physical'});const p='/rooms/'+r.code;
    r=await api('b',p+'/join','POST',{});r=await api('a',p+'/start','POST',{version:r.version});
    const keys=['ones','twos','threes','fours','fives','sixes','three','four','full','small','large','yahtzee','chance'];
    for(const key of keys)for(const id of ['a','b']){r=await api(id,p+'/action','POST',{version:r.version,action:{type:'score',key,value:0}});assert.equal(r.status,200,r.error);}
    assert.equal(r.game.status,'finished');assert.equal((await api('a','/history')).games.length,1);assert.equal((await api('b','/history')).games.length,1);assert.equal((await api('c','/history')).games.length,0);
    const oldId=r.game.id;r=await api('a',p+'/rematch','POST',{version:r.version});assert.equal(r.game.status,'playing');assert.notEqual(r.game.id,oldId);assert.equal((await api('a','/history')).games.length,1);
    const cross=await mf.dispatchFetch('http://localhost/api/profile',{method:'PUT',headers:{'x-local-user':'a','Origin':'http://evil.test','Content-Type':'application/json'},body:JSON.stringify({name:'oops'})});assert.equal(cross.status,403);
    const fake=await mf.dispatchFetch('https://example.com/api/me',{headers:{'x-local-user':'a'}});assert.equal((await fake.json()).authenticated,false);
  }finally{await mf.dispose();}
});
