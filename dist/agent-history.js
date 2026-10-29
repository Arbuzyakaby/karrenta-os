// Keep tool requests and their replies together when reducing context.
export function trimAgentHistory(history,limit=30){
  const messages=history.slice();
  while(messages.length&&messages[0].role!=='user')messages.shift();
  const tooLarge=()=>messages.length>Math.max(14,limit)||messages.reduce((n,m)=>n+(m.content||'').length+(JSON.stringify(m.tool_calls||[]).length),0)>60000;
  while(tooLarge()){
    const nextUser=messages.findIndex((m,i)=>i>0&&m.role==='user');
    if(nextUser>0){messages.splice(0,nextUser);continue;}
    // Retain the user's task plus the latest complete assistant/tool exchange.
    const exchanges=messages.flatMap((m,i)=>m.role==='assistant'?[i]:[]);
    if(exchanges.length>1){messages.splice(1,exchanges[1]-1);continue;}
    break;
  }
  return messages;
}
