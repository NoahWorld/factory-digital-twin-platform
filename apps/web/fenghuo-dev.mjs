// Start only the local rehearsal service and the platform dev server.
import { createServer } from "vite";
import { once } from "node:events";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as engine from "./src/plant/line.ts";

const backend=process.env.TWIN_BACKEND_DIR || resolve(import.meta.dirname,"../../../factory-digital-twin-backend");
const moduleURL=pathToFileURL(resolve(backend,"scripts/plant-workbench/preview.mjs"));
const {createPreviewServer}=await import(moduleURL);
const api=createPreviewServer(engine);
const web=await createServer({root:import.meta.dirname,server:{host:"127.0.0.1",port:5173,strictPort:true}});
const shutdown=async()=>{
  if(api.listening) api.close();
  await web.close();
};
process.once("SIGINT",shutdown);
process.once("SIGTERM",shutdown);
try {
  api.listen(18863,"127.0.0.1");
  await once(api,"listening");
  await web.listen();
  console.log("SMT 本地演练服务 · 18863\nPlant 集成工作台  http://127.0.0.1:5173/#/plant-workbench");
} catch(e) {
  await shutdown();
  throw e;
}
