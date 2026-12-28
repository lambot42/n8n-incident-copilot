// Scripted Ollama-compatible fixture for this case study. No model weights or inference.
// Run with Node.js 22+ on the same host as n8n. Only loopback requests are accepted.
import { createServer } from 'node:http';

const model = 'incident-replay:demo';
const modes = new Set(['normal','bad-reference','unavailable']);
const mode = process.argv[2] || 'normal';
if (!modes.has(mode)) throw new Error('Choose normal, bad-reference or unavailable');

const answer = {
  hypothesis: 'Checkout requests may be waiting for database connections. This could explain the latency and growing retry queue.',
  confidence: 'medium',
  runbook: mode === 'bad-reference' ? 'RB-999' : 'RB-17',
  precedent: 'INC-042',
  signal: 'AL-103',
  check: 'Compare pool utilization and connection wait time with database latency around 09:41 UTC.',
  draft: 'Checkout errors and delays are under investigation. The on-call team will check connection capacity and report back in ten minutes.'
};

function reply(body) {
  const tools = body.tools?.map(t => t.function?.name) || [];
  const evidence = body.messages.filter(m => m.role === 'tool').map(m => m.content).join(' ');
  const call = (name,args) => {
    if (!tools.includes(name)) throw new Error('Unsupported tool set');
    console.log('Requested',name);
    return {role:'assistant',content:'',tool_calls:[{function:{name,arguments:args}}]};
  };
  if (!tools.length) return {role:'assistant',content:JSON.stringify({output:answer})};
  if (!evidence.includes('RB-17')) return call('lookup_runbook',{service:'checkout-api'});
  if (!evidence.includes('INC-042')) return call('find_precedent',{symptom:'connection pool'});
  return call('format_final_json_response',{output:answer});
}

createServer(async(req,res)=>{
  const send = (code,data) => {
    res.writeHead(code,{'Content-Type':'application/json'});
    res.end(JSON.stringify(data));
  };
  if (req.headers.origin || !['127.0.0.1:15939','localhost:15939'].includes(req.headers.host)) return send(403,{error:'Local demo only'});
  if (req.url==='/api/tags') return send(200,{models:[{model,name:model,details:{family:'fixture'}}]});
  if (req.url==='/api/show') return send(200,{capabilities:['tools','completion'],details:{family:'fixture'},model_info:{}});
  if (req.url==='/api/version') return send(200,{version:'0.0.0-demo'});
  if (req.method!=='POST'||req.url!=='/api/chat') return send(404,{error:'Unsupported endpoint'});
  if (mode==='unavailable') return send(400,{error:'Simulated model outage'});
  try {
    let text='';
    for await(const buf of req) {
      text+=buf;
      if(text.length>200000) return send(413,{error:'Input too large'});
    }
    const body=JSON.parse(text);
    if(body.model!==model) return send(404,{error:'Use incident-replay:demo'});
    const message=reply(body);
    const frame={model,created_at:new Date().toISOString(),message,done:false};
    const end={...frame,done:true,done_reason:'stop',message:{role:'assistant',content:''}};
    if(body.stream===false) return send(200,{...frame,done:true,done_reason:'stop'});
    res.writeHead(200,{'Content-Type':'application/x-ndjson'});
    res.end(JSON.stringify(frame)+'\n'+JSON.stringify(end)+'\n');
  } catch {send(400,{error:'Expected the Incident Copilot tool contract'});}
}).listen(15939,'127.0.0.1',()=>console.log('Scripted chat model on http://127.0.0.1:15939',mode));
