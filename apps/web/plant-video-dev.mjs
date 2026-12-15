// Only the local Windows development server can launch the dedicated publisher.
// The browser supplies the identity it expects, never a command or a file name.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const host = "127.0.0.1:5173";
const endpoint = "/__smt/video/start";

async function startVideo(work, session, pid) {
  const meta = JSON.parse(await readFile(join(work, "plant-live", session, "service.json"), "utf8"));
  if (meta.status !== "ready" || meta.session !== session || meta.plantPid !== pid) return 409;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "PSMODULEPATH"));
  const powershell = join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  return new Promise((resolve,reject)=>{
    const child=spawn(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned",
      "-File", join(work,"PlantVideo.ps1"), "Start", "-ExpectedSession", session, "-ExpectedPlantPid", String(pid)],
      { cwd:work, env, windowsHide:true, timeout:55000, stdio:["ignore","ignore","pipe"] });
    let message="";
    child.stderr.on("data",chunk=>{message=(message+chunk).slice(-2048);});
    child.once("error",reject);
    // A publisher can inherit a pipe handle from Windows PowerShell. Wait for
    // the launcher to exit, not for all descendants to close their handles.
    child.once("exit",code=>{
      child.stderr.destroy();
      resolve(code===0 ? 204 : message.includes("SMT_VIDEO_MINIMIZED") ? 423 :
        message.includes("SMT_SESSION_CHANGED") ? 409 : 503);
    });
  });
}

export function videoStartMiddleware(start) {
  let pending;
  return async (req,res,next) => {
    if (req.url !== endpoint) return next();
    res.setHeader("Cache-Control","no-store");
    const end = code => { res.statusCode=code; res.end(); };
    const h=req.headers;
    if (req.method !== "POST" || req.socket.remoteAddress !== "127.0.0.1" ||
        h.host !== host || h.origin !== "http://"+host || h["sec-fetch-site"] !== "same-origin" ||
        h["x-smt-client"] !== "plant-demo-v1") return end(403);
    const session=h["x-smt-session"], pid=h["x-smt-plant-pid"];
    if (!/^[A-F0-9]{12}$/.test(session) || !/^[1-9][0-9]{0,9}$/.test(pid) || +pid>2147483647 ||
        h["transfer-encoding"] || (h["content-length"] && h["content-length"]!=="0")) return end(400);
    if (pending && (pending.session!==session || pending.pid!==pid)) return end(409);
    if (!pending) {
      const result = Promise.resolve().then(()=>start(session,Number(pid))).catch(()=>503)
        .finally(()=>{ pending=undefined; });
      pending={session,pid,result};
    }
    end(await pending.result);
  };
}

export function plantVideoDev() {
  return {
    name:"smt-local-video",
    apply:"serve",
    configureServer(server) {
      if (process.platform!=="win32" || server.config.mode!=="development" ||
          server.config.server.host!=="127.0.0.1" || server.config.server.port!==5173) return;
      const work=resolve(server.config.root,"../../../work");
      server.middlewares.use(videoStartMiddleware((session,pid)=>startVideo(work,session,pid)));
    },
  };
}
