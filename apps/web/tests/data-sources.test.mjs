import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "../src/errors";
import { dataSourceProbePath, sourceTypeLabel } from "../src/data-sources";
import { draftFromSource, draftPayload, emptyDraft, webSocketExampleDraft } from "../src/data-source-draft";
import { checkedProbe, previewIntervalSeconds, startDataSourceProbe } from "../src/data-source-probe";

const mqtt = {
  sourceType: "mqtt", url: "mqtts://gateway.internal:8883", topic: "factory/a/机台01",
  name: "机台状态", credentialRef: "factory-a", intervalSeconds: "3", timeoutMs: "15000",
  timestampPath: "$.ts",
};
const jdbc = {
  ...mqtt, sourceType: "jdbc", url: "jdbc:postgresql://db.internal:5432/workshop",
  view: "public.station_state", timeoutMs: "500", timestampPath: "",
};
const payload = (values) => draftPayload({ ...emptyDraft(), ...values });

test("a saved MQTT or JDBC source reopens with its own fields and no unrelated settings", () => {
  for (const values of [mqtt, jdbc]) {
    const { name, url, credentialRef, timestampPath, sourceType, topic, view } = values;
    const input = payload({ ...values, view: view ?? "ignored" });
    assert.deepEqual(input, {
      name, sourceType,
      config: {
        url, credentialRef, intervalSeconds: 3, timeoutMs: Number(values.timeoutMs),
        timestampPath: timestampPath || null,
        ...(sourceType === "mqtt" ? { topic } : { view }),
      },
    });
    const draft = draftFromSource({ ...input, id: "source-1" });
    assert.equal(draft.id, "source-1");
    assert.deepEqual(draftPayload(draft), input);
    assert.ok(sourceTypeLabel[sourceType].includes(sourceType.toUpperCase()));
  }
  assert.equal(payload({ ...mqtt, url: "mqtt://10.0.0.1:1883" }).config.url, "mqtt://10.0.0.1:1883");
});

test("unsafe source settings are rejected before saving", () => {
  for (const values of [mqtt, jdbc]) {
    for (const credentialRef of ["", "a:b", "bad ref", "a".repeat(65)]) {
      assert.throws(() => payload({ ...values, credentialRef }), /授权/);
    }
    for (const timeoutMs of ["499", "15001", "501.5"]) {
      assert.throws(() => payload({ ...values, timeoutMs }), /超时/);
    }
    for (const url of [values.url + "?user=a", values.url + "#token", values.url.replace("://", "://u:p@"), values.url.replace(/:\d+/, "")]) {
      assert.throws(() => payload({ ...values, url }), /地址/);
    }
  }
  for (const topic of ["", " ", "a/+", "#", "$share/group/a", "a\nb", "x".repeat(201)]) {
    assert.throws(() => payload({ ...mqtt, topic }), /主题/);
  }
  for (const view of ["", "just_view", "a.b.c", "a.1", "a.b;DELETE", "a." + "x".repeat(64)]) {
    assert.throws(() => payload({ ...jdbc, view }), /视图/);
  }
});

test("existing REST and WebSocket drafts retain protocol-specific settings", () => {
  for (const input of [
    { sourceType: "rest_polling", name: "接口", config: {
      url: "https://gateway.example/status", intervalSeconds: 15, timeoutMs: 3500,
      timestampPath: null, credentialRef: null,
    } },
    { sourceType: "websocket", name: "推送", config: {
      url: "wss://gateway.example/events", heartbeatSeconds: 20, reconnectMaxSeconds: 70,
      credentialRef: "gateway.client",
    } },
  ]) assert.deepEqual(draftPayload(draftFromSource({ ...input, id: "a" })), input);
  assert.equal(dataSourceProbePath("a/b", "c d"), "/api/v1/projects/a%2Fb/data-sources/c%20d/test");
});

test("WebSocket example uses the Java demo, preserves source time, and samples independently of heartbeat", () => {
  const example = webSocketExampleDraft();
  const input = draftPayload(example);
  assert.deepEqual(input, {
    sourceType: "websocket", name: "机械臂推送示例",
    config: {
      url: "/api/v1/test-business/handling-cell/live", timestampPath: "$.timestamp",
      heartbeatSeconds: 30, reconnectMaxSeconds: 60, credentialRef: null,
    },
  });
  const saved = { id: "ws", ...input };
  assert.deepEqual(draftPayload(draftFromSource(saved)), input);
  assert.equal(previewIntervalSeconds(saved), 1);
  assert.equal(previewIntervalSeconds(payload(mqtt)), 3);
  assert.equal(previewIntervalSeconds(payload({ url: "https://example.test" })), 10);
  const sample = payload({ ...example, url: "wss://gateway.example/live?line=1", heartbeatSeconds: "1", reconnectMaxSeconds: "3600" });
  assert.equal(sample.config.reconnectMaxSeconds, 3600);
  assert.equal(sample.config.heartbeatSeconds, 1);
  assert.equal(previewIntervalSeconds(sample), 1);
});

test("WebSocket draft blocks unsafe addresses, invalid time paths and unbounded retry or heartbeat values", () => {
  const draft = webSocketExampleDraft();
  for (const url of ["https://server/", "/api/v1/private", "ws://u:p@host/stream", "ws://host/?token=secret",
    "wss://host/?api_key=secret", "wss://host/stream#fragment", "ws://host/?%74oken=secret"]) {
    assert.throws(() => payload({ ...draft, url }), /地址/);
  }
  for (const field of ["heartbeatSeconds", "reconnectMaxSeconds"]) {
    for (const value of ["", "0", "-1", "1.5", "3601"]) {
      assert.throws(() => payload({ ...draft, [field]: value }), /心跳|重连/);
    }
  }
  for (const timestampPath of ["timestamp", "$...", "$.*", "$.ts[?]"]) {
    assert.throws(() => payload({ ...draft, timestampPath }), /时间戳/);
  }
});

test("discovered WebSocket fields retain types and source identity across consecutive samples", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dataSource = { id: "one", ...draftPayload(webSocketExampleDraft()) };
  let sequence = 0;
  const seen = [];
  const load = async () => {
    const now = new Date(1700000000000 + ++sequence * 1000).toISOString();
    const probe = {
      dataSource, sourceTimestamp: now, collectedAt: now, sourceAgeSeconds: 0,
      durationMs: 2, responseBytes: 60, fieldsTruncated: false,
      fields: [{ path: '$["robot"]["shoulderDeg"]', valueType: "number", sample: sequence }],
    };
    assert.throws(() => checkedProbe({ probe }, { ...dataSource, sourceType: "rest_polling" }), /不符/);
    return checkedProbe({ probe }, dataSource);
  };
  const stop = startDataSourceProbe({
    intervalSeconds: previewIntervalSeconds(dataSource), load,
    onResult: result => seen.push(result.fields[0].sample), onError: assert.fail,
  });
  await Promise.resolve();
  t.mock.timers.tick(999);
  assert.deepEqual(seen, [1]);
  t.mock.timers.tick(1);
  await Promise.resolve();
  stop();
  t.mock.timers.tick(5000);
  assert.deepEqual(seen, [1, 2]);
});

test("continuous preview waits for each response and discards late data after cancellation", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const results = [];
  const stop = startDataSourceProbe({
    intervalSeconds: 2,
    load: (signal) => new Promise((resolve) => calls.push({ signal, resolve })),
    onResult: (value) => results.push(value),
    onError: assert.fail,
  });
  t.mock.timers.tick(10_000);
  assert.equal(calls.length, 1);
  calls[0].resolve("first");
  await Promise.resolve();
  t.mock.timers.tick(1999);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  assert.equal(calls.length, 2);
  stop();
  assert.equal(calls[1].signal.aborted, true);
  calls[1].resolve("stale");
  await Promise.resolve();
  t.mock.timers.tick(10_000);
  assert.deepEqual(results, ["first"]);
  assert.equal(calls.length, 2);
});

test("one-shot, failed and stopped previews schedule no further requests", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const mode of ["single", "failed", "stopped"]) {
    const events = [];
    const stop = startDataSourceProbe({
      intervalSeconds: mode === "single" ? undefined : 2,
      load: async () => {
        events.push("load");
        if (mode === "failed") throw new Error("bad source");
        return "sample";
      },
      onResult: (value) => events.push(value),
      onError: (error) => events.push(error.message),
    });
    await Promise.resolve();
    if (mode === "stopped") stop();
    t.mock.timers.tick(10_000);
    assert.deepEqual(events, ["load", mode === "failed" ? "bad source" : "sample"]);
  }
});

test("only probe results matching this source with valid times and typed scalar fields can render", () => {
  const dataSource = { id: "source-1", name: "温度", sourceType: "jdbc" };
  const probe = {
    dataSource, collectedAt: "2026-01-01T00:00:00Z", durationMs: 4, responseBytes: 300,
    sourceTimestamp: null, sourceAgeSeconds: null, fieldsTruncated: false,
    fields: [{ path: "$.temp", valueType: "number", sample: 25 }, { path: "$.notes", valueType: "null", sample: null }],
  };
  assert.equal(checkedProbe({ probe }, dataSource), probe);
  for (const bad of [
    null, {}, { ...probe, dataSource: { ...dataSource, id: "other" } },
    { ...probe, dataSource: { ...dataSource, sourceType: "mqtt" } },
    { ...probe, collectedAt: "invalid" }, { ...probe, sourceTimestamp: probe.collectedAt },
    { ...probe, fields: null }, { ...probe, fields: [{ path: "$.temp", valueType: "number", sample: "bad" }] },
  ]) assert.throws(() => checkedProbe({ probe: bad }, dataSource), /采集结果/);
});

test("continuous WebSocket preview backs off, resets on a valid sample, and stops on authorization errors", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const waits = [], results = [];
  const incoming = ["source_socket_closed", "source_timeout", "source_busy", "ok", "network_error", "source_origin_denied"];
  const stop = startDataSourceProbe({
    intervalSeconds: 1,
    reconnectMaxSeconds: 3,
    load: async () => {
      const next = incoming.shift();
      if (next !== "ok") throw new ApiRequestError(next, "id", "upstream details");
      return next;
    },
    onResult: value => results.push(value),
    onReconnect: (reason, attempt, seconds) => waits.push([reason.code, attempt, seconds]),
    onError: reason => results.push(reason.code),
  });
  await Promise.resolve();
  for (const delay of [1, 2, 3, 1, 1, 100]) {
    t.mock.timers.tick(delay * 1000);
    await Promise.resolve();
  }
  stop();
  assert.deepEqual(waits, [["source_socket_closed", 1, 1], ["source_timeout", 2, 2], ["source_busy", 3, 3], ["network_error", 1, 1]]);
  assert.deepEqual(results, ["ok", "source_origin_denied"]);
});

test("one-shot probes never reconnect and stopping a pending retry cancels it", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const intervalSeconds of [undefined, 1]) {
    const events = [];
    const stop = startDataSourceProbe({
      intervalSeconds,
      load: async () => {
        events.push("load");
        throw new ApiRequestError("source_timeout", "id", "timeout");
      },
      onResult: assert.fail,
      onReconnect: () => events.push("retry"),
      onError: () => events.push("error"),
    });
    await Promise.resolve();
    stop();
    t.mock.timers.tick(60000);
    assert.deepEqual(events, ["load", intervalSeconds ? "retry" : "error"]);
  }
});
