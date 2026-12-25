// Read-only. Pass a selected scene node, never the whole document.
// Can also run against plain node fixtures in Node.js.
async function auditYunke(root, options = {}) {
  if (!root || !root.id || ['DOCUMENT','PAGE'].includes(root.type) || root.removed)
    throw Error('请指定有效的画板或局部节点')
  const issues = [], review = [], exceptions = [], nodes = new Map()
  const stats = {visible:0, skippedBranches:0, instances:0, texts:0, businessTabs:0, filters:[], bindings:{}}
  const tabRows = new Set(options.businessTabs || [])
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
  // Text bindings may be arrays of aliases. Mixed ranges require a separate review.
  const fieldId = v => {
    if (!Array.isArray(v)) return v && typeof v.id==='string' ? v.id : null
    const first=fieldId(v[0])
    return first && v.every(a=>fieldId(a)===first) ? first : null
  }
  function accountName(n) {
    if (roles.accountName) return n.id===roles.accountName
    const owner=parents.get(n)
    if (owner?.name!=='当前用户') return false
    for (let p=parents.get(owner);p;p=parents.get(p)) {
      if (roles.bar ? p.id===roles.bar : /^(顶部导航|顶栏)$/.test(p.name)) return true
    }
    return false
  }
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
    if (Array.isArray(variable) && variable.length && !id) {
      b.review++
      record(review,n,field,value,'逐段核对混合变量')
      return
    }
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
  // V2.2 draws the baseline inside the 30px business tab row, behind the active tab.
  function tabShadow(p) {
    return p.type==='INNER_SHADOW' && p.visible!==false && p.radius===0 && !p.spread &&
      p.offset?.x===0 && p.offset.y===-1 && p.color && hex(p.color)==='#000000' &&
      Math.abs(p.color.a-23/255)<0.002 && (!p.blendMode || p.blendMode==='NORMAL')
  }
  function isTabRow(n) {
    return tabRows.has(n.id) || (['FRAME','INSTANCE','COMPONENT'].includes(n.type) &&
      n.height===30 && /^(业务页签|业务\s*tab|tab)$/i.test(n.name))
  }
  function checkDivider(row) {
    stats.businessTabs++
    check(row,'businessTabs.height',row.height,30)
    const gray = paints => Array.isArray(paints) && paints.some(p=>p.type==='SOLID' &&
      p.visible!==false && p.opacity!==0 && p.color && hex(p.color)==='#E8E8E8')
    let count=0
    function scan(n) {
      if (!nodes.has(n.id) || Math.abs(x(n)-x(row))>0.1 || Math.abs(n.width-row.width)>0.1 ||
          Math.abs(y(n)+n.height-y(row)-row.height)>0.1) return
      if (n.height===1 && gray(n.fills)) count++
      if (n.height!==row.height) return
      if (Array.isArray(n.effects)) count+=n.effects.filter(tabShadow).length
      if ((n.strokeBottomWeight ?? n.strokeWeight)===1 && gray(n.strokes)) count++
      for (const child of n.children || []) scan(child)
    }
    scan(row)
    if (count!==1) record(issues,row,'businessTabs.divider',count,'1 条通栏 1px 灰线，检查缺失或叠加')
  }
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
      if (key==='effects' && isTabRow(n) && tabShadow(p) && !v) {
        exceptions.push({id:n.id,field,value:color+'@9%',reason:'缺令牌',note:'V2.2 基础 Tab 原生底线效果'})
        const b=stats.bindings.effects || (stats.bindings.effects={direct:0,missing:0,review:0,excepted:0})
        b.excepted++
        return
      }
      binding(n,field,v,color+'@'+Math.round(alpha*100)+'%',style,context)
      if (n.type==='TEXT' && key==='fills' && accountName(n)) {
        check(n,'topbar.accountColor',color,'#515A6E')
      } else if (n.type==='TEXT' && key==='fills' && !textColors.has(color)) {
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

  // Verify exact source variants when supplied. A matching name or INSTANCE type alone is not proof.
  coverage.sources={specified:0,matched:0,pending:0,mismatched:0}
  const sourceSpecs=options.controlSources || {}
  for (const id of new Set([...ids,...Object.keys(sourceSpecs)])) {
    const spec=sourceSpecs[id], n=nodes.get(id)
    if (!spec) {
      if (options.requireControlSources) {
        coverage.sources.pending++
        record(review,n || root,'controls.source',id,'提供预先核实的源组件变体 ID 或发布 key')
      }
      continue
    }
    coverage.sources.specified++
    if (!n || n.type!=='INSTANCE') {
      coverage.sources.mismatched++
      record(issues,n || root,'controls.source',id,'范围内可见 INSTANCE')
      continue
    }
    if (!spec.key && !(spec.nodeId && spec.pageId)) {
      coverage.sources.pending++
      record(review,n,'controls.sourceSpec','来源清单不完整','同文件 nodeId + pageId，跨文件 key')
      continue
    }
    let main
    try {main=await n.getMainComponentAsync()} catch {}
    if (!main) {
      coverage.sources.pending++
      record(review,n,'controls.source','无法读取主组件','核对真实主组件与变体')
      continue
    }
    let owner=main
    while (owner && owner.type!=='PAGE') owner=owner.parent
    const matches=spec.key ? main.key===spec.key :
      main.id===spec.nodeId && main.remote===false && owner?.id===spec.pageId
    if (!matches) {
      if (spec.key ? !main.key : main.remote==null || !owner) {
        coverage.sources.pending++
        record(review,n,'controls.source','来源属性不可读','现场核实主组件')
      } else {
        coverage.sources.mismatched++
        record(issues,n,'controls.source',spec.key?main.key:main.id+' @ '+owner?.id,
          spec.key || spec.nodeId+' @ '+spec.pageId)
      }
    } else coverage.sources.matched++
  }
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
  if (roles.accountName) byId(roles.accountName,'topbar.accountName')
  for (const n of nodes.values()) if (n.type==='TEXT' && accountName(n))
    check(n,'topbar.accountSize',n.fontSize,14)
  for (const id of tabRows) byId(id,'businessTabs')
  for (const n of nodes.values()) if (isTabRow(n)) checkDivider(n)
  // Only visit list filter regions. Count each input once, including a date range.
  const filterAreas = new Map((options.filters || []).map(f=>[f.id,f]))
  for (const n of nodes.values()) {
    if (['FRAME','INSTANCE'].includes(n.type) && /^(?:.*筛选区|培训筛选)$/.test(n.name) && !filterAreas.has(n.id))
      filterAreas.set(n.id,{id:n.id})
  }
  // Standard axis-aligned Figma input outlines. Do not infer them from layout width.
  function pathBounds(paths) {
    if (!Array.isArray(paths) || !paths.length) return null
    const xs=[], ys=[]
    for (const path of paths) {
      const d=path.data
      if (!d || /[^MLCQZ0-9eE+.,\s-]/.test(d)) return null
      const points=d.match(/[-+]?(?:\d*\.)?\d+(?:[Ee][-+]?\d+)?/g)
      if (!points || points.length%2 || points.length<6) return null
      for (let i=0;i<points.length;i+=2) {
        xs.push(+points[i])
        ys.push(+points[i+1])
      }
    }
    const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
    return b.every(Number.isFinite) ? b : null
  }
  function fieldOutline(n,counts) {
    let fill,stroke
    try {
      fill=pathBounds(n.fillGeometry)
      if (Array.isArray(n.strokes) && n.strokes.some(p=>p.visible!==false && p.opacity!==0) && n.strokeWeight!==0)
        stroke=pathBounds(n.strokeGeometry)
    } catch { /* Unreadable geometry requires inspection in the editor. */ }
    const known=fill && stroke && !n.rotation && typeof n.strokeWeight==='number'
    if (!known) {
      counts.pending++
      record(review,n,'filters.geometry','边框路径不完整或结构特殊','查看实际描边层及桌面端截图')
    } else counts.measured++
    const edges=[0,0,n.width,n.height]
    if (fill && !n.rotation && fill.some((v,i)=>Math.abs(v-edges[i])>.1))
      record(issues,n,'filters.fillBounds',fill.join(','),edges.join(','))
    // Figma can expose the expanded stroke envelope even for an inside stroke.
    if (stroke && !n.rotation && typeof n.strokeWeight==='number') {
      const w=n.strokeWeight
      const matches=[0,w/2,w].some(pad=>stroke.every((v,i)=>Math.abs(v-edges[i]-(i<2?-pad:pad))<.1))
      if (!matches) record(issues,n,'filters.strokeBounds',stroke.join(','),'描边与控件四边一致，计入描边宽度')
    }
    if (n.rotation) return
    const bounds=fill || edges
    const within=(child,wrap)=>{
      if (!nodes.has(child.id)) return
      const a=child.absoluteBoundingBox, b=n.absoluteBoundingBox
      const l=a && b ? a.x-b.x : x(child)-x(n)
      const t=a && b ? a.y-b.y : y(child)-y(n)
      const right=l+(a?.width??child.width), bottom=t+(a?.height??child.height)
      if (![l,t,right,bottom].every(Number.isFinite)) {
        record(review,child,'filters.contentBounds','坐标不可读','检查框内图标和文字')
        return
      }
      if (l<bounds[0]-.1 || t<bounds[1]-.1 || right>bounds[2]+.1 || bottom>bounds[3]+.1)
        record(issues,child,'filters.contentBounds',[l,t,right,bottom].join(','),n.name+' 的可见框内 '+bounds.join(','))
      if (wrap && child.type==='FRAME') for (const c of child.children || []) within(c,false)
    }
    for (const child of n.children || []) within(child,true)
  }
  async function checkFilters(area, spec) {
    const fields=[], buttons=[], specified=spec.fields && new Set(spec.fields)
    const fieldName=/^(筛选项(?:\s*\/.*)?|输入框|搜索框|搜索输入框|基础选择器|日期范围|日期选择器|级联选择|树形选择器|复合输入框|数字输入框|数值范围输入框)$/
    async function scan(n) {
      if (n.type==='TEXT') {
        if (nodes.has(n.id) && /^(展开|收起)$/.test(n.characters.trim())) buttons.push(n)
        return
      }
      let field=specified ? specified.has(n.id) : fieldName.test(n.name)
      if (!specified && !field && n.type==='INSTANCE' && n.getMainComponentAsync) {
        const main=await n.getMainComponentAsync().catch(()=>null)
        const owner=main?.parent
        if (main) field=fieldName.test(owner?.type==='COMPONENT_SET'?owner.name:main.name)
      }
      if (field) {fields.push(n);return}
      for (const child of n.children || []) await scan(child)
    }
    for (const child of area.children || []) await scan(child)
    const visible=fields.filter(n=>nodes.has(n.id))
    const rows=new Map(), geometry={measured:0,pending:0}
    for (const n of visible) {
      fieldOutline(n,geometry)
      const top=Math.round(y(n)-y(area))
      rows.set(top,(rows.get(top)||0)+1)
      check(n,'filters.height',n.height,32)
    }
    const tops=[...rows.keys()].sort((a,b)=>a-b)
    const counts=tops.map(top=>rows.get(top))
    if (spec.actions) {
      const group=byId(spec.actions,'filters.actions')
      if (group) {
        check(group,'filters.actionsLeft',group.paddingLeft,0)
        check(group,'filters.actionsWidth',group.layoutSizingHorizontal,'HUG')
        const first=byId(spec.firstAction,'filters.firstAction')
        const firstRow=visible.filter(n=>Math.round(y(n)-y(area))===tops[0])
        if (first && firstRow.length) {
          const right=Math.max(...firstRow.map(n=>x(n)+n.width))
          check(first,'filters.actionGap',x(first)-right,8)
        }
      }
    }
    for (let i=1;i<tops.length;i++) check(area,'filters.rowGap',tops[i]-tops[i-1]-32,8)
    const label=buttons.map(t=>t.characters.trim()).join('、')
    const total=spec.total ?? specified?.size ?? fields.length
    const expanded=spec.expanded ?? (label==='收起')
    stats.filters.push({id:area.id,total,visible:visible.length,rows:counts,label,geometry})
    if (!visible.length || (specified && specified.size!==fields.length))
      record(review,area,'filters.fields',fields.length,'核对筛选项节点与需求清单')
    const limit=spec.limit ?? 4
    if (!Number.isInteger(limit) || limit<1 || limit>4) throw Error('筛选首行容量应为 1 至 4')
    if (counts.some(k=>k>limit) || (!expanded && counts.length>1))
      record(issues,area,'filters.rows',counts.join('+'),'默认仅一行，每行最多 '+limit+' 项')
    if (total>limit || spec.total!=null || specified || fields.length>visible.length) {
      check(area,'filters.visible',visible.length,expanded?total:Math.min(total,limit))
      check(area,'filters.toggle',label,total>limit?(expanded?'收起':'展开'):'')
    } else if (label) {
      record(review,area,'filters.total',total,'传入含收起项的条件总数，核对展开按钮')
    }

    // Measure the rendered first-row gap; parent gap alone can hide doubled padding.
    const actionStats={status:'pending',group:null,first:null,gap:null,paddingLeft:null,sizing:null}
    stats.filters[stats.filters.length-1].actions=actionStats
    const beginIssues=issues.length, beginReview=review.length
    if (spec.actions===false) {
      actionStats.status='not_applicable'
    } else if (!spec.actions || !spec.actions.group || !spec.actions.first) {
      record(review,area,'filters.actions','未提供操作组及首个按钮','传入 actions: {group, first}；无操作组时传 false')
    } else {
      const group=byId(spec.actions.group,'filters.actionGroup')
      const first=byId(spec.actions.first,'filters.firstAction')
      actionStats.group=group?.id || null
      actionStats.first=first?.id || null
      if (group && first) {
        let inside=false
        for (let p=group;p;p=parents.get(p)) if (p===area) {inside=true;break}
        if (!inside || parents.get(first)!==group) {
          record(issues,group,'filters.actionsHierarchy',first.id,'首个实际操作按钮为筛选区操作组的直接子节点')
        } else {
          actionStats.paddingLeft=group.paddingLeft ?? null
          if (group.layoutMode==null) record(review,group,'filters.actionsLayout','不可读','横向自动布局')
          else check(group,'filters.actionsLayout',group.layoutMode,'HORIZONTAL')
          check(group,'filters.actionsPaddingLeft',group.paddingLeft,0)
          const sizing=group.layoutSizingHorizontal ??
            (group.layoutMode==='HORIZONTAL' && group.primaryAxisSizingMode==='AUTO'?'HUG':
              group.layoutMode==='HORIZONTAL' && group.primaryAxisSizingMode==='FIXED'?'FIXED':null)
          actionStats.sizing=sizing
          if (sizing==null) record(review,group,'filters.actionsSizing','不可读','HUG')
          else check(group,'filters.actionsSizing',sizing,'HUG')
          const bbox=n=>{
            const b=n.absoluteBoundingBox
            return b && [b.x,b.y,b.width,b.height].every(Number.isFinite) &&
              b.width>0 && b.height>0 && !n.rotation ? b : null
          }
          const measured=visible.map(n=>({n,b:bbox(n)}))
          const actionBox=bbox(first)
          if (!measured.length || measured.some(v=>!v.b) || !actionBox) {
            record(review,group,'filters.actionsGap','坐标或可见首行缺失','用实际可见边界核对 8px')
          } else {
            const top=Math.min(...measured.map(v=>v.b.y))
            const firstRow=measured.filter(v=>Math.abs(v.b.y-top)<=.1)
            const rightmost=firstRow.reduce((a,b)=>a.b.x+a.b.width>=b.b.x+b.b.width?a:b)
            let fill
            try {fill=pathBounds(rightmost.n.fillGeometry)} catch {}
            const childBoxes=(group.children || []).filter(n=>nodes.has(n.id)).map(n=>({n,b:bbox(n)}))
            if (childBoxes.some(v=>!v.b)) {
              record(review,group,'filters.firstAction','操作组子节点边界不可读','核对首个实际可见操作')
            } else if (childBoxes.some(v=>v.b.x<actionBox.x-.1)) {
              record(issues,first,'filters.firstAction',first.id,'传入最左侧可见操作按钮')
            }
            if (!fill || Math.abs(fill[2]-rightmost.n.width)>.1 ||
                Math.abs(rightmost.b.width-rightmost.n.width)>.1) {
              record(review,rightmost.n,'filters.actionsGap','筛选框实际右边界未验证','查看轮廓与可见间距')
            } else {
              const gap=actionBox.x-(rightmost.b.x+fill[2])
              actionStats.gap=gap
              check(group,'filters.actionsGap',gap,8)
              if (actionBox.y+actionBox.height/2<top-.1 || actionBox.y+actionBox.height/2>top+32+.1)
                record(issues,first,'filters.actionsRow',actionBox.y,'首行 32px 范围内垂直居中')
            }
          }
        }
      }
    }
    if (actionStats.status!=='not_applicable')
      actionStats.status=issues.length>beginIssues?'failed':review.length>beginReview?'pending':'passed'
    for (const t of buttons) {
      const parent=parents.get(t)
      const pair=(parent?.children || []).filter(v=>nodes.has(v.id))
      if (parent?.layoutMode==='HORIZONTAL' && pair.length===2 && pair[0]===t &&
          pair[1].type!=='TEXT' && parent.type==='FRAME' && !parent.id.startsWith('I')) {
        check(parent,'filters.iconGap',x(pair[1])-x(t)-t.width,4)
      }
      const center=y(t)-y(area)+t.height/2
      const beforeField=visible.some(n=>Math.abs(y(n)-y(area))<1 && x(n)+n.width>x(t)+0.1)
      if (center<0 || center>32 || beforeField)
        record(issues,t,'filters.position',[x(t)-x(area),center],'首行右侧')
    }
  }
  for (const [id,spec] of filterAreas) {
    const area=byId(id,'filters')
    if (area) await checkFilters(area,spec)
  }
  // Role-specific checks only apply to the standard patterns identified by the caller.
  function solid(n,field) {
    const list=Array.isArray(n.fills) && n.fills.filter(p=>p.visible!==false && p.opacity!==0)
    if (list?.length===1 && list[0].type==='SOLID' && list[0].color) return list[0]
    record(review,n,field,'无法确认单色填充','核对可见图层和当前模式')
  }
  function textRole(n,key,size,line,color) {
    if (!n) return
    check(n,key+'.size',n.fontSize,size)
    if (line) check(n,key+'.lineHeight',n.lineHeight?.unit==='PIXELS'?n.lineHeight.value:undefined,line)
    const p=solid(n,key+'.fill')
    if (p) check(n,key+'.color',hex(p.color),color)
  }
  function opacity(n,field,target) {
    const p=solid(n,field)
    if (!p) return
    const value=(p.opacity??1)*(p.color.a??1)*(n.opacity??1)
    if (Math.abs(value-target)>.005)
      record(issues,n,field,Math.round(value*1000)/10+'%',Math.round(target*100)+'%')
    return p
  }
  for (const spec of options.metrics || []) {
    const card=byId(spec.id,'metric.card'), bg=byId(spec.bg,'metric.background')
    const icon=byId(spec.icon,'metric.icon'), label=byId(spec.label,'metric.label')
    const value=byId(spec.value,'metric.value')
    if (card) check(card,'metric.height',card.height,72)
    if (bg) {
      check(bg,'metric.bgWidth',bg.width,40)
      check(bg,'metric.bgHeight',bg.height,40)
      check(bg,'metric.radius',bg.cornerRadius,8)
      opacity(bg,'metric.tint',.12)
    }
    if (icon) {
      check(icon,'metric.iconWidth',icon.width,20)
      check(icon,'metric.iconHeight',icon.height,20)
      if (bg) {
        check(icon,'metric.iconLeft',x(icon)-x(bg),10)
        check(icon,'metric.iconTop',y(icon)-y(bg),10)
      }
    }
    textRole(label,'metric.label',12,18,'#9999A4')
    textRole(value,'metric.value',18,null,'#333333')
    if (card && label) check(label,'metric.labelTop',y(label)-y(card),14)
    if (bg && label) check(label,'metric.labelGap',x(label)-x(bg)-bg.width,12)
    if (card && value) check(value,'metric.valueTop',y(value)-y(card),36)
    if (label && value) check(value,'metric.align',x(value)-x(label),0)
    if (value && value.fontName?.style!=='Medium' && value.fontWeight!==500)
      record(review,value,'metric.weight',value.fontName?.style || value.fontWeight,'核对 Medium、指定字体和回退依据')
    if (spec.unit) {
      const unit=byId(spec.unit,'metric.unit')
      textRole(unit,'metric.unit',12,18,'#9999A4')
      if (unit && value) {
        check(unit,'metric.unitGap',x(unit)-x(value)-value.width,4)
        const group=parents.get(unit)
        if (group===parents.get(value) && group?.layoutMode==='HORIZONTAL' &&
            group.counterAxisAlignItems!=='BASELINE')
          record(review,unit,'metric.baseline',group.counterAxisAlignItems,'核对单位和数字基线')
      }
    }
  }
  for (const spec of options.drawers || []) {
    const drawer=byId(spec.id,'drawer.panel'), header=byId(spec.header,'drawer.header')
    const body=byId(spec.body,'drawer.body')
    if (drawer) {
      if (![532,556,584].includes(drawer.width)) record(issues,drawer,'drawer.width',drawer.width,'532 / 556 / 584')
      check(drawer,'drawer.height',drawer.height,900)
      const shadows=(drawer.effects || []).filter(e=>e.type==='DROP_SHADOW' && e.visible!==false)
      if (shadows.length!==1) {
        record(review,drawer,'drawer.shadows',shadows.length,'核对内部投影，仅保留一层可见阴影')
      } else {
        const s=shadows[0]
        check(drawer,'drawer.shadowRadius',s.radius,16)
        check(drawer,'drawer.shadowX',s.offset?.x,0)
        check(drawer,'drawer.shadowY',s.offset?.y,0)
        check(drawer,'drawer.shadowSpread',s.spread??0,0)
        if (s.color) {
          check(drawer,'drawer.shadowColor',hex(s.color),'#33344A')
          check(drawer,'drawer.shadowPercent',Math.round(s.color.a*100),20)
        }
      }
      if (options.shell==='short') check(drawer,'drawer.right',x(drawer)+drawer.width,1440)
    }
    if (header) check(header,'drawer.headerHeight',header.height,56)
    if (spec.footer) {
      const footer=byId(spec.footer,'drawer.footer')
      if (footer) check(footer,'drawer.footerHeight',footer.height,56)
    }
    if (body && drawer) {
      check(body,'drawer.bodyTop',y(body)-y(drawer),56)
      check(body,'drawer.bodyHeight',body.height,drawer.height-56-(spec.footer?56:0))
      if (!['VERTICAL','BOTH'].includes(body.overflowDirection) || !body.clipsContent)
        record(review,body,'drawer.scroll',body.overflowDirection,'检查内部滚动容器及末行可达性')
    }
    if (spec.mask) {
      const mask=byId(spec.mask,'drawer.mask')
      if (mask) {
        const p=opacity(mask,'drawer.maskOpacity',.45)
        if (p) check(mask,'drawer.maskColor',hex(p.color),'#000000')
      }
    }
    for (const id of spec.backdrops || []) {
      const bg=byId(id,'drawer.backdrop')
      if (bg && bg.opacity<.995) record(review,bg,'drawer.backdropOpacity',bg.opacity,'核实编辑器完整底图与原型透明副本')
    }
  }
  for (const spec of options.cells || []) {
    const cell=byId(spec.id,'cell.container'), first=byId(spec.first,'cell.first')
    if (cell && first) check(cell,'cell.left',x(first)-x(cell),16)
    if (spec.text) textRole(byId(spec.text,'cell.text'),'cell.body',14,20,'#5E5F77')
  }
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
    const hh=t.kind==='multi'?42:44
    if (head) check(head,'header.height',head.height,hh)
    if (grid) {
      // Measure content, never the outer height of a stretched cell.
      const rows=t.bodyRows || []
      if (!Array.isArray(rows)) throw Error('bodyRows 需为逐行内容清单')
      let offset=hh
      stats.tableRows=[]
      if (rows.length!==t.rows)
        record(review,grid,'table.bodyRows',rows.length,'提供 '+t.rows+' 行内容以核对自适应行高')
      for (const spec of rows) {
        const row=byId(spec.id,'table.row')
        if (!row) { offset=NaN; continue }
        const content=(spec.contents || []).map(id=>byId(id,'table.content'))
        if (!content.length || content.some(n=>!n || !Number.isFinite(n.height))) {
          record(review,row,'table.content','缺少实测高度','提供各单元格内容节点')
          offset=NaN
          continue
        }
        for (const n of content) {
          if (n.type!=='TEXT') continue
          const line=n.lineHeight
          if (line && line.unit==='PIXELS' && line.value>0 && n.height>3*line.value+0.1)
            record(issues,n,'cell.textHeight',n.height,'最多 3 行，最高 '+3*line.value+'px')
          if (n.textAutoResize==='HEIGHT' && (n.textTruncation!=='ENDING' || !(n.maxLines>0 && n.maxLines<=3)))
            record(review,n,'cell.truncation',n.textTruncation+' / '+n.maxLines,'核实三行末尾省略及原文')
        }
        const tallest=Math.max(...content.map(n=>n.height))
        const height=tallest+21
        stats.tableRows.push({id:row.id,tallest,height:row.height,expected:height})
        check(row,'row.height',row.height,height)
        if (Number.isFinite(offset)) check(row,'row.offset',y(row)-y(grid),offset)
        const center=(height-1)/2+(spec.separator==='top'?1:0)
        for (const n of content)
          check(n,'cell.center',y(n)-y(row)+n.height/2,center)
        offset+=height
      }
      if (rows.length===t.rows && Number.isFinite(offset)) check(grid,'grid.height',grid.height,offset)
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

/** Compare only direct child IDs of the authorized destination Page before / after generation. */
function auditDeliveryScope(afterIds, scope) {
  const valid=ids=>Array.isArray(ids) && ids.every(id=>typeof id==='string' && id.length) &&
    new Set(ids).size===ids.length
  if (!scope || !valid(scope.beforeIds) || !valid(scope.expectedAddedIds) || !valid(afterIds) ||
      !Number.isInteger(scope.expectedNewCount) || scope.expectedNewCount<0)
    throw Error('交付范围需要唯一 ID 清单和生成前确认的非负画板数量')
  const before=new Set(scope.beforeIds), after=new Set(afterIds), expected=new Set(scope.expectedAddedIds)
  const added=afterIds.filter(id=>!before.has(id)), removed=scope.beforeIds.filter(id=>!after.has(id))
  const unexpected=added.filter(id=>!expected.has(id)), missing=scope.expectedAddedIds.filter(id=>!added.includes(id))
  const passed=scope.expectedNewCount===added.length && scope.expectedNewCount===expected.size &&
    !unexpected.length && !missing.length && !removed.length
  return {status:passed?'passed':'failed',expectedNewCount:scope.expectedNewCount,added,removed,unexpected,missing}
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = auditYunke
  module.exports.auditDeliveryScope = auditDeliveryScope
}
