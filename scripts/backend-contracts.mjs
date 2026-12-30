// Transitional contract export: TypeScript is the existing source of truth.
// Generated JSON Schema is consumed by Java. Semantic/reference checks remain server responsibilities.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {backendDirectory} from './backend-target.mjs';
// TypeScript uses forward slashes in SourceFile.fileName on Windows too.
const root=fileURLToPath(new URL('..',import.meta.url)).replaceAll('\\','/');
const require=createRequire(new URL('../apps/web/package.json',import.meta.url));
const ts=require('typescript');
const files=['apps/api/src/canvas.ts','apps/api/src/standalone-scenes.ts','apps/api/src/assets.ts','apps/web/src/data-sources.ts','apps/api/src/asset-data-bindings.ts','shared/canvas-ornaments.ts','shared/twin-drive.ts'];
const program=ts.createProgram(files.map(f=>join(root,f)),{strict:true,target:ts.ScriptTarget.ES2022,skipLibCheck:true,moduleResolution:ts.ModuleResolutionKind.Node10});
const checker=program.getTypeChecker();
const aliases=new Map();
for(const source of program.getSourceFiles())if(source.fileName.startsWith(root)&&!source.fileName.includes('node_modules'))for(const statement of source.statements)if(ts.isTypeAliasDeclaration(statement))aliases.set(statement.name.text,checker.getTypeAtLocation(statement));
const definitions={};const pending=new Set();
function schema(t,inline=false){
  const name=t.aliasSymbol?.name;
  if(name&&!inline&&aliases.has(name)&&!['Record','JsonObject'].includes(name)){
    if(!pending.has(name)){pending.add(name);definitions[name]=schema(t,true);}
    return {$ref:'#/definitions/'+name};
  }
  if(t.isUnion())return {anyOf:t.types.filter(t=>!(t.flags&ts.TypeFlags.Undefined)).map(t=>schema(t))};
  if(t.flags&ts.TypeFlags.StringLiteral)return {const:t.value};
  if(t.flags&ts.TypeFlags.NumberLiteral)return {const:t.value};
  if(t.flags&ts.TypeFlags.BooleanLiteral)return {const:t.intrinsicName==='true'};
  if(t.flags&ts.TypeFlags.String)return {type:'string',maxLength:8192};
  if(t.flags&ts.TypeFlags.Number)return {type:'number'};
  if(t.flags&ts.TypeFlags.Boolean)return {type:'boolean'};
  if(t.flags&ts.TypeFlags.Null)return {type:'null'};
  if(t.flags&(ts.TypeFlags.Any|ts.TypeFlags.Unknown))return {};
  if(checker.isTupleType(t)){const items=checker.getTypeArguments(t).map(t=>schema(t));return {type:'array',items,minItems:items.length,maxItems:items.length};}
  if(checker.isArrayType(t))return {type:'array',items:schema(checker.getTypeArguments(t)[0]),maxItems:1000};
  const index=checker.getIndexTypeOfType(t,ts.IndexKind.String);
  if(index)return {type:'object',additionalProperties:schema(index),maxProperties:100};
  const properties={};const required=[];
  for(const prop of checker.getPropertiesOfType(t)){
    properties[prop.name]=schema(checker.getTypeOfSymbolAtLocation(prop,prop.valueDeclaration??prop.declarations[0]));
    if(!(prop.flags&ts.SymbolFlags.Optional))required.push(prop.name);
  }
  if(!Object.keys(properties).length)throw new Error('Unsupported contract type: '+checker.typeToString(t));
  return {type:'object',properties,required,additionalProperties:false};
}
const exports=['CanvasPatch','StandaloneScenePatch','AssetCreateInput','AssetDataBindingCreateInput','TwinDrivePatch','TwinDriveCommand'];
for(const name of exports)schema(aliases.get(name));
// Java supports protocols beyond the legacy Worker's REST/WS type.
definitions.DataSourceCreateInput=schema(aliases.get('DataSourceInput'),true);
// Data-driven motion uses one generated structural/range contract in both repositories.
const twinField=(type,key,limits)=>Object.assign(definitions[type].properties[key],limits);
twinField('TwinDriveConfig','description',{maxLength:4000});
for(const type of ['TwinPoint','TwinMotionBinding','TwinCollider','TwinCollisionRule','TwinProcedure','TwinProcedureStep']){
 twinField(type,'id',{minLength:1,maxLength:120,pattern:'^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'});
 twinField(type,'label',{minLength:1,maxLength:120});
}
twinField('TwinPoint','assetId',{maxLength:80,pattern:'^(?:[A-Za-z0-9][A-Za-z0-9._:-]{0,79})?$'});
twinField('TwinPoint','metricKey',{minLength:1,maxLength:80,pattern:'^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$'});
twinField('TwinPoint','sourcePath',{minLength:1,maxLength:256});
const valueLabels = definitions.TwinPoint.properties.valueLabels.anyOf.find(entry=>entry.type==='array');
Object.assign(valueLabels,{minItems:1,maxItems:64});
const valueLabel = valueLabels.items;
Object.assign(valueLabel.properties.value,{type:'integer',minimum:-1e6,maximum:1e6});
Object.assign(valueLabel.properties.label,{minLength:1,maxLength:120,pattern:'^[^\\u0000-\\u001f\\u007f-\\u009f]*(?![\\s\\S])'});
twinField('TwinApiConnection','url',{maxLength:2048});
twinField('TwinApiConnection','timestampPath',{minLength:1,maxLength:256});
twinField('TwinApiConnection','intervalMs',{type:'integer',minimum:200,maximum:60000});
twinField('TwinApiConnection','timeoutMs',{type:'integer',minimum:500,maximum:30000});
twinField('TwinApiConnection','subscribeMessage',{minLength:2,maxLength:8192});
for (const type of ['TwinApiConnection','MqttConfig','JdbcConfig']) {
 twinField(type,'credentialRef',{minLength:1,maxLength:64,pattern:'^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'});
 if (type!=='JdbcConfig') twinField(type,'topic',{minLength:1,maxLength:200});
 if (type!=='MqttConfig') twinField(type,'view',{minLength:3,maxLength:127,pattern:'^[A-Za-z_][A-Za-z0-9_]{0,62}[.][A-Za-z_][A-Za-z0-9_]{0,62}$'});
}
twinField('TwinPoint','unit',{maxLength:32});
twinField('TwinPoint','topic',{minLength:1,maxLength:200,pattern:'^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$'});
twinField('TwinSimulation','procedureId',{maxLength:120});
for(const key of ['min','max','initialValue'])twinField('TwinPoint',key,{minimum:-1e6,maximum:1e6});
twinField('TwinPoint','maxSpeed',{minimum:0,maximum:1e6});
twinField('TwinPoint','staleAfterMs',{type:'integer',minimum:500,maximum:60000});
for(const key of ['instanceId','modelAssetId'])twinField('TwinTarget',key,{minLength:1,maxLength:120,pattern:'^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'});
twinField('TwinTarget','nodeName',{minLength:1,maxLength:256});
for(const key of ['valueScale','valueOffset'])twinField('TwinMotionBinding',key,{minimum:-1e6,maximum:1e6});
twinField('TwinMotionBinding','poses',{maxItems:64});
twinField('TwinProcedure','steps',{minItems:1,maxItems:64});
twinField('TwinProcedureStep','tolerance',{minimum:0,maximum:1e6});
twinField('TwinProcedureStep','timeoutMs',{type:'integer',minimum:1000,maximum:600000});
twinField('TwinDrivePatch','expectedRevision',{type:'integer',minimum:0,maximum:Number.MAX_SAFE_INTEGER});
twinField('TwinDriveCommand','expectedRevision',{type:'integer',minimum:0,maximum:Number.MAX_SAFE_INTEGER});
twinField('TwinDriveCommand','commandId',{minLength:1,maxLength:120,pattern:'^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'});
twinField('TwinDriveCommand','values',{maxItems:128});
definitions.TwinVector.items.forEach(item=>Object.assign(item,{minimum:-1e6,maximum:1e6}));
// Bind component kinds to their own props; a union alone would accept wrong component properties.
const groups={
 ChartProps:['line-chart','bar-chart','area-chart','pie-chart','donut-chart','radar-chart'],ShapeProps:['rectangle','circle'],
 DecorationProps:['screen-title','background-decoration','datetime','section-title','card-background','icon-background','radar-sweep','data-stream','circuit-pulse','energy-core','industrial-flow','scan-grid'],
 PlantPanelProps:['plant-panel'],
 DashboardEmbedProps:['dashboard-embed'],
 PanelFrameProps:['panel-frame'],MetricCardProps:['metric-card'],RadialGaugeProps:['radial-gauge'],ProgressListProps:['progress-list'],StatusGridProps:['status-grid'],RankingListProps:['ranking-list'],AlarmListProps:['alarm-list'],DataTableProps:['data-table'],EventTimelineProps:['event-timeline'],PlainTextProps:['plain-text'],TextLinkProps:['text-link'],ImageProps:['image'],CarouselProps:['carousel'],ButtonProps:['button'],FullscreenToggleProps:['fullscreen-toggle'],SwitchProps:['switch'],CheckboxGroupProps:['checkbox-group'],RadioGroupProps:['radio-group'],SelectProps:['select'],Model3DProps:['model-3d'],Scene3DProps:['scene-3d'],AssetDetailProps:['asset-detail'],CardTitleProps:['card-title'],VectorIconProps:['vector-icon'],PipeProps:['process-pipe']
};
// Validate props only against the declared kind. Validating the entire props union as well
// produces unrelated errors from every other component when the selected schema fails.
const kinds=checker.getTypeFromTypeNode(aliases.get('CanvasNodeType').aliasSymbol.declarations[0].type);

const output=join(backendDirectory(),'src/main/resources/contracts');mkdirSync(output,{recursive:true});
const fingerprints=Object.fromEntries(program.getSourceFiles().filter(s=>s.fileName.startsWith(root)&&!s.fileName.includes('node_modules')).map(s=>[s.fileName.slice(root.length),createHash('sha256').update(s.text).digest('hex')]));
function write(name,value){const contents=JSON.stringify(value,null,2)+'\n';const path=join(output,name);if(process.argv.includes('--check')){if(readFileSync(path,'utf8')!==contents)throw new Error('Contract drift: '+name+'; run pnpm backend:contracts');}else writeFileSync(path,contents);}
// Shared authored geometry is also the backend's kinematic source of truth.
write('handling-cell-geometry.json',JSON.parse(readFileSync(join(root,'shared/handling-cell-geometry.json'),'utf8')));
const temp=mkdtempSync(join(tmpdir(),'twin-contracts-'));
try{
 execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--target','ES2022','--module','commonjs','--moduleResolution','node','--strict','--skipLibCheck','--rootDir',root,'--outDir',temp,join(root,'shared/twin-drive.ts'),join(root,'shared/workshop-layout.ts'),join(root,'apps/web/src/canvas/templates.ts'),join(root,'shared/builtin-models.ts'),join(root,'shared/standalone-3d.ts'),join(root,'apps/api/src/canvas.ts'),join(root,'apps/api/src/standalone-scenes.ts')],{stdio:'inherit'});
 const {TWIN_DRIVE_LIMITS}=require(join(temp,'shared/twin-drive.js'));
 for(const field of ['points','bindings','colliders','collisionRules','procedures'])twinField('TwinDriveConfig',field,{maxItems:TWIN_DRIVE_LIMITS[field]});
 twinField('TwinProcedureStep','targets',{minItems:1,maxItems:TWIN_DRIVE_LIMITS.stepTargets});
 const {machineTypes,mapMachines,machineMinimumSizes}=require(join(temp,'shared/industrial/registry.js'));
 groups.MachineProps=machineTypes;
 const {widgetTypes,mapWidgets,widgetMinimumSizes}=require(join(temp,'shared/widgets/registry.js'));
 groups.WidgetProps=widgetTypes;
 const {pathDefaults,accentDefaults,primitiveMinimumSizes}=require(join(temp,'shared/canvas-primitives.js'));
 const {isOpenPath}=require(join(temp,'shared/diagram-paths.js'));
 write('primitive-limits.json',Object.fromEntries(Object.keys(primitiveMinimumSizes).map(type=>{
   const config=pathDefaults[type];
   return [type,config ? {shape:true, direction:!!config.direction, ratio:!!config.ratio, open:isOpenPath(type)} : {shape:false}];
 })));
 groups.ShapeProps.push(...Object.keys(pathDefaults));
 groups.DecorationProps.push(...Object.keys(accentDefaults));
 write('widget-limits.json',mapWidgets(({columns,maxRows=100,orderedDates,uniqueBy})=>
   ({columns,maxRows,orderedDates,uniqueBy})));
 assert.deepEqual(Object.values(groups).flat().sort(),kinds.types.map(t=>t.value).sort(),'Every canvas kind must have exactly one props validator');
 definitions.CanvasNode.properties.props={type:'object'};
 definitions.CanvasNode.allOf=Object.entries(groups).map(([name,types])=>({if:{required:['type'],properties:{type:{enum:types}}},then:{properties:{props:schema(aliases.get(name))}}}));
 // Field declarations also drive the editor. Keep per-type ranges and comparisons out of the
 // common canvas schema so the Java validator can look up just the current machine's rules.
 const limits=mapMachines(({fields,rules=[]},type)=>{
   assert.ok(fields.value, type+' needs a primary reading');
   for(const {left,op,right} of rules) {
     assert.ok(Object.hasOwn(fields,left) && Object.hasOwn(fields,right) && ['<','<='].includes(op),type+' invalid field relation');
   }
   return {fields:Object.fromEntries(Object.entries(fields).map(([key,{min,max,integer,initial}])=>
     [key,{min,max,integer,initial}])),rules};
 });
 write('machine-limits.json',limits);
 // Derive only documented missing-field migrations from the existing TS validator.
 // Do not make all required fields optional or default invalid/null values.
 // Generate a compact allowlist instead of a chain of hundreds of anyOf validators.
 // Both renderers use the same local catalog. Only a card title may omit its icon.
 const {iconCatalog}=require(join(temp,'shared/icon-catalog.js'));
 const iconIds=iconCatalog.map(({id})=>id);
 assert.equal(new Set(iconIds).size,iconIds.length,'Duplicate local icon ID');
 assert.ok(!iconIds.includes('none'),'none is reserved for card titles');
 definitions.VectorIconProps.properties.icon={type:'string',enum:iconIds};
 definitions.CardTitleProps.properties.icon={type:'string',enum:['none',...iconIds]};
 const {validateCanvasPatch}=require(join(temp,'apps/api/src/canvas.js'));
 const legacyProps={backgroundColor:'#071525',autoRotate:false,rotationSpeed:.35,showGrid:true};
 const legacyNode={id:'legacy-model',type:'model-3d',x:0,y:0,width:600,height:400,zIndex:0,props:legacyProps,resourceRefs:[],dataBindingRefs:[]};
 const normalized=validateCanvasPatch({expectedRevision:0,upsertNodes:[legacyNode],deleteNodeIds:[]}).upsertNodes[0].props;
 for(const [key,value] of Object.entries(normalized))if(!(key in legacyProps))definitions.Model3DProps.properties[key].default=value;
 const {validateStandaloneScenePatch}=require(join(temp,'apps/api/src/standalone-scenes.js'));
 const {workshopSettings,workshopInstances}=require(join(temp,'shared/workshop-layout.js'));
 const scene=validateStandaloneScenePatch({expectedRevision:0,settings:workshopSettings,upsertInstances:workshopInstances});
 const {instantiateCanvasTemplate,getCanvasTemplate}=require(join(temp,'apps/web/src/canvas/templates.js'));
 const template=getCanvasTemplate('production-operations');
 const nodes=instantiateCanvasTemplate(template.id,[]).map((node,index)=>({...node,id:'demo-node-'+(index+1)}));
 const canvas=validateCanvasPatch({expectedRevision:0,theme:template.canvasTheme,upsertNodes:nodes,deleteNodeIds:[]});
 write('workbench-demo.json',[
   {name:'模拟生产车间',kind:'scene',settings:scene.settings,items:scene.upsertInstances},
   {name:'模拟生产运营看板',kind:'canvas',settings:canvas.theme,items:canvas.upsertNodes},
 ]);
 const {TWIN_ACTION_LIMITS,TWIN_ACTION_ID_PATTERN,TWIN_ACTION_ASSET_ID_PATTERN,TWIN_ACTION_TEXT_PATTERN}=require(join(temp,'shared/twin-actions.js'));
 const {FLUID_LIMITS,FLUID_ID_PATTERN,FLUID_COLOR_PATTERN,FLUID_LABEL_PATTERN}=require(join(temp,'shared/fluids.js'));
 // The shared parser's declarative limits also constrain Java's generated schema.
 const constrain=(entry,limits)=>{if(entry.anyOf)entry.anyOf.forEach(value=>constrain(value,limits));else Object.assign(entry,limits);};
 // New procedural objects and room alarms use the same generated structural contract.
 const {SCENE_DECORATION_LIMITS:D}=require(join(temp,'shared/scene-decorations.js'));
 const {ROOM_ALARM_LIMITS:A}=require(join(temp,'shared/room-alarms.js'));
 const idPattern='^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}(?![\\s\\S])';
 const printable='^[^\\u0000-\\u001f\\u007f-\\u009f]*(?![\\s\\S])';
 const field=(type,key,bounds)=>constrain(definitions[type].properties[key],bounds);
 const {COMPONENT_FUNCTION_LIMIT}=require(join(temp,'shared/component-function.js'));
 field('ComponentFunction','code',{minLength:1,maxLength:COMPONENT_FUNCTION_LIMIT});
 field('ComponentFunction','sourceId',{minLength:1,maxLength:120,pattern:idPattern});
 const {IOT_BINDING_LIMITS,IOT_BINDABLE_NODE_TYPES}=require(join(temp,'shared/iot-embed.js'));
 // Match JS trim(), including Unicode spaces; Java regex \s has a narrower default set.
 const iotWhitespace='\\u0009-\\u000d\\u0020\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff';
 const iotPointPattern='^(?!['+iotWhitespace+'])[^\\u0000-\\u001f\\u007f]*[^'+iotWhitespace+'\\u0000-\\u001f\\u007f](?![\\s\\S])';
 field('MachineProps','title',{minLength:1,maxLength:40,pattern:'^(?!['+iotWhitespace+']*$)[^\\u0000-\\u001f\\u007f]+(?![\\s\\S])'});
 field('ShapeProps','ratio',{minimum:10,maximum:90});
 field('ShapeProps','borderWidth',{minimum:0,maximum:20});
 field('ShapeProps','borderRadius',{minimum:0,maximum:200});
 for(const name of ['ShapeProps','DecorationProps']) field(name,'opacity',{minimum:0.05,maximum:1});
 const {chartColors,chartRanges,chartHex}=require(join(temp,'shared/plant-chart.js'));
 for (const key of chartColors) field('PlantChartStyle',key,{pattern:chartHex,maxLength:7});
 for (const [key,[minimum,maximum]] of Object.entries(chartRanges)) field('PlantChartStyle',key,{type:'integer',minimum,maximum});
 field('PlantChartStyle','unit',{maxLength:12,pattern:printable});
 const {viewLimits}=require(join(temp,'shared/plant-playback.js'));
 for (const [key,[minimum,maximum]] of Object.entries(viewLimits)) field('PlantModelView',key,{type:'integer',minimum,maximum});
 field('PlantPanelProps','chartTitle',{maxLength:64,pattern:printable});
 field('PlantPanelProps','chartIndex',{type:'integer',minimum:0,maximum:23});
 for (const key of ['panelId','ownerId']) field('PlantPanelProps',key,{maxLength:80,pattern:'^[a-zA-Z0-9_-]*$'});
 field('DashboardEmbedProps','title',{minLength:1,maxLength:64,pattern:'^(?!['+iotWhitespace+'])[^\\u0000-\\u001f\\u007f-\\u009f]*[^'+iotWhitespace+'\\u0000-\\u001f\\u007f-\\u009f](?![\\s\\S])'});
 field('DashboardEmbedProps','target',{maxLength:2048,pattern:printable});
 field('DashboardEmbedProps','viewportWidth',{type:'integer',minimum:320,maximum:7680});
 field('DashboardEmbedProps','viewportHeight',{type:'integer',minimum:180,maximum:4320});
 field('DashboardEmbedProps','refreshSeconds',{type:'integer',anyOf:[{const:0},{minimum:10,maximum:86400}]});
 field('WidgetProps','title',{minLength:1,maxLength:48,pattern:printable});
 field('WidgetProps','group',{maxLength:32,pattern:printable});
 field('WidgetProps','accentColor',{pattern:'^#[0-9a-fA-F]{6}$'});
 field('WidgetProps','column',{type:'integer',minimum:0,maximum:8});
 field('WidgetProps','rows',{maxItems:100,items:{type:'array',maxItems:8,items:{type:'string',minLength:1,maxLength:400,pattern:printable}}});
 field('MachineProps','accentColor',{pattern:'^#[0-9a-fA-F]{6}$'});
 field('IotBinding','pointKey',{minLength:1,maxLength:IOT_BINDING_LIMITS.maxPointKeyLength,pattern:iotPointPattern});
 field('IotBinding','staleAfterSeconds',{type:'integer',minimum:1,maximum:IOT_BINDING_LIMITS.maxStaleAfterSeconds});
 definitions.CanvasNode.allOf.push(
   {if:{required:['iotBinding']},then:{properties:{type:{enum:IOT_BINDABLE_NODE_TYPES}}}},
   {if:{required:['iotBinding','type'],properties:{type:{enum:['radial-gauge',...machineTypes]}}},then:{properties:{iotBinding:{properties:{valueType:{const:'number'}}}}}},
 );
 write('iot-binding-limits.json',IOT_BINDING_LIMITS);
 const {PROCESS_CONTROL_LIMITS:P}=require(join(temp,'shared/process-control.js'));
 field('StateBinding','pointKey',{minLength:1,maxLength:IOT_BINDING_LIMITS.maxPointKeyLength,pattern:iotPointPattern});
 field('StateBinding','staleAfterSeconds',{type:'integer',minimum:1,maximum:IOT_BINDING_LIMITS.maxStaleAfterSeconds});
 field('StateBinding','states',{minItems:1,maxItems:P.maximumStates});
 definitions.StateBinding.allOf=['number','string','boolean'].map(valueType=>({
   if:{properties:{valueType:{const:valueType}}},
   then:{properties:{states:{items:{properties:{value:{type:valueType},...(valueType==='number'?{}:{operator:{const:'eq'}})}}}}},
 }));
 const processLabelPattern='^(?=[\\s\\S]*[^'+iotWhitespace+'])[^\\u0000-\\u001f\\u007f]*(?![\\s\\S])';
 for(const type of ['ProcessState','PipeProps']) {
   field(type,'label',{minLength:1,maxLength:P.maximumLabelLength,pattern:processLabelPattern});
   field(type,'color',{pattern:FLUID_COLOR_PATTERN});
   field(type,'speed',{minimum:0,maximum:P.maximumSpeed});
 }
 definitions.ProcessState.properties.value.anyOf.filter(entry=>entry.type==='string').forEach(entry=>Object.assign(entry,{minLength:1,maxLength:P.maximumStringValueLength}));
 field('ProcessState','particleGap',{minimum:1,maximum:512});
 field('ProcessState','particleSize',{minimum:20,maximum:200});
 field('ProcessState','flowColor',{pattern:FLUID_COLOR_PATTERN});
 field('ProcessState','temperatureOverride',{minimum:-273.15,maximum:100000});
 definitions.ProcessState.not={required:['temperatureOverride','badgeMode']};
 field('PipeProps','particleGap',{minimum:1,maximum:512});
 field('PipeProps','particleSize',{minimum:20,maximum:200});
 field('PipeMedia','name',{minLength:1,maxLength:P.maximumLabelLength,pattern:processLabelPattern});
 field('PipeMedia','pointKey',{maxLength:200,pattern:'^(?:|'+iotPointPattern+')'});
 field('PipeMedia','position',{minimum:0,maximum:100});
 field('PipeMedia','rotation',{minimum:-360,maximum:360});
 field('PipeMedia','staleAfterSeconds',{type:'integer',minimum:1,maximum:86400});
 for(const key of ['temperature','normal','warm','hot']) field('PipeMedia',key,{minimum:-273.15,maximum:100000});
 for(const key of ['lowColor','normalColor','warmColor','hotColor','missingColor','defaultColor']) field('PipeMedia',key,{pattern:FLUID_COLOR_PATTERN});
 field('PipeProps','flowColor',{pattern:FLUID_COLOR_PATTERN});
 field('PipeProps','cornerRadius',{minimum:1,maximum:512});
 field('PipeProps','width',{minimum:P.minimumWidth,maximum:P.maximumWidth});
 field('PipeProps','waypoints',{maxItems:P.maximumWaypoints});
 for(const type of ['PipePoint','PipeEndpoint'])for(const key of ['x','y'])field(type,key,{minimum:0,maximum:P.maximumCoordinate});
 field('PipeEndpoint','nodeId',{minLength:1,maxLength:P.maximumNodeIdLength});
 definitions.CanvasNode.allOf.push({if:{required:['type'],properties:{type:{const:'process-pipe'}}},then:{
   properties:{resourceRefs:{maxItems:0},dataBindingRefs:{maxItems:0},interaction:{properties:{clickActions:{maxItems:0}}}},
 }});
 write('process-control-limits.json',{...P,maximumPointKeyLength:IOT_BINDING_LIMITS.maxPointKeyLength,maximumPoints:IOT_BINDING_LIMITS.maxPointCount});
 field('StandaloneScenePatch','decorations',{maxItems:D.maximumDecorations});
 field('StandaloneScenePatch','roomAlarms',{maxItems:A.maximumRules});
 for(const type of ['SceneDecoration','RoomAlarmRule']) {
   field(type,'id',{pattern:idPattern,maxLength:120});
   field(type,'label',{minLength:1,maxLength:80,pattern:printable});
   field(type,'color',{pattern:FLUID_COLOR_PATTERN});
 }
 field('SceneDecoration','accentColor',{pattern:FLUID_COLOR_PATTERN});
 field('SceneDecoration','seed',{type:'integer',minimum:0,maximum:4294967295});
 const decoration=definitions.SceneDecoration.properties;
 for(const [key,min,max] of [['position',-D.maximumCoordinate,D.maximumCoordinate],['rotation',-D.maximumRotation,D.maximumRotation],['scale',D.minimumScale,D.maximumScale]]) {
   decoration.transform.properties[key].items.forEach(item=>Object.assign(item,{minimum:min,maximum:max}));
 }
 const river=(decoration.river.anyOf?.find(entry=>entry.type==='object')??decoration.river).properties;
 Object.assign(river.points,{minItems:D.minimumRiverPoints,maxItems:D.maximumRiverPoints});
 river.points.items.items.forEach(item=>Object.assign(item,{minimum:-D.maximumCoordinate,maximum:D.maximumCoordinate}));
 Object.assign(river.width,{minimum:D.minimumRiverWidth,maximum:D.maximumRiverWidth});
 Object.assign(river.speed,{minimum:0,maximum:D.maximumRiverSpeed});
 Object.assign(river.opacity,{minimum:D.minimumRiverOpacity,maximum:1});
 definitions.SceneDecoration.allOf=[{if:{properties:{kind:{const:'river'}}},then:{required:['river']},else:{not:{required:['river']}}}];
 for(const key of ['projectId','assetId','metricKey']) Object.assign(definitions.RoomAlarmRule.properties.source.properties[key],{pattern:idPattern,maxLength:120});
 for(const key of ['instanceId','modelAssetId']) Object.assign(definitions.RoomAlarmRule.properties.target.properties[key],{pattern:idPattern,maxLength:120});
 Object.assign(definitions.RoomAlarmRule.properties.target.properties.nodeName,{minLength:1,maxLength:A.maximumNodeNameLength,pattern:printable});
 const condition=definitions.RoomAlarmRule.properties.condition;
 condition.properties.value.anyOf.forEach(item=>{
   if(item.type==='number')Object.assign(item,{minimum:-A.maximumNumericValue,maximum:A.maximumNumericValue});
   if(item.type==='string')Object.assign(item,{maxLength:A.maximumStringValueLength});
 });
 condition.allOf=[{if:{properties:{operator:{enum:['gt','gte','lt','lte']}}},then:{properties:{value:{type:'number'}}}}];
 const {STATIC_MAP_LIMITS:M}=require(join(temp,'shared/static-map.js'));
 for(const type of ['StaticMapDefinition','StaticMapFeature']) {
   field(type,'id',{pattern:idPattern,maxLength:M.maximumIdLength});
   field(type,'label',{minLength:1,maxLength:M.maximumLabelLength,pattern:printable});
 }
 field('StaticMapDefinition','features',{minItems:1,maxItems:M.maximumFeatures});
 field('StaticMapDefinition','width',{minimum:M.minimumWidth,maximum:M.maximumWidth});
 field('StaticMapDefinition','outlineColor',{pattern:FLUID_COLOR_PATTERN});
 field('StaticMapFeature','height',{minimum:0,maximum:M.maximumHeight});
 field('StaticMapFeature','color',{pattern:FLUID_COLOR_PATTERN});
 field('StaticMapFeature','polygons',{minItems:1,maxItems:M.maximumPolygonsPerFeature});
 field('StaticMapPolygon','outer',{minItems:M.minimumRingPoints,maxItems:M.maximumRingPoints});
 field('StaticMapPolygon','holes',{maxItems:M.maximumHolesPerPolygon});
 Object.assign(definitions.StaticMapPolygon.properties.holes.items,{minItems:M.minimumRingPoints,maxItems:M.maximumRingPoints});
 definitions.MapPoint.items.forEach(item=>Object.assign(item,{minimum:-M.maximumCoordinate,maximum:M.maximumCoordinate}));
 const mapTransform=definitions.StaticMapDefinition.properties.transform;
 for(const [key,min,max] of [['position',-M.maximumCoordinate,M.maximumCoordinate],['rotation',-M.maximumRotation,M.maximumRotation]]) {
   mapTransform.properties[key].items.forEach(item=>Object.assign(item,{minimum:min,maximum:max}));
 }
 mapTransform.properties.scale.items.forEach(item=>Object.assign(item,{exclusiveMinimum:M.minimumScale,maximum:M.maximumScale}));
 constrain(definitions.StandaloneScenePatch.properties.fluids,{maxItems:FLUID_LIMITS.maximumFluids});
 for(const [field,limits] of Object.entries({
   id:{pattern:FLUID_ID_PATTERN},label:{minLength:1,maxLength:FLUID_LIMITS.maximumLabelLength,pattern:FLUID_LABEL_PATTERN},
   color:{pattern:FLUID_COLOR_PATTERN},points:{minItems:FLUID_LIMITS.minimumPoints,maxItems:FLUID_LIMITS.maximumPoints},
   radius:{minimum:FLUID_LIMITS.minimumRadius,maximum:FLUID_LIMITS.maximumRadius},
   speed:{minimum:FLUID_LIMITS.minimumSpeed,maximum:FLUID_LIMITS.maximumSpeed},
   spread:{minimum:FLUID_LIMITS.minimumSpread,maximum:FLUID_LIMITS.maximumSpread},
   opacity:{minimum:FLUID_LIMITS.minimumOpacity,maximum:FLUID_LIMITS.maximumOpacity},
 }))constrain(definitions.FluidDefinition.properties[field],limits);
 definitions.FluidPoint.items.forEach(item=>Object.assign(item,{minimum:-FLUID_LIMITS.maximumCoordinate,maximum:FLUID_LIMITS.maximumCoordinate}));
 field('CanvasNodeInteraction','visibilityGroup',{pattern:idPattern,maxLength:120});
 field('TwinPanelGroupAction','groupId',{pattern:idPattern,maxLength:120});
 constrain(definitions.CanvasNodeInteraction.properties.clickActions,{maxItems:TWIN_ACTION_LIMITS.maximumActions});
 constrain(definitions.StandaloneSceneInstance.properties.clickActions,{maxItems:TWIN_ACTION_LIMITS.maximumActions});
 for(const [name,fields] of Object.entries({TwinMessageAction:{title:{minLength:0,maxLength:TWIN_ACTION_LIMITS.maximumTitleLength,pattern:TWIN_ACTION_TEXT_PATTERN},text:{minLength:1,maxLength:TWIN_ACTION_LIMITS.maximumTextLength,pattern:TWIN_ACTION_TEXT_PATTERN}},TwinSelectAssetAction:{assetId:{pattern:TWIN_ACTION_ASSET_ID_PATTERN}},TwinPanelAction:{nodeId:{pattern:TWIN_ACTION_ID_PATTERN}},TwinFocusModelAction:{projectId:{pattern:TWIN_ACTION_ID_PATTERN},instanceId:{pattern:TWIN_ACTION_ID_PATTERN}},TwinSetTextAction:{nodeId:{pattern:TWIN_ACTION_ID_PATTERN},text:{minLength:0,maxLength:TWIN_ACTION_LIMITS.maximumTextLength,pattern:TWIN_ACTION_TEXT_PATTERN}}}))for(const [field,limits] of Object.entries(fields))constrain(definitions[name].properties[field],limits);
 field('CanvasTheme','introTitle',{maxLength:80,pattern:printable});
 field('StandaloneSceneSettings','awakeningTitle',{maxLength:80,pattern:printable});
 const legacySettings=Object.fromEntries(Object.keys(definitions.StandaloneSceneSettings.properties).filter(key=>key!=='preventBottomView'&&key!=='awakeningTitle').map(key=>[key,normalized[key]]));
 const normalizedSettings=validateStandaloneScenePatch({expectedRevision:0,settings:legacySettings}).settings;
 for(const [key,value] of Object.entries(normalizedSettings))if(!(key in legacySettings))definitions.StandaloneSceneSettings.properties[key].default=value;
 write('configuration.schema.json',{$schema:'http://json-schema.org/draft-07/schema#',definitions});write('sources.json',fingerprints);
 const builtins=createRequire(import.meta.url)(join(temp,'shared/builtin-models.js')).builtinModels;
 write('builtin-models.json',builtins);
 write('builtin-images.json',createRequire(import.meta.url)(join(temp,'shared/builtin-images.js')).builtinImages);
 const source=readFileSync(join(root,'apps/api/src/canvas.ts'),'utf8');
 const minSizes=Object.fromEntries([...source.slice(source.indexOf('const minimumNodeSizes'),source.indexOf('const invalid')).matchAll(/(?:"([\w-]+)"|(\w+)):\s*\{ width: (\d+), height: (\d+) \}/g)].map(m=>[m[1]??m[2],[Number(m[3]),Number(m[4])]]));
 for(const [type,{width,height}] of Object.entries(primitiveMinimumSizes)) minSizes[type]=[width,height];
 for(const [type,{width,height}] of Object.entries(widgetMinimumSizes)) minSizes[type]=[width,height];
 for(const [type,{width,height}] of Object.entries(machineMinimumSizes)) minSizes[type]=[width,height];
 minSizes['card-title']=[120,32];minSizes['vector-icon']=[24,24];write('canvas-minimum-sizes.json',minSizes);
 write('scene-limits.json',createRequire(import.meta.url)(join(temp,'shared/standalone-3d.js')).STANDALONE_3D_LIMITS);
}finally{rmSync(temp,{recursive:true,force:true});}
console.log('Backend contracts '+(process.argv.includes('--check')?'verified':'generated')+'.');
