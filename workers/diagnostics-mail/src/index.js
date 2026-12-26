// Diagnostics mail relay. The static site can't send email, so the "Send to support" dialog posts
// {message, replyTo?, bundle} here and this Worker emails the bundle to the support inbox as a
// JSON attachment through Cloudflare Email Sending. The recipient is fixed in code: this is not
// an open relay, and nothing in the request can change who receives the mail.

// Email Sending on this plan only delivers to verified destination addresses, so help@project6581.com
// is also added as a verified destination in Email Routing (it forwards on to the owner's inbox).
export const SUPPORT_ADDRESS='help@project6581.com';
export const SENDER_ADDRESS='diagnostics@project6581.com';
// The studio runs on GitHub Pages; PR previews share its origin.
// The studio's two addresses: GitHub Pages, and Cloudflare (docs/cloudflare-app-hosting.md).
export const ALLOWED_ORIGINS=['https://funkatron.github.io','https://app.project6581.com'];
export const MAX_MESSAGE_CHARS=4000;
export const MAX_BUNDLE_CHARS=4*1024*1024;
// Request body cap: the bundle plus the message plus JSON escaping overhead.
const MAX_BODY_CHARS=MAX_BUNDLE_CHARS+MAX_MESSAGE_CHARS+4096;
const EMAIL_PATTERN=/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

function corsHeaders(origin){
 return {
  'access-control-allow-origin':origin,
  'access-control-allow-methods':'POST, OPTIONS',
  'access-control-allow-headers':'content-type',
  'access-control-max-age':'86400',
  vary:'origin'
 };
}

function reply(status,body,origin){
 return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...(origin?corsHeaders(origin):{})}});
}

/** Check a parsed request body; returns {ok:true,value} or {ok:false,error}. */
export function validatePayload(payload){
 if(!payload||typeof payload!=='object')return {ok:false,error:'bad-request'};
 const message=typeof payload.message==='string'?payload.message.trim():'';
 if(!message)return {ok:false,error:'message-required'};
 if(message.length>MAX_MESSAGE_CHARS)return {ok:false,error:'message-too-long'};
 const bundle=payload.bundle;
 if(typeof bundle!=='string'||!bundle)return {ok:false,error:'bundle-required'};
 if(bundle.length>MAX_BUNDLE_CHARS)return {ok:false,error:'bundle-too-large'};
 try{JSON.parse(bundle)}catch{return {ok:false,error:'bundle-not-json'}}
 let replyTo=null;
 if(payload.replyTo!==undefined&&payload.replyTo!==null&&payload.replyTo!==''){
  if(typeof payload.replyTo!=='string'||payload.replyTo.length>254||!EMAIL_PATTERN.test(payload.replyTo.trim()))
   return {ok:false,error:'reply-address-invalid'};
  replyTo=payload.replyTo.trim();
 }
 return {ok:true,value:{message,bundle,replyTo}};
}

export function subjectFor(message){
 const line=message.split(/\r?\n/).find(text=>text.trim())?.trim().replace(/\s+/g,' ')??'';
 const short=line.length>70?line.slice(0,67)+'…':line;
 return 'Project6581 diagnostics: '+short;
}

export function buildEmail({message,bundle,replyTo},now=new Date()){
 const stamp=now.toISOString().replace(/\.\d{3}Z$/,'Z').replace(/:/g,'-');
 const email={
  to:SUPPORT_ADDRESS,
  from:{email:SENDER_ADDRESS,name:'Project6581 diagnostics'},
  subject:subjectFor(message),
  text:[message,'',replyTo?'Reply address given by the sender: '+replyTo:'No reply address was given.','The diagnostic bundle is attached.'].join('\n'),
  attachments:[{
   content:new TextEncoder().encode(bundle),
   filename:`project6581-diagnostics-${stamp}.json`,
   type:'application/json',
   disposition:'attachment'
  }]
 };
 // The sender's address is only a Reply-To: it never becomes the From or an envelope recipient.
 if(replyTo)email.replyTo=replyTo;
 return email;
}

export async function handle(request,env){
 const origin=request.headers.get('origin');
 const allowed=origin!==null&&ALLOWED_ORIGINS.includes(origin);
 if(request.method==='OPTIONS')
  return allowed?new Response(null,{status:204,headers:corsHeaders(origin)}):new Response(null,{status:403});
 if(request.method!=='POST')return reply(405,{ok:false,error:'method-not-allowed'},allowed?origin:null);
 if(!allowed)return reply(403,{ok:false,error:'origin-not-allowed'},null);
 const length=Number(request.headers.get('content-length')??0);
 if(length>MAX_BODY_CHARS)return reply(413,{ok:false,error:'bundle-too-large'},origin);
 if(env.LIMITER){
  const key=request.headers.get('cf-connecting-ip')??'unknown';
  const {success}=await env.LIMITER.limit({key});
  if(!success)return reply(429,{ok:false,error:'rate-limited'},origin);
 }
 let text;
 try{text=await request.text()}catch{return reply(400,{ok:false,error:'bad-request'},origin)}
 if(text.length>MAX_BODY_CHARS)return reply(413,{ok:false,error:'bundle-too-large'},origin);
 let payload;
 try{payload=JSON.parse(text)}catch{return reply(400,{ok:false,error:'bad-request'},origin)}
 const checked=validatePayload(payload);
 if(!checked.ok)return reply(checked.error==='bundle-too-large'?413:400,{ok:false,error:checked.error},origin);
 try{
  const sent=await env.EMAIL.send(buildEmail(checked.value));
  return reply(200,{ok:true,messageId:sent?.messageId??null},origin);
 }catch(error){
  // Log the code only: the message and bundle stay out of the logs.
  console.error('diagnostics send failed',error?.code??'unknown');
  return reply(502,{ok:false,error:'send-failed',detail:typeof error?.code==='string'?error.code:null},origin);
 }
}

export default {fetch:handle};
