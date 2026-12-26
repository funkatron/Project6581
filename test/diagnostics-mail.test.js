import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sendDiagnosticsMail,DIAGNOSTICS_MAIL_ENDPOINT} from '../src/diagnostics-mail.js';
import worker,{validatePayload,buildEmail,subjectFor,SUPPORT_ADDRESS,ALLOWED_ORIGINS,MAX_BUNDLE_CHARS} from '../workers/diagnostics-mail/src/index.js';

const ORIGIN=ALLOWED_ORIGINS[0];
const bundle=JSON.stringify({studioTrace:{entries:[]},noteEvents:null});
const post=(body,{origin=ORIGIN,method='POST'}={})=>new Request('https://diagnostics.project6581.com/',{method,headers:{'content-type':'application/json',...(origin?{origin}:{})},body:method==='POST'?(typeof body==='string'?body:JSON.stringify(body)):undefined});
const mailEnv=(sent,{fail=false,limit=true}={})=>({
 EMAIL:{async send(email){if(fail){const e=new Error('nope');e.code='E_SENDER_NOT_VERIFIED';throw e}sent.push(email);return {messageId:'m1'}}},
 LIMITER:{async limit(){return {success:limit}}}
});

test('diagnostics panel has the send button and dialog controls',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<button id="diagnosticsSend" type="button"/);
 assert.match(html,/<dialog id="diagnosticsSendDialog"/);
 assert.match(html,/<textarea id="diagnosticsSendMessage"[^>]*required/);
 assert.match(html,/<input id="diagnosticsSendReplyTo" type="email"/);
 assert.match(html,/id="diagnosticsSendForm"/);
 assert.match(html,/id="diagnosticsSendConfirm" type="submit"/);
});

test('client posts the message, optional reply address and bundle as JSON',async()=>{
 let seen;
 const fetchImpl=async(url,init)=>{seen={url,init};return new Response(JSON.stringify({ok:true}),{status:200})};
 const result=await sendDiagnosticsMail({message:'  Clicks on iPad  ',replyTo:' a@b.co ',bundle,fetchImpl});
 assert.deepEqual(result,{ok:true,status:200});
 assert.equal(seen.url,DIAGNOSTICS_MAIL_ENDPOINT);
 assert.equal(seen.init.method,'POST');
 assert.deepEqual(JSON.parse(seen.init.body),{message:'Clicks on iPad',bundle,replyTo:'a@b.co'});
});

test('client omits a blank reply address and refuses a blank message without calling the network',async()=>{
 const calls=[];
 const fetchImpl=async(url,init)=>{calls.push(init.body);return new Response(JSON.stringify({ok:true}),{status:200})};
 assert.deepEqual(await sendDiagnosticsMail({message:'   ',bundle,fetchImpl}),{ok:false,error:'message-required'});
 assert.equal(calls.length,0);
 await sendDiagnosticsMail({message:'x',replyTo:'  ',bundle,fetchImpl});
 assert.equal('replyTo' in JSON.parse(calls[0]),false);
});

test('client reports server error codes and network failures without throwing',async()=>{
 const failing=status=>async()=>new Response(JSON.stringify({ok:false,error:'rate-limited'}),{status});
 assert.deepEqual(await sendDiagnosticsMail({message:'x',bundle,fetchImpl:failing(429)}),{ok:false,error:'rate-limited',status:429,detail:null});
 assert.deepEqual(await sendDiagnosticsMail({message:'x',bundle,fetchImpl:async()=>new Response('<html>',{status:502})}),{ok:false,error:'send-failed',status:502,detail:null});
 assert.deepEqual(await sendDiagnosticsMail({message:'x',bundle,fetchImpl:async()=>{throw new TypeError('offline')}}),{ok:false,error:'network',status:null,detail:null});
 const withDetail=async()=>new Response(JSON.stringify({ok:false,error:'send-failed',detail:'E_X'}),{status:502});
 assert.deepEqual(await sendDiagnosticsMail({message:'x',bundle,fetchImpl:withDetail}),{ok:false,error:'send-failed',status:502,detail:'E_X'});
});

test('worker emails the bundle to the verified support inbox only, as an attachment',async()=>{
 const sent=[];
 const response=await worker.fetch(post({message:'Drums late\nsecond line',replyTo:'me@example.com',bundle,to:'attacker@example.com'}),mailEnv(sent));
 assert.equal(response.status,200);
 assert.equal(response.headers.get('access-control-allow-origin'),ORIGIN);
 assert.deepEqual(await response.json(),{ok:true,messageId:'m1'});
 assert.equal(sent.length,1);
 assert.equal(sent[0].to,SUPPORT_ADDRESS);
 assert.equal(sent[0].replyTo,'me@example.com');
 assert.match(sent[0].subject,/Drums late$/);
 assert.match(sent[0].text,/second line/);
 const [file]=sent[0].attachments;
 assert.equal(file.type,'application/json');
 assert.match(file.filename,/^project6581-diagnostics-.*\.json$/);
 assert.equal(new TextDecoder().decode(file.content),bundle);
});

test('worker rejects other origins, preflights allowed ones and refuses other methods',async()=>{
 const sent=[];
 assert.equal((await worker.fetch(post({message:'x',bundle},{origin:'https://evil.example'}),mailEnv(sent))).status,403);
 assert.equal((await worker.fetch(post({message:'x',bundle},{origin:null}),mailEnv(sent))).status,403);
 const preflight=await worker.fetch(post(null,{method:'OPTIONS'}),mailEnv(sent));
 assert.equal(preflight.status,204);
 assert.equal(preflight.headers.get('access-control-allow-origin'),ORIGIN);
 assert.equal((await worker.fetch(post(null,{method:'OPTIONS',origin:'https://evil.example'}),mailEnv(sent))).status,403);
 // Both of the studio's addresses are let in (docs/cloudflare-app-hosting.md).
 for(const origin of ['https://funkatron.github.io','https://app.project6581.com']){
  const ok=await worker.fetch(post(null,{method:'OPTIONS',origin}),mailEnv(sent));
  assert.deepEqual([ok.status,ok.headers.get('access-control-allow-origin')],[204,origin]);
 }
 assert.equal((await worker.fetch(post(null,{method:'GET'}),mailEnv(sent))).status,405);
 assert.equal(sent.length,0);
});

test('worker validates the request before sending',async()=>{
 const sent=[];
 const status=async body=>(await worker.fetch(post(body),mailEnv(sent))).status;
 assert.equal(await status({message:'  ',bundle}),400);
 assert.equal(await status({message:'x'.repeat(4001),bundle}),400);
 assert.equal(await status({message:'x'}),400);
 assert.equal(await status({message:'x',bundle:'not json'}),400);
 assert.equal(await status({message:'x',bundle,replyTo:'a@b.co\r\nBcc: v@x.co'}),400);
 assert.equal(await status({message:'x',bundle,replyTo:'nope'}),400);
 assert.equal(await status('{broken'),400);
 assert.equal(await status({message:'x',bundle:' '.repeat(MAX_BUNDLE_CHARS+1)}),413);
 assert.equal(sent.length,0);
 assert.equal(validatePayload({message:'x',bundle,replyTo:''}).ok,true);
});

test('worker answers 429 when rate limited and 502 when sending fails, without sending twice',async()=>{
 const sent=[];
 assert.equal((await worker.fetch(post({message:'x',bundle}),mailEnv(sent,{limit:false}))).status,429);
 assert.equal(sent.length,0);
 const failed=await worker.fetch(post({message:'x',bundle}),mailEnv(sent,{fail:true}));
 assert.equal(failed.status,502);
 assert.deepEqual(await failed.json(),{ok:false,error:'send-failed',detail:'E_SENDER_NOT_VERIFIED'});
});

test('email subject is one short line and the sender never becomes From',()=>{
 assert.equal(subjectFor('\n\n  Hello   there\nmore'),'Project6581 diagnostics: Hello there');
 assert.ok(subjectFor('y'.repeat(300)).length<=100);
 const email=buildEmail({message:'m',bundle,replyTo:'me@example.com'});
 assert.equal(email.from.email,'diagnostics@project6581.com');
 assert.equal(buildEmail({message:'m',bundle,replyTo:null}).replyTo,undefined);
});
