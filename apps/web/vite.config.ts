import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import { decoderAssets } from "./decoder-assets";
import { plantVideoDev } from "./plant-video-dev.mjs";
import { resolveProductName } from "./product.config";

const PRODUCT_NAME_PLACEHOLDER = "{{PRODUCT_NAME}}";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function productNameHtmlPlugin(productName: string): Plugin {
  return {
    name: "product-name-html",
    transformIndexHtml(html) {
      if (!html.includes(PRODUCT_NAME_PLACEHOLDER)) {
        throw new Error(`index.html 缺少产品名称占位符 ${PRODUCT_NAME_PLACEHOLDER}`);
      }

      return html.split(PRODUCT_NAME_PLACEHOLDER).join(escapeHtml(productName));
    },
  };
}

// Keep browser transfers on the Vite origin. The S3 signature includes the original
// Host, path and query. The tunnel only forwards traffic to the configured bucket.
function storageProxy(env: Record<string, string>): Record<string, ProxyOptions> {
  const bucket = env.TWIN_DEV_STORAGE_BUCKET;
  const port = Number(env.TWIN_DEV_STORAGE_PORT);
  if (!bucket && !env.TWIN_DEV_STORAGE_PORT) return {};
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket || "") ||
      !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("Invalid local storage tunnel settings");
  }
  const prefix = "/" + bucket + "/";
  const origin = "http://127.0.0.1:5173";
  const forwarded = new Set(["host", "content-length", "content-type", "range",
    "if-range", "if-none-match", "if-modified-since", "accept"]);
  return {
    [prefix]: {
      target: "http://127.0.0.1:" + port,
      changeOrigin: false,
      bypass(req) {
        const url = new URL(req.url || "/", origin);
        const query = url.searchParams;
        const part = req.method === "PUT" && query.has("uploadId") && query.has("partNumber");
        if (req.headers.host !== "127.0.0.1:5173" || url.origin !== origin ||
            !url.pathname.startsWith(prefix) || url.pathname.length === prefix.length ||
            (req.method !== "GET" && !part) ||
            (part && req.headers.origin !== origin) ||
            query.get("X-Amz-Algorithm") !== "AWS4-HMAC-SHA256" ||
            !/^[0-9a-f]{64}$/i.test(query.get("X-Amz-Signature") || "")) return false;
        // Never send the browser session or Authorization headers to the object store.
        for (const name of Object.keys(req.headers)) {
          if (!forwarded.has(name)) delete req.headers[name];
        }
      },
      configure(proxy) {
        proxy.on("proxyRes", (response) => {
          delete response.headers["set-cookie"];
          response.headers["x-content-type-options"] = "nosniff";
          response.headers["content-security-policy"] = "sandbox; default-src 'none'";
        });
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), "");
  const productName = resolveProductName(environment.VITE_PRODUCT_NAME);

  return {
    plugins: [productNameHtmlPlugin(productName), react(), decoderAssets(), plantVideoDev()],
    server: {
      host: "127.0.0.1",
      port: 5173,
      proxy: {
        ...storageProxy(environment),
        "/__line/": { target: "http://127.0.0.1:18866", changeOrigin: false },
        "/api": {
          target: environment.VITE_DEV_API_TARGET || "http://127.0.0.1:8787",
          changeOrigin: true,
          ws: true,
        },
      },
    },
  };
});
