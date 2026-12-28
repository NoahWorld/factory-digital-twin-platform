import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { pathToFileURL } from 'node:url';
import { host, sourceConfig } from '../line-sources/demo.mjs';
import { secret } from '../line-sources/stores.mjs';
import { sample } from './fixture.mjs';

const aedes = createRequire(new URL('../line-control/package.json',import.meta.url)).resolve('aedes');
const { Aedes } = await import(pathToFileURL(aedes));

export async function feed(curves, remove) {
  const auth = {username:'smt-u2',password:secret()};
  const clients = new Set();
  const events = [];
  let sequence = 0, step = -1, fixed = -1680, trial = 'pre', port = 0;
  const log = (kind,detail={}) => {
    const row = {kind,t:Date.now(),trial,...detail};
    events.push(row);
    appendFileSync('smt.jsonl',JSON.stringify(row)+'\n');
    return row.t;
  };
  const broker = await Aedes.createBroker({
    authenticate(_client,user,pass,cb){cb(null,user===auth.username && pass?.toString()===auth.password);},
    authorizePublish(_client,_packet,cb){cb(Error('只读订阅'));},
    authorizeSubscribe(_client,sub,cb){cb(null,sub.topic===config.topic ? sub : null);}
  });
  broker.on('subscribe', (subs,client)=>{
    if (client && subs.some(s=>s.topic===config.topic)) log('subscribe');
  });
  const server = createServer(socket=>{
    clients.add(socket);
    socket.on('close',()=>clients.delete(socket));
    broker.handle(socket);
  });
  async function up(){
    server.listen(port,host);
    await once(server,'listening');
    port = server.address().port;
    return log('up');
  }
  function down(){
    server.close();
    for (const socket of clients) socket.destroy();
    return log('down');
  }
  await up();
  const config = {...sourceConfig('mqtt',port),credentialRef:'line1'};
  const timer = setInterval(()=>{
    if (!server.listening) return;
    const n=step, at=Date.now(), data=sample(curves,++sequence,at,n,fixed);
    if(n>=0 && ++step>240) step=-1;
    broker.publish({cmd:'publish',topic:config.topic,qos:0,retain:false,
      payload:Buffer.from(JSON.stringify(data))}, err=>{if(err) throw err;});
    log('publish',{n,at,seq:sequence,mm:data.shuttle});
  },250);
  remove.push(async ()=>{
    clearInterval(timer);
    if (server.listening) down();
    await new Promise(resolve=>broker.close(resolve));
  });
  return {config,auth,events,down,up,
    hold(mm,tag){fixed=mm;step=-1;trial=tag;},
    start(){trial='series';step=0;return log('run');},
    complete(){return step===-1;}
  };
}
