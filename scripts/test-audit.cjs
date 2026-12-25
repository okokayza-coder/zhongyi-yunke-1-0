
const assert=require('node:assert/strict')
const auditYunke=require('./audit.js')
const {auditDeliveryScope}=auditYunke

function node(id,type,x,y,width,height,extra={}) {
  return {id,name:id,type,x,y,width,height,children:[],absoluteBoundingBox:{x,y,width,height},...extra}
}
function filter(id,x,y,extra={}) {
  const p={type:'SOLID',color:{r:1,g:1,b:1},boundVariables:{color:{id:'VariableID:1:1'}}}
  return node(id,'FRAME',x,y,100,32,{name:'筛选项',fillGeometry:[{data:'M 0 0 L 100 0 L 100 32 L 0 32 Z'}],strokeGeometry:[{data:'M 0 0 L 100 0 L 100 32 L 0 32 Z'}],strokes:[p],strokeWeight:1,...extra})
}
function setup({padding=0,gap=8,sizing='HUG',extraFields=[],missing=false,total,expanded=false,badOutline=false,actions=true}={}) {
  const fields=[filter('f1',0,0),filter('f2',108,0,badOutline?{fillGeometry:[{data:'M 0 0 L 95 0 L 95 32 L 0 32 Z'}]}:{}),...extraFields]
  const sourcePage={id:'0:1',type:'PAGE'}
  const main={id:'189:10001',type:'COMPONENT',remote:false,parent:sourcePage,key:'sample'}
  const btn=node('btn','INSTANCE',0,0,60,32,{absoluteBoundingBox:{x:208+gap,y:0,width:60,height:32},getMainComponentAsync:async()=>main})
  if(missing) delete btn.absoluteBoundingBox
  const group=node('group','FRAME',208+gap-padding,0,60+padding,32,{layoutMode:'HORIZONTAL',paddingLeft:padding,layoutSizingHorizontal:sizing,children:[btn]})
  const area=node('area','FRAME',0,0,400,expanded?72:32,{name:'筛选区',children:[...fields,...(actions?[group]:[])]})
  const root=node('root','FRAME',0,0,1440,900,{children:[area]})
  const spec={id:'area',fields:fields.map(f=>f.id),total:total??fields.length,expanded,
    actions:actions?{group:'group',first:'btn'}:false}
  const options={filters:[spec],controls:actions?['btn']:[],controlSources:actions?{btn:{nodeId:'189:10001',pageId:'0:1'}}:{},requireControlSources:true}
  return {root,options,btn,main}
}
async function check(opts) {
  const {root,options}=setup(opts)
  const report=await auditYunke(root,options)
  return {report,action:report.stats.filters[0].actions}
}
(async()=>{
  const ok=await check()
  assert.equal(ok.action.status,'passed');assert.equal(ok.action.gap,8)
  assert.equal(ok.report.coverage.sources.matched,1)
  assert.equal(ok.report.stats.filters[0].geometry.measured,2)
  const doubled=await check({padding:8,gap:16})
  for(const key of ['filters.actionsGap','filters.actionsPaddingLeft'])
    assert(doubled.report.issues.some(x=>x.field===key),key)
  assert.equal(doubled.action.status,'failed')
  const fixed=await check({sizing:'FIXED'})
  assert.equal(fixed.action.status,'failed')
  assert(fixed.report.issues.some(x=>x.field==='filters.actionsSizing'))
  const extra=await check({extraFields:[filter('hidden',400,0,{visible:false}),filter('second',500,40)],expanded:true})
  assert.equal(extra.action.gap,8);assert.equal(extra.action.status,'passed')
  const missing=await check({missing:true})
  assert.equal(missing.action.status,'pending')
  assert(missing.report.review.some(x=>x.field==='filters.actionsGap'))
  const noActions=await check({actions:false})
  assert.equal(noActions.action.status,'not_applicable')
  const bad=await check({badOutline:true})
  assert(bad.report.issues.some(x=>x.field==='filters.fillBounds'))
  assert.equal(bad.action.status,'pending')
  const count=await check({total:5})
  assert(count.report.issues.some(x=>x.field==='filters.visible'))
  let fixture=setup();fixture.main.id='wrong'
  let r=await auditYunke(fixture.root,fixture.options)
  assert.equal(r.coverage.sources.mismatched,1)
  fixture=setup();fixture.btn.getMainComponentAsync=async()=>null
  r=await auditYunke(fixture.root,fixture.options)
  assert.equal(r.coverage.sources.pending,1)
  fixture=setup();delete fixture.options.controlSources.btn
  r=await auditYunke(fixture.root,fixture.options)
  assert.equal(r.coverage.sources.pending,1)
  const scope={beforeIds:['existing'],expectedAddedIds:['target'],expectedNewCount:1}
  assert.equal(auditDeliveryScope(['existing','target'],scope).status,'passed')
  assert.equal(auditDeliveryScope(['existing','target','extra'],scope).status,'failed')
  assert.equal(auditDeliveryScope(['target'],scope).status,'failed')
  assert.equal(auditDeliveryScope(['existing'],scope).status,'failed')
  console.log('PASS: action spacing / sizing / geometry / hidden + second-row / filter count / source variant / delivery scope')
})().catch(e=>{console.error(e);process.exitCode=1})
