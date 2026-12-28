import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const files = new Map([
  ['/project.json', ['工程数据/model.json','application/json']],
  ['/SMT-U2.glb', ['SMT-U2.glb','model/gltf-binary']],
  ['/viewer', ['打开产线.html','text/html; charset=utf-8']],
]);
export const local = 'http://127.0.0.1:5173';

// Single trusted browser origin. Never infer it from a forwarded request.
export function platformOrigin(value = local) {
  const url = new URL(value);
  if (url.origin !== value || (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))) {
    throw Error('LINE_ORIGIN 仅支持完整的 HTTPS 站点源或 HTTP 127.0.0.1 端口，请勿包含路径或末尾斜杠');
  }
  return url;
}

export function route(method, path, user, origin, expected = local) {
  if (!user) return 401;
  if (!user.modules?.includes('3d')) return 403;
  if (method === 'POST' && path === '/commands') {
    return origin === expected && user.roles?.includes('platform_admin') ? 'control' : 403;
  }
  if (method !== 'GET') return 404;
  if (path === '/sources' && expected === local) return 'sources';
  if (files.has(path)) return 'asset';
  if (path === '/state') return 'control';
  return path === '/frame.jpg' || path === '/status' ? 'video' : 404;
}

export function gateway(root,token,site = local) {
  const {origin, host} = platformOrigin(site);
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
    if (req.headers.host !== host ||
        req.headers.origin && req.headers.origin !== origin ||
        req.headers['sec-fetch-site'] === 'cross-site') return error(403,'仅限已配置的平台站点');
    try {
      const write = req.method === 'POST';
      const path=req.url.replace(/^\/__line(?=\/)/,'');
      const access = route(req.method,path,await identity(req.headers.cookie,write),req.headers.origin,origin);
      if (typeof access === 'number') return error(access,'请核对平台登录、3D 访问和控制权限');
      if (access === 'sources') {
        // No cookies or tokens are forwarded to the optional temporary project.
        const available = await fetch('http://127.0.0.1:18874/sources',{
          redirect:'error', signal:AbortSignal.timeout(800),
        }).then(async r=>r.ok && (await r.text()).includes('运行发布版')).catch(()=>false);
        return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({available}));
      }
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
      error(503,'模拟服务暂不可用，请检查运行台服务');
    }
  });
}
