// Read-only. Pass a selected scene node, never the whole document.
// Can also run against plain node fixtures in Node.js.
async function auditYunke(root, options = {}) {
  if (!root || !root.id || ['DOCUMENT','PAGE'].includes(root.type) || root.removed)
    throw Error('请指定有效的画板或局部节点')
  const issues = [], review = [], exceptions = [], nodes = new Map()
  const stats = {visible:0, skippedBranches:0, instances:0, texts:0, bindings:{}}
  const roles = options.roles || {}
  const ids = options.controls || []
  const allowed = options.exceptions || []
  const expected = options.expected || {}
  const coverage = {specified:0, instances:0, missing:[]}
  const overridden = new Map(), parents = new Map()
  function track(instance) {
    try {
      for (const row of instance.overrides || []) {
        const keys=overridden.get(row.id) || new Set()
        for (const k of row.overriddenFields || []) keys.add(k)
        overridden.set(row.id,keys)
      }
    } catch { record(review,instance,'overrides','无法读取','核对实例覆盖') }
  }
  const fieldId = (v) => v && typeof v.id === 'string' ? v.id : null
  const record = (list, n, field, actual, want) => {
    list.push({id:n.id, name:n.name, field, actual:String(actual), expected:String(want)})
  }
  const check = (n, field, actual, want) => {
    if (typeof want === 'number' && !Number.isFinite(actual)) {
      record(review,n,field,actual,want)
    } else if (typeof want === 'number' ? Math.abs(actual-want)>0.1 : actual!==want) {
      record(issues,n,field,actual,want)
    }
  }
  function binding(n, field, variable, value, style, context) {
    const kind = field.split('.')[0]
    const b = stats.bindings[kind] || (stats.bindings[kind]={direct:0,missing:0,review:0,excepted:0})
    const id = fieldId(variable)
    if (overridden.has(n.id) && overridden.get(n.id).has(kind)) context=''
    if (id) {
      b.direct++
      return
    }
    const exception = allowed.find(e => e.id===n.id && e.field===field &&
      e.value===String(value) && ['缺令牌','指定保留'].includes(e.reason) && e.note && e.note.trim())
    if (exception) {
      b.excepted++
      exceptions.push(exception)
    } else if (style || context || field==='lineHeight' && value==='22px') {
      b.review++
      record(review,n,field,value,style ? '检查样式与覆盖' : context || '确认 22px 样式')
    } else {
      b.missing++
      record(issues,n,field,value,'绑定语义变量或注明例外依据')
    }
  }
  const hex = c => '#' + [c.r,c.g,c.b].map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('').toUpperCase()
  const textColors = new Set(['#333333','#5E5F77','#9999A4','#CDCDCD','#FFFFFF','#00B8C4',
    '#A3A3A3','#F94742','#FF8783','#BA302C','#FBAC06','#2DAF36','#56E5EF','#2B9DA2'])
  function paint(n,key,context) {
    const values=n[key]
    if (values == null) return
    if (!Array.isArray(values)) {
      record(review,n,key,'混合','逐段检查')
      return
    }
    const style=n[{fills:'fillStyleId',strokes:'strokeStyleId',effects:'effectStyleId'}[key]]
    values.forEach((p,i) => {
      if (p.visible===false || p.opacity===0 || (key==='strokes' && n.strokeWeight===0)) return
      const field=key+'.'+i, shadow=['DROP_SHADOW','INNER_SHADOW'].includes(p.type)
      if (p.type!=='SOLID' && !shadow) {
        if (p.type!=='IMAGE' && p.type!=='VIDEO') record(review,n,field,p.type,'检查效果或渐变色标')
        return
      }
      if (!p.color) return record(review,n,field,'未知颜色','读取颜色')
      const color=hex(p.color)
      const alpha=(p.opacity==null?1:p.opacity)*(p.color.a==null?1:p.color.a)
      const v=p.boundVariables && p.boundVariables.color
      binding(n,field,v,color+'@'+Math.round(alpha*100)+'%',style,context)
      if (n.type==='TEXT' && key==='fills' && !textColors.has(color)) {
        const native=pageNumbers.has(n.id) && fieldId(v)==='VariableID:464:8527' && /^\d+$/.test(n.characters)
        if (color==='#04CBD8' && native) return
        record(context || style ? review : issues,n,field+'.textColor',color,'核实文字角色与状态')
      }
    })
  }
  const pageNumbers=new Set(options.pageNumbers || [])
  function inspect(n, base) {
    if (n.visible===false || n.opacity===0) {stats.skippedBranches++;return}
    nodes.set(n.id,n)
    stats.visible++
    const inst=n.type==='INSTANCE'
    if (inst) {stats.instances++;track(n)}
    const owner=base || (inst?n:null)
    const context=owner?'核对实例继承或覆盖 '+owner.id:''
    for (const key of ['fills','strokes','effects']) paint(n,key,context)
    const corners=typeof n.cornerRadius==='number' ? ['cornerRadius'] :
      ['topLeftRadius','topRightRadius','bottomLeftRadius','bottomRightRadius']
    for (const prop of corners) {
      const r=n[prop]
      if (typeof r==='number' && ![0,4,8,32].includes(r) && Math.abs(2*r-Math.min(n.width,n.height))>0.1)
        record(context?review:issues,n,prop,r,'检查圆角角色')
    }
    if (n.type==='TEXT') {
      stats.texts++
      const b=n.boundVariables || {}, size=n.fontSize, line=n.lineHeight
      if (typeof size==='number') {
        binding(n,'fontSize',b.fontSize,size,n.textStyleId,context)
        if (![12,14,16,18,30].includes(size)) record(context?review:issues,n,'fontSize.range',size,'核实字号')
      } else record(review,n,'fontSize','混合','逐段核对')
      if (line && line.unit==='PIXELS') {
        binding(n,'lineHeight',b.lineHeight,line.value+'px',n.textStyleId,context)
        if (typeof size==='number' && !['12/18','14/20','14/22','16/24','18/28','30/46'].includes(size+'/'+line.value))
          record(context?review:issues,n,'typePair',size+'/'+line.value,'核实字号与行高')
        if (line.value===22 && fieldId(b.lineHeight)==='VariableID:259:9651')
          record(issues,n,'lineHeight.id','20px 变量','保留 22px 样式')
      } else record(review,n,'lineHeight',line && line.unit || '混合','核实实际行高')
    }
    if (n.children) for (const child of n.children) {parents.set(child,n);inspect(child,owner)}
  }
  let ancestor=null
  for (let a=root.parent;a && a.type!=='PAGE' && a.type!=='DOCUMENT';a=a.parent) {
    if (a.visible===false || a.opacity===0) throw Error('目标父级不可见')
    if (a.type==='INSTANCE') {ancestor=a;track(a)}
  }
  inspect(root,ancestor)
  if (!nodes.size) throw Error('目标不可见')
  function byId(id,label) {
    const node=nodes.get(id)
    if (!node) record(review,root,label,id || '未指定','提供范围内可见节点')
    return node
  }
  for (const id of new Set(ids)) {
    coverage.specified++
    const n=byId(id,'controls')
    if (n && n.type==='INSTANCE') coverage.instances++
    else {
      coverage.missing.push(id)
      if (n) record(issues,n,'type',n.type,'INSTANCE')
    }
  }
  if (!coverage.specified) record(review,root,'controls','未提供清单','手动确认应复用的控件')
  for (const [id,fields] of Object.entries(expected)) {
    const n=byId(id,'expected')
    if (!n) continue
    for (const [prop,want] of Object.entries(fields)) {
      let actual=n
      for (const k of prop.split('.')) actual=actual==null?undefined:actual[k]
      check(n,prop,actual,want)
    }
  }
  function pos(n,i) {
    if (n.absoluteTransform && root.absoluteTransform)
      return n.absoluteTransform[i][2]-root.absoluteTransform[i][2]
    let sum=0
    while (n && n!==root) {
      sum+=i?n.y:n.x
      n=parents.get(n)
    }
    return n===root ? sum : NaN
  }
  const x=n=>pos(n,0), y=n=>pos(n,1)
  function box(role,left,top,w,h) {
    const n=byId(roles[role],role)
    if (!n) return
    for (const [k,v,t] of [['left',x(n),left],['top',y(n),top],['width',n.width,w],['height',n.height,h]])
      if (t!=null) check(n,role+'.'+k,v,t)
  }
  if (options.shell) {
    check(root,'width',root.width,1440)
    if (options.shell==='short') check(root,'height',root.height,900)
    else if (options.shell!=='long') throw Error('shell 需为 short 或 long')
    else if (root.height<900) record(issues,root,'height',root.height,'至少 900')
    box('nav',0,0,232,root.height)
    box('bar',232,0,1208,64)
    box('tabs',232,64,1208,42)
    if (roles.tab) box('tab',240,72,null,32)
    if (options.shell==='short') box('card',240,106,1192,786)
  }
  if (options.table) {
    const t=options.table
    if (!['single','multi'].includes(t.kind) || !Number.isInteger(t.rows) || t.rows<0)
      throw Error('请指定表格类型及非负整数行数')
    const grid=byId(t.grid,'grid'), head=byId(t.header,'header')
    const multi=t.kind==='multi', hh=multi?42:44, step=multi?81:41
    if (head) check(head,'header.height',head.height,hh)
    if (grid) {
      check(grid,'grid.height',grid.height,hh+step*t.rows)
      if (head) check(head,'header.offset',y(head)-y(grid),0)
      if (t.pagination) {
        const p=byId(t.pagination,'pagination')
        if (p) {
          check(p,'pagination.height',p.height,32)
          check(p,'pagination.gap',y(p)-y(grid)-grid.height,12)
          if (roles.card) {
            const c=byId(roles.card,'card')
            if (c) {
              const bottom=y(c)+c.height-y(p)-p.height
              if (!Number.isFinite(bottom)) record(review,c,'bottom','无坐标','核实底部留白')
              else if (bottom<15.9) record(issues,c,'bottom',bottom,'至少 16')
            }
          }
        }
      }
    }
  }
  const group = list => {
    const byField={}
    for (const item of list) byField[item.field]=(byField[item.field] || 0)+1
    return byField
  }
  const summary={issues:group(issues),review:group(review)}
  return {root:root.id,stats,coverage,summary,issues,review,exceptions,
    status:issues.length?'发现偏差':review.length?'待核实':'已检项目未见偏差'}
}
if (typeof module !== 'undefined' && module.exports) module.exports = auditYunke
