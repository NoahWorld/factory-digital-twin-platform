/** Persist only a reference. Each viewer still needs access to the selected project or panel. */
export type DashboardEmbedProps = {
  title: string;
  source: "project" | "panel" | "external";
  target: string;
  fit: "contain" | "stretch" | "cover";
  viewportWidth: number;
  viewportHeight: number;
  refreshSeconds: number;
  interactive: boolean;
  allowFullscreen: boolean;
};

export const dashboardEmbedDefaults: DashboardEmbedProps = {
  title: "看板嵌入", source: "project", target: "", fit: "contain",
  viewportWidth: 1920, viewportHeight: 1080, refreshSeconds: 0,
  interactive: true, allowFullscreen: true,
};

type Result = { ok: true; value: DashboardEmbedProps } | { ok: false; message: string };
const invalid = (message: string): Result => ({ ok: false, message });
const integer = (n: unknown, min: number, max: number) =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

function externalAddress(value: string) {
  if (value.length > 2048 || /[\s\\\u0000-\u001f\u007f-\u009f]/u.test(value) ||
      !/^https?:\/\/[^/?#]+/i.test(value) || /^https?:\/\/[^/?#]*@/i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password && (!url.port || Number(url.port) > 0);
  } catch { return false; }
}

export function parseDashboardEmbedProps(props: Record<string, unknown>): Result {
  if (!props || typeof props !== "object" || Array.isArray(props) ||
      Object.keys(props).some(k => !Object.hasOwn(dashboardEmbedDefaults, k))) return invalid("看板属性无效");
  const { title, source, target, fit, viewportWidth, viewportHeight, refreshSeconds, interactive, allowFullscreen } = props;
  if (typeof title !== "string" || !title || title.trim() !== title || Array.from(title).length > 64 ||
      /[\u0000-\u001f\u007f-\u009f]/.test(title)) return invalid("请输入 1–64 个字符的标题，去掉首尾空格");
  if (source !== "project" && source !== "panel" && source !== "external") return invalid("请选择看板来源");
  if (typeof target !== "string") return invalid("看板目标无效");
  if (target && source === "external" && !externalAddress(target))
    return invalid("请输入完整的 HTTP 或 HTTPS 地址，不能包含账号、密码、空格或反斜杠");
  if (target && source !== "external" && !/^[a-zA-Z0-9_-]{1,128}$/.test(target)) return invalid("请选择有效的项目或面板");
  if (fit !== "contain" && fit !== "cover" && fit !== "stretch") return invalid("请选择缩放方式");
  if (!integer(viewportWidth, 320, 7680) || !integer(viewportHeight, 180, 4320))
    return invalid("画面宽度应为 320–7680，高度应为 180–4320 的整数");
  if (refreshSeconds !== 0 && !integer(refreshSeconds, 10, 86400)) return invalid("刷新间隔为 10–86400 秒的整数，填 0 关闭");
  if (typeof interactive !== "boolean" || typeof allowFullscreen !== "boolean") return invalid("交互和全屏开关无效");
  return { ok: true, value: props as DashboardEmbedProps };
}
