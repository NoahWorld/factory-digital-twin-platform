import { Group } from 'three';
import { TwinPointStream } from '../src/twin/point-stream';
import { TwinDriveRuntime } from '../src/scene/twin-drive-runtime';
import { parseTwinDriveConfig } from '../src/twin/twin-config-json';
import { createCanvasNode } from '../src/canvas/types';
import { buildIotPointManifest, IOT_EMBED_CHANNEL, IOT_EMBED_VERSION } from '../../../shared/iot-embed';
import { IotEmbedSession } from '../src/canvas/iot-embed-session';
import { projectIotRuntimeNode } from '../src/canvas/iot-runtime';

// Test-only visualization. Values come from the 2D runtime, lamp states from Three.js.
window.IotEmbedSession = IotEmbedSession;
window.measureMqtt = async ({ port, project, config, frames }) => {
  const points = parseTwinDriveConfig(config).points;
  const ensure = (condition, message) => { if (!condition) throw new Error(message); };
  const wrapper = new Group(), model = new Group(), originals = new Map(), objectsByName = new Map();
  wrapper.add(model);
  const lights = points.map(({ id }) => {
    const light = new Group();
    light.name = id;
    model.add(light);
    objectsByName.set(id, [light]);
    originals.set(light, { position: light.position.clone(), quaternion: light.quaternion.clone(), scale: light.scale.clone() });
    return light;
  });
  const nodes = points.map(({ id }) => ({
    ...createCanvasNode('plain-text', 0, 0, 1), id,
    iotBinding: { pointKey: id, valueType: 'number', staleAfterSeconds: 3 },
  }));
  const manifest = buildIotPointManifest(nodes);
  ensure(manifest.ok && manifest.value.length === points.length, '2D point manifest incomplete');
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:absolute;top:0;left:0;border:none;width:1px;height:1px';
  document.body.append(iframe);
  const host = iframe.contentWindow;
  // Run the session in the iframe realm so ready and request-hello originate there.
  await new Promise((resolve, reject) => {
    const script = host.document.createElement('script');
    script.src = '/fixture.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Cannot load the embedded session'));
    host.document.head.append(script);
  });
  const session = new host.IotEmbedSession(host, location.origin);
  const deliver = (type, fields) => host.postMessage({ channel: IOT_EMBED_CHANNEL, version: IOT_EMBED_VERSION, sessionId: 'local', type, ...fields }, location.origin);
  const samples = [], done = Promise.withResolvers();
  let pending;

  const grid = document.querySelector('main');
  const cells = points.map(({ id }) => {
    const cell = document.createElement('div');
    cell.title = id;
    grid.append(cell);
    return cell;
  });
  const stream = new TwinPointStream('ws://127.0.0.1:' + port + '/api/v1/twin-drive?projectId=' + project, project, () => done.reject(new Error('Revision changed')));
  stream.setConfiguration(1, points, 'api');
  const runtime = new TwinDriveRuntime([{ id: 'line', assetId: 'rack', model, wrapper, originals, objectsByName }], { config, source: stream });
  const timer = setTimeout(() => done.reject(new Error('Incomplete snapshots: ' + samples.length + '/' + frames)), frames * 200 + 12000);
  const ready = event => {
    if (event.source !== host || event.origin !== location.origin || event.data.type !== 'ready') return;
    if (event.data.error || event.data.points.length !== points.length) return done.reject(new Error('Iframe point manifest incomplete'));
    deliver('status', { status: 'connected', retryCount: 0 });
    stream.connect();
  };
  window.addEventListener('message', ready);
  const detach = session.subscribe(manifest, state => {
    try {
      ensure(!state.error, state.error);
      if (!pending || !Object.keys(state.values).length) return;
      const { sequence, timestamp, receivedAt, values } = pending;
      pending = null;
      for (const [i, node] of nodes.entries()) {
        const display = projectIotRuntimeNode(node, state, receivedAt);
        ensure(!display.unavailable && display.node.props.text === String(values[i].value), '2D mismatch ' + node.id);
        ensure(lights[i].visible === (values[i].value > 500), '3D mismatch ' + node.id);
        cells[i].textContent = display.node.props.text;
        cells[i].className = lights[i].visible ? 'on' : '';
      }
      const appliedAt = Date.now(), sampledAt = Date.parse(timestamp);
      const sample = { sequence, sampledAt, receivedAt, appliedAt, verified: values.length };
      samples.push(sample);
      document.querySelector('#points').textContent = points.length;
      document.querySelector('#frames').textContent = sequence + ' / ' + frames;
      document.querySelector('#values').textContent = (points.length * sequence).toLocaleString();
      document.querySelector('#latency').textContent = appliedAt - sampledAt + ' ms';
      // A second animation frame observes a rendering opportunity, not physical display scanout.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (samples.length !== sequence) return done.reject(new Error('Frame replaced before paint ' + sequence));
        sample.afterFrameAt = Date.now();
        if (sequence === frames) done.resolve(samples);
      }));
    } catch (error) { done.reject(error); }
  });
  const unsubscribe = stream.subscribe(() => {
    try {
      const receivedAt = Date.now();
      const { error, snapshot } = stream.getState();
      ensure(!error, error);
      if (!snapshot || snapshot.status === 'idle') return;
      const { sequence, timestamp } = snapshot;
      ensure(sequence === samples.length + 1, 'Missed/duplicate snapshot ' + sequence);
      ensure(Object.keys(snapshot.points).length === points.length, 'Incorrect number of readings');
      const values = points.map(({ id }, i) => {
        const point = snapshot.points[id];
        const expected = (37 * i + 113 * sequence) % 1000 + 1;
        ensure(point?.value === expected && point.quality === 'good' && point.timestamp === timestamp, 'Bad reading ' + id);
        return { key: id, value: point.value, quality: point.quality, timestamp: Date.parse(point.timestamp) };
      });
      runtime.tick(receivedAt, false, performance.now());
      ensure(runtime.diagnostics.status === 'live', runtime.diagnostics.message);
      ensure(!pending, 'New packet before previous 2D update');
      pending = { sequence, timestamp, values, receivedAt };
      deliver('snapshot', { values });
    } catch (error) { done.reject(error); }
  });
  try {
    deliver('hello', {});
    return await done.promise;
  } finally {
    clearTimeout(timer);
    window.removeEventListener('message', ready);
    detach();
    iframe.remove();
    unsubscribe();
    stream.close();
    runtime.dispose();
  }
};
