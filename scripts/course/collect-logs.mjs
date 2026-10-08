import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
const kubernetes = process.argv.includes('--kubernetes');
const env = kubernetes?{COMPOSE_PROJECT_NAME:'itmo-build-deploy-course'}:Object.fromEntries((await readFile('.env.course','utf8')).trim().split(/\r?\n/).map(row=>row.split(/=(.*)/s).slice(0,2)));
if(!env.COMPOSE_PROJECT_NAME?.startsWith('itmo-build-deploy-')) throw Error('Unexpected course project');
const once = process.argv.includes('--once');
const url = process.env.COURSE_LOKI_URL || 'http://127.0.0.1:34094';
const children=[];
let queued=[],failed=false,pushing=false;
async function flush() {
  if(failed || pushing || !queued.length) return;
  pushing=true;
  const records=queued.splice(0,200);
  try {
    const streams = [];
    for(const service of new Set(records.map(r=>r.service))) {
      streams.push({stream:{project:env.COMPOSE_PROJECT_NAME,service},values:records.filter(r=>r.service===service).map(r=>[r.timestamp,r.line])});
    }
    const response=await fetch(url+'/loki/api/v1/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({streams}),signal:AbortSignal.timeout(10000)});
    if(response.status!==204) throw Error('Loki rejected logs: '+response.status);
  } catch(error) {
    failed=true;
    console.error(error.message);
    for(const child of children) child.kill();
  } finally {pushing=false;}
}
for(const service of ['api','web','worker','dispatcher','gateway','edge','db']) {
  if(kubernetes && ['gateway','edge'].includes(service)) continue;
  const args=['compose','--env-file','.env.course','-f','infra/course/compose.yaml','logs','--timestamps','--no-log-prefix','--since','5m'];
  if(!once) args.push('--follow');
  args.push(service);
  const kubectlArgs=['--kubeconfig','.cache/course/kubeconfig.local','--context','k3d-itmo-build-deploy-course','-n','itmo-build-deploy-course','logs','--timestamps','--since=5m'];
  if(!once) kubectlArgs.push('--follow');
  kubectlArgs.push('deployment/'+(service==='db'?'db':'mesh-'+service));
  const program=kubernetes?(process.platform==='win32'?'.cache/tools/kubectl/kubectl.exe':'kubectl'):'docker';
  const child=spawn(program,kubernetes?kubectlArgs:args,{stdio:['ignore','pipe','inherit']});
  children.push(child);
  let buffer='';
  child.stdout.on('data',chunk=>{
    buffer+=chunk;
    const lines=buffer.split('\n');buffer=lines.pop();
    for(const line of lines) {
      const match=line.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z\s+(.*)$/);
      if(!match) continue;
      const timestamp=(BigInt(Date.parse(match[1]+'Z'))*1000000n+BigInt((match[2]||'').padEnd(9,'0').slice(0,9))).toString();
      queued.push({service,timestamp,line:match[3].slice(0,65536)});
    }
    if(queued.length>1000) {failed=true; for(const process of children) process.kill(); console.error('Log queue limit exceeded');}
  });
  child.on('error',error=>{failed=true;console.error(error.message);});
}
const timer=setInterval(flush,1000);
const stop=()=>{for(const child of children) child.kill();};
process.on('SIGINT',stop);process.on('SIGTERM',stop);
await Promise.all(children.map(child=>new Promise(resolve=>child.on('close',code=>{if(code && code!==130) failed=true;resolve();}))));
clearInterval(timer);
while(pushing) await new Promise(resolve=>setTimeout(resolve,20));
while(queued.length && !failed) await flush();
if(failed) process.exitCode=1;
else console.log('Collected logs only from the coursework project.');
