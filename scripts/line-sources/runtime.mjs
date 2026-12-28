import { execFileSync, spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

// Resolve once and pin every operation, including cleanup, to the same local daemon.
export function localDocker(env = process.env, platform = process.platform, run = execFileSync) {
  const options = {encoding:'utf8', windowsHide:true};
  const endpoint = env.DOCKER_CONTEXT || !env.DOCKER_HOST
    ? run('docker',['context','inspect','--format','{{(index .Endpoints "docker").Host}}'],{...options,env}).trim()
    : env.DOCKER_HOST;
  const allowed = platform === 'win32'
    ? /^npipe:\/\/\/\/\.\/pipe\/(?:docker_engine|dockerDesktopLinuxEngine)$/i.test(endpoint)
    : /^unix:\/\/\/[^/][^\r\n]*$/.test(endpoint);
  if (!allowed) throw Error('仅支持本机 Docker Desktop 命名管道或 Unix 套接字，请切换至本机 Docker 上下文。');
  const base = Object.fromEntries(Object.entries(env).filter(([k]) => !/^DOCKER_(HOST|CONTEXT)$/i.test(k)));
  return (args, {env:vars, ...rest} = {}) => run('docker',['--host',endpoint,...args],
    {...options,...rest,env:{...base,...vars}}).trim();
}

// Never inherit production database settings, JAVA_TOOL_OPTIONS or Spring profiles.
export function javaEnv(env = process.env) {
  const keys = ['HOME','PATH','SYSTEMROOT','USERPROFILE','TEMP','TMP'];
  return Object.fromEntries(keys.filter(k=>env[k]).map(k=>[k,env[k]]));
}

function majorVersion(file) {
  const result = spawnSync(file,['-version'],{encoding:'utf8',env:javaEnv(),windowsHide:true,timeout:5000});
  if (result.status !== 0) return 0;
  return Number((result.stderr+result.stdout).match(/\bversion "(?:1\.)?(\d+)/i)?.[1] || 0);
}

export function findJava(env = process.env, platform = process.platform, version = majorVersion) {
  const hint = '请将 LINE_JAVA 设为 Java 21 或更高版本的 java 可执行文件绝对路径。';
  if (env.LINE_JAVA) {
    if (!isAbsolute(env.LINE_JAVA) || version(env.LINE_JAVA)<21) throw Error(hint);
    return env.LINE_JAVA;
  }
  const win = platform === 'win32';
  const candidates = [
    env.JAVA_HOME && resolve(env.JAVA_HOME,win?'bin/java.exe':'bin/java'),
    platform==='darwin' && '/opt/homebrew/opt/openjdk@21/bin/java',
    'java'
  ];
  if (win && env.ProgramFiles) {
    const installed = globSync('JetBrains/IntelliJ IDEA */jbr/bin/java.exe',{cwd:env.ProgramFiles});
    candidates.push(...installed.sort().reverse().map(path=>resolve(env.ProgramFiles,path)));
  }
  const java = candidates.find(file=>file && version(file)>=21);
  if (!java) throw Error(hint);
  return java;
}
