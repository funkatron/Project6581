// "Send to support": posts the diagnostic bundle and a message to the diagnostics mail Worker
// (workers/diagnostics-mail), which emails the support inbox.
export const DIAGNOSTICS_MAIL_ENDPOINT='https://diagnostics.project6581.com/';
export const MAX_MESSAGE_CHARS=4000;

/**
 * Send the bundle. Resolves {ok:true,status} or {ok:false,error,status,detail}, where error is the
 * Worker's code ('rate-limited', 'bundle-too-large', …), 'message-required', or 'network' when the
 * request never completed (status null). detail is the Worker's send error code, if any. Never throws.
 */
export async function sendDiagnosticsMail({message,replyTo='',bundle,endpoint=DIAGNOSTICS_MAIL_ENDPOINT,fetchImpl=globalThis.fetch}={}){
 const text=typeof message==='string'?message.trim():'';
 if(!text)return {ok:false,error:'message-required'};
 const body={message:text,bundle};
 const address=typeof replyTo==='string'?replyTo.trim():'';
 if(address)body.replyTo=address;
 try{
  const response=await fetchImpl(endpoint,{
   method:'POST',
   headers:{'content-type':'application/json'},
   body:JSON.stringify(body)
  });
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true)return {ok:true,status:response.status};
  return {ok:false,error:typeof result?.error==='string'?result.error:'send-failed',status:response.status,
   detail:typeof result?.detail==='string'?result.detail:null};
 }catch{
  return {ok:false,error:'network',status:null,detail:null};
 }
}

/** Plain-language status for a failed send, shown in the dialog. */
export function describeSendError(error){
 switch(error){
  case 'message-required':return 'Describe the problem first.';
  case 'message-too-long':return 'The description is too long. Shorten it and try again.';
  case 'reply-address-invalid':return 'That email address does not look right.';
  case 'bundle-too-large':return 'The bundle is too large to send. Use Clear all, repeat the problem, then send again.';
  case 'rate-limited':return 'Too many sends in a short time. Wait a minute and try again.';
  case 'bundle-build':return 'The bundle could not be built. Use Download log instead.';
  case 'network':return 'Could not reach the server. Check the connection, or use Download log instead.';
  default:return 'The bundle could not be sent. Use Download log instead.';
 }
}
