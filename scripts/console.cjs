// Local index lookup and read-only figma_execute argument builder. No network calls.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const catalog = require('../assets/components.json')

function lookup(query, properties) {
  if (!query) throw Error('指定组件名称、组件集 ID 或变体 ID')
  const matches = []
  for (const set of [...catalog.sets,...catalog.standalone]) {
    for (const node of set.variants || [set]) {
      if (![set.name,set.nodeId,node.nodeId].includes(query)) continue
      const attrs = set.variants ? node.name.split(/,\s*/) : []
      if (properties.every(p=>attrs.includes(p))) matches.push({
        section:set.section, name:set.name, setId:set.variants ? set.nodeId : undefined,
        nodeId:node.nodeId, variant:set.variants ? node.name : undefined,
        width:node.width, height:node.height
      })
    }
  }
  return {source:catalog.source, count:matches.length, matches}
}

function auditArgs({fileKey, pageId, nodeId, options={}, scope=null}) {
  if (typeof fileKey !== 'string' || !/^[a-zA-Z0-9]+$/.test(fileKey)) throw Error('需要目标文件 key')
  if (![pageId,nodeId].every(id=>typeof id==='string' && /^(I?\d+:\d+)(;\d+:\d+)*$/.test(id)))
    throw Error('需要 pageId 和 nodeId，使用冒号格式')
  if (!options || typeof options!=='object' || Array.isArray(options)) throw Error('options 应为 JSON 对象')
  const audit = fs.readFileSync(path.join(__dirname,'audit.js'),'utf8').split('\nif (typeof module')[0]
  const input = JSON.stringify(JSON.stringify({fileKey,pageId,nodeId,options,scope}))
  const code = audit + `
const req = JSON.parse(${input})
if (!figma.fileKey || figma.fileKey !== req.fileKey) throw Error('无法确认目标文件')
const page = await figma.getNodeByIdAsync(req.pageId)
if (!page || page.type !== 'PAGE') throw Error('找不到目标页')
await page.loadAsync()
const root = await figma.getNodeByIdAsync(req.nodeId)
let owner = root
while (owner && owner.type !== 'PAGE') owner = owner.parent
if (!owner || owner.id !== page.id) throw Error('节点不在目标页')
const r = await auditYunke(root, req.options)
const scope = req.scope == null ? null : auditDeliveryScope(page.children.map(n=>n.id), req.scope)
return {fileKey:req.fileKey, pageId:page.id, root:r.root, name:root.name,
  status:scope?.status==='failed'?'发现偏差':r.status, scope, summary:r.summary, stats:r.stats, coverage:r.coverage,
  counts:{issues:r.issues.length,review:r.review.length,exceptions:r.exceptions.length},
  issues:r.issues.slice(0,12), review:r.review.slice(0,12), exceptions:r.exceptions.slice(0,12)}
`
  return {fileKey,code,timeout:20000}
}

if (require.main===module) {
  const [command,query,...filters] = process.argv.slice(2)
  try {
    if (command==='lookup') console.log(JSON.stringify(lookup(query,filters),null,2))
    else if (command==='audit') console.log(JSON.stringify(auditArgs(JSON.parse(fs.readFileSync(0,'utf8')))))
    else throw Error('用法：node scripts/console.cjs lookup 名称或ID [属性=值 ...] 或 audit < request.json')
  } catch (error) { console.error(error.message); process.exitCode=1 }
}
module.exports={lookup,auditArgs}
