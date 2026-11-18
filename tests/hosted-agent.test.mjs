import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {createAgent} from '../server/agent/index.mjs';
import {publicAccess} from '../server/agent/access.mjs';

test('hosted authorization and both quotas gate all upstream calls', async () => {
  let decision = 'ok', upstream = 0, reservations = 0;
  const digest = createHash('sha256').update('personal-token').digest('hex');
  const access = publicAccess({KARRENTA_AGENT_USERS:JSON.stringify({anna:digest}), UPSTASH_REDIS_REST_URL:'https://storage.invalid',UPSTASH_REDIS_REST_TOKEN:'test'},
    async (_, req) => { const cmd = JSON.parse(req.body); assert.equal(cmd[0],'EVAL'); reservations++; return Response.json({result:decision}); });
  const handler = createAgent({hosted:true,key:'test',access,fetchImpl:async()=>{upstream++;return Response.json({choices:[{message:{content:'OK'}}]});}});
  const server = http.createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const ask = token => fetch('http://127.0.0.1:'+server.address().port+'/agent/chat',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({messages:[{role:'user',content:'Привет'}]})});
  try {
    assert.equal((await ask()).status,401);
    assert.equal((await ask('wrong')).status,401);
    assert.equal(reservations,0);
    assert.equal((await ask('personal-token')).status,200);
    for (decision of ['user','budget']) assert.equal((await ask('personal-token')).status,429);
    decision = 'unexpected'; assert.equal((await ask('personal-token')).status,503);
    assert.equal(upstream,1);
  } finally { server.close(); }
});
