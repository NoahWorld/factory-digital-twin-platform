// A browser can attest to dispatch only. Never send filenames, contents or blob URLs.
export function auditDownload(link: HTMLAnchorElement, source: string, object = "") {
  link.click();
  const suffix = link.download.split(".").pop() ?? "";
  const format = /^[a-z0-9]{1,12}$/i.test(suffix) ? suffix : "file";
  const id = /^[\w.:-]{1,150}$/.test(object) ? object : "";
  void import("./api").then(({request}) => request("/api/v1/audit-events/client-exports", {
    method:"POST", keepalive:true, body:JSON.stringify({source,format,object:id}),
  })).catch(() => console.warn("浏览器导出已触发，审计登记失败。"));
}
