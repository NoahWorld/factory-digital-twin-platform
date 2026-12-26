import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const files = new Map([
  ['/project.json', ['工程数据/model.json','application/json']],
  ['/SMT-U2.glb', ['SMT-U2.glb','model/gltf-binary']],
  ['/viewer', ['打开产线.html','text/html; charset=utf-8']],
]);
const local = 'http://127.0.0.1:5173';
export function route(method, path, user, origin) {
  if (!user) return 401;
  if (!user.modules?.includes('3d')) return 403;
  if (method === 'POST' && path === '/commands') {
    return origin === local && user.roles?.includes('platform_admin') ? 'control' : 403;
  }
  if (method !== 'GET') return 404;
  if (files.has(path)) return 'asset';
  if (path === '/state') return 'control';
  return path === '/frame.jpg' || path === '/status' ? 'video' : 404;
}

export function gateway(root,token) {
  let last;
  async function identity(cookie, write) {
    if (!cookie) return null;
    if (!write && last?.cookie === cookie && last.until > performance.now()) return last.user;
    const result = await fetch('http://127.0.0.1:18080/api/v1/auth/me', {
      headers:{cookie}, redirect:'error', signal:AbortSignal.timeout(3000),
    });
    if (result.status === 401 || result.status === 403) return null;
    if (!result.ok) throw Error('账号验证失败 HTTP '+result.status);
    const {user} = await result.json();
    last = {cookie,user,until:performance.now()+1000};
    return user;
  }
  return createServer(async(req,res) => {
    res.setHeader('cache-control','no-store');
    res.setHeader('cross-origin-resource-policy','same-origin');
    const error=(code,message)=>res.writeHead(code,{'content-type':'application/json'}).end(JSON.stringify({error:message}));
    if (req.headers.host !== '127.0.0.1:5173' ||
        req.headers.origin && req.headers.origin !== local ||
        req.headers['sec-fetch-site'] === 'cross-site') return error(403,'仅限本机平台');
    try {
      const write = req.method === 'POST';
      const path=req.url.replace(/^\/__line(?=\/)/,'');
      const access = route(req.method,path,await identity(req.headers.cookie,write),req.headers.origin);
      if (typeof access === 'number') return error(access,'请核对本机登录、3D 访问和控制权限');
      if (access === 'asset') {
        const [name,mime]=files.get(path);
        const data=await readFile(join(root,name));
        res.writeHead(200,{'content-type':mime}).end(data);
        return;
      }
      const headers={};
      if (access==='control') headers.authorization='Bearer '+token;
      if (write) {
        if (req.headers['content-type']!=='application/json' || !(Number(req.headers['content-length'])<=2048))
          return error(400,'控制提交需要定长 JSON');
        headers['content-type']='application/json';
      }
      const response=await fetch('http://127.0.0.1:'+(access==='control'?18867:18868)+path,{
        method:req.method, headers, signal:AbortSignal.timeout(3500), redirect:'error',
        ...(write ? {body:req,duplex:'half'} : {}),
      });
      const data=Buffer.from(await response.arrayBuffer());
      res.writeHead(response.status,{'content-type':response.headers.get('content-type') || 'application/json'}).end(data);
    } catch(err) {
      console.error(req.method,req.url,err.message,err.cause?.code ?? '');
      error(503,'本机演示服务暂不可用，请检查启动窗口');
    }
  });
}
