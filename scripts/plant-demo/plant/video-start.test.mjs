import assert from "node:assert/strict";
import { test } from "node:test";
import { videoStartMiddleware } from "../../../apps/web/plant-video-dev.mjs";

const url="/__smt/video/start";
const session="AA00112233FF";
const headers={
  host:"127.0.0.1:5173", origin:"http://127.0.0.1:5173", "sec-fetch-site":"same-origin",
  "x-smt-client":"plant-demo-v1", "x-smt-session":session, "x-smt-plant-pid":"4444",
};

async function post(handler, extra={}, patch={}) {
  const req={url,method:"POST",socket:{remoteAddress:"127.0.0.1"},headers:{...headers,...extra},...patch};
  const res={statusCode:null,setHeader(){},end(){}};
  await handler(req,res,()=>{res.statusCode="next";});
  return res.statusCode;
}

test("only a same-origin local POST with a session and numeric PID can request video", async()=>{
  let starts=0;
  const server=videoStartMiddleware(()=>{starts++;return 204;});
  assert.equal(await post(server,{}, {url:"/api/v1/snapshot"}),"next");
  assert.equal(await post(server,{}, {method:"GET"}),403);
  assert.equal(await post(server,{}, {socket:{remoteAddress:"192.0.2.44"}}),403);
  for (const h of [{origin:"http://127.0.0.1:5174"},{host:"localhost:5173"},{"sec-fetch-site":"cross-site"},{"x-smt-client":""}])
    assert.equal(await post(server,h),403);
  for (const h of [{"x-smt-plant-pid":"0"},{"x-smt-plant-pid":"-2"},{"x-smt-session":"bad"},{"content-length":"10"}])
    assert.equal(await post(server,h),400);
  assert.equal(starts,0);
});

test("coalesce simultaneous video starts, reject another instance and allow a later retry", async()=>{
  let count=0;
  const server=videoStartMiddleware(async(s,pid)=>{
    assert.equal(s,session);
    assert.equal(pid,4444);
    if (++count===1) throw Error("publisher failed");
    return 204;
  });
  const responses=await Promise.all([post(server),post(server),post(server,{"x-smt-plant-pid":"4445"})]);
  assert.deepEqual(responses,[503,503,409]);
  assert.equal(count,1);
  assert.deepEqual(await Promise.all([post(server),post(server)]),[204,204]);
  assert.equal(count,2);
});
