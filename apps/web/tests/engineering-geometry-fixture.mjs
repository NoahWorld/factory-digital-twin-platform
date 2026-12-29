// Synthetic prism in the metre/Y-up, indexed triangle format exported by engineering/convert.py.
export function fixture({ withFloor = false, angle = 0, format = "dxf", role = "equipment", edit = () => {} } = {}) {
  const positions = new Float32Array([-0.3, 1.7].flatMap((y) => [[-2,-1],[2,-1],[2,1],[-2,1]].flatMap(([x,z]) => [
    10 + x * Math.cos(angle) + z * Math.sin(angle), y, -4 - x * Math.sin(angle) + z * Math.cos(angle),
  ])));
  const indices = new Uint32Array([
    0,1,2, 2,3,0, 6,5,4, 4,7,6, 1,0,4, 4,5,1,
    2,1,5, 5,6,2, 3,2,6, 6,7,3, 0,3,7, 7,4,0,
  ]);
  const name = format === "dxf" ? "DXF_8[0]/2_0" : "IFC_guid_94";
  const extras = format === "dxf" ? { sourceLayer: "PUMP", sourceFormat: format, role } : { sourceFormat: format, ifcType: "IfcWall", ifcName: "East wall" };
  const floor = withFloor ? new Float32Array([-0.5,-0.3].flatMap(y => [[4,-9],[16,-9],[16,1],[4,1]].flatMap(([x,z]) => [x,y,z]))) : new Float32Array();
  const binLength = positions.byteLength + indices.byteLength + floor.byteLength;
  const model = {
    asset: { version: "2.0" }, scene: 0,
    scenes: [{ nodes: [0], extras: { schemaVersion: 1, sourceFormat: format, outputAxes: "Y-up", units: "m" } }],
    nodes: [{name:"world", children:[1]}, { name, mesh:0, extras }],
    meshes: [{ name, primitives:[{ mode:4, attributes:{POSITION:0}, indices:1 }] }],
    accessors: [{ bufferView:0, type:"VEC3", componentType:5126, count:8 }, { bufferView:1, type:"SCALAR", componentType:5125, count:36 }],
    bufferViews: [{ buffer:0, byteLength:positions.byteLength }, { buffer:0, byteOffset:positions.byteLength, byteLength:indices.byteLength }],
    buffers:[{byteLength:binLength}],
  };
  if (withFloor) {
    model.nodes[0].children.push(2);
    model.nodes.push({name:"DXF_floor",mesh:1,extras:{sourceFormat:"dxf",sourceLayer:"FLOOR",role:"floor"}});
    model.meshes.push({name:"floor",primitives:[{mode:4,attributes:{POSITION:2},indices:1}]});
    model.bufferViews.push({buffer:0,byteOffset:positions.byteLength+indices.byteLength,byteLength:floor.byteLength});
    model.accessors[0].min = [8,-0.3,-5];
    model.accessors[0].max = [12,1.7,-3];
    model.accessors.push({bufferView:2,type:"VEC3",componentType:5126,count:8,min:[4,-0.5,-9],max:[16,-0.3,1]});
  }
  edit(model, positions, indices);
  const json = JSON.stringify(model);
  const body = Buffer.from(json.padEnd((json.length + 3) & ~3));
  const file = new ArrayBuffer(body.length + binLength + 28);
  new Uint32Array(file, 0, 5).set([0x46546c67, 2, file.byteLength, body.length, 0x4e4f534a]);
  new Uint8Array(file, 20).set(body);
  new Uint32Array(file, 20 + body.length, 2).set([binLength, 0x004e4942]);
  new Float32Array(file, 28 + body.length).set(positions);
  new Uint32Array(file, 28 + body.length + positions.byteLength).set(indices);
  new Float32Array(file, file.byteLength - floor.byteLength).set(floor);
  return file;
}
