import geometry from '../../shared/handling-cell-geometry.json' with {type:'json'};

export const host = '127.0.0.1';
export const port = 18874;
export const origin = 'http://' + host + ':' + port;

export function sample(ms) {
  const step = Math.floor(ms / 250) % 56;
  return { timestamp: new Date(ms).toISOString(), position: 3.75 - Math.abs(step - 28)/8, active: true };
}

export function sourceConfig(protocol, localPort) {
  if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) throw Error('无效端口');
  const address = host + ':' + localPort;
  switch (protocol) {
    case 'mqtt': return { url:'mqtt://' + address, credentialRef:'cart-mqtt', topic:'smt/line1' };
    case 'jdbc': return { url:'jdbc:postgresql://' + address + '/factory_twin', credentialRef:'cart-jdbc', view:'public.current_state' };
    default: throw Error('不支持的协议 ' + protocol);
  }
}

export function bindCart(config, protocol, connection) {
  const { startZM, wheelRadiusM } = geometry.agv;
  const point = {...config.points[0], sourcePath:'position', label:'小车行程', unit:'m', min:0, max:4};
  const bindings = config.bindings.flatMap(binding => {
    const wheel = binding.id.startsWith('wheel-');
    if (!wheel && !['agv-travel','cargo-z'].includes(binding.id)) return [];
    return [{...binding, pointId:point.id, parentBindingId:wheel ? 'agv-travel' : null,
      valueScale:wheel ? 180/(Math.PI*wheelRadiusM) : 1, valueOffset:wheel ? 0 : startZM}];
  });
  return {...config, description:'模拟小车行程驱动车身、车轮与货箱。采样值来自本机联调服务。',
    points:[point], bindings, connection:{...connection,protocol,intervalMs:250,timeoutMs:5000,timestampPath:'timestamp'}};
}

export function localSession(cookies = '') {
  const value = cookies.split(/;\s*/).find(entry => entry.startsWith('local_cart_session='));
  return value ? value.replace(/^local_cart_session=/, 'factory_twin_session=') : '';
}
