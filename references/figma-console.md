# Figma Console MCP 与云客服 V2.2

按 [Southleft 2.5.2](https://github.com/southleft/figma-console-mcp/tree/5a5d1d389a76117b9ff95e3e68b671a595897a96) 本地模式验证工具名与参数。优先看当前工具签名。纯规范问答、离线索引查询、独立前端任务无需启动 Bridge。

## 连接和定位

1. 在 Codex 的 `figma-console` 下找 `figma_get_status({probe:true})` 与 `figma_list_open_files({})`。确认探测成功、目标文件 key 与链接一致。仅按选区操作时用 `figma_get_selection` 核对页面和选区。多选按需求拆分。
2. 对支持 `fileKey` 的工具显式传目标 key。截图、查询变量、lint 等依赖活动文件时，先核对活动文件。需要固定时用 `figma_navigate({url,lock:true})`，结束后对该 URL 用 `lock:false` 释放本次固定。它只能切换已连接文件。区分只读规范来源与交付文件。
3. 按需调用 `figma_enable_toolsets({toolsets:["inspect"]})`。客户端未刷新时，对支持转调的已启用工具使用 `figma_call({tool:"figma_get_component_details",arguments:{componentName:"常规按钮"}})`。工具只读范围取决于实际调用内容，检查任务不导入、不创建、不修改。
4. 故障先看 `figma_diagnose`。服务不可见时检查 `codex mcp get figma-console`，必要时新开会话。无文件时在 Figma 桌面端通过 Plugins → Development → Import plugin from manifest 导入仓库 `figma-desktop-bridge/manifest.json`，在目标文件运行 Figma Desktop Bridge 并保持打开。REST 权限不足时优先从已连接文件取证。仍不可用就改用能读取同一源文件的 Figma 连接。本地索引仅供查找候选，不能证明实例来源。未知写入结果先回读，避免重复操作。

## 云客服组件与绑定

在本 Skill 目录运行 [console.cjs](../scripts/console.cjs)，按完整名称、集 ID 或节点 ID 查询候选。带空格的参数加引号。随后通过 `figma_execute` 显式传入指定源文件的 `fileKey`，用 `figma.getNodeByIdAsync` 只读核对实际组件、所属页、变体和图标。按[复用与修改](figma-workflow.md#复用与修改)创建实例并[验证来源](figma-workflow.md#验证)。

```sh
node scripts/console.cjs lookup 常规按钮 类型=主按钮 尺寸=32 状态=默认 图标=无图标 宽度=常规
node scripts/console.cjs lookup 977:17755 类型=完整
```

第一条对应紧凑筛选按钮 `189:10001`，第二条对应完整分页 `977:17751`，源集名为 `Component 39`。多个结果要核对分区与其余属性。零匹配先查 [映射](component-map.md) 里的实际名称和现场库。

- 整页按区域列出必需控件及部件，如筛选项、查询按钮、表身单元格、分页器。用 `figma_search_components` 或 `figma_resolve_components({needs:["常规按钮","输入框","Component 39"],fileKey})` 找候选，复核变体、状态和槽位。检索失败与规范缺项分开记录。
- 源文件内只对已核实的 COMPONENT 使用节点 ID。跨文件先查目标实例、已发布库与变体 key。可用 `inspect` 组的 `figma_get_library_components({libraryFileKey,query,includeVariants:true})`。只有确认已发布后才传该库 key。使用变体 key 创建实例，已有实例优先 `figma_set_instance_properties`。缺少容器时沿用[组合规则](figma-workflow.md)，不擅自添加缺口标注层。
- 用 `figma_get_variables({format:"filtered",collection:"语义-yza",namePattern:"文本颜色",verbosity:"inventory"})` 和 `figma_get_text_styles` 查本地定义。跨库先查 `figma_get_library_variables`，授权制作时按需 `figma_import_library_variable({variableKey})`，使用返回的目标 ID。单节点可用 `figma_bind_tokens`，复杂填充按[绑定规则](binding.md)处理。核对当前模式、别名、实际色值、透明度、字号和行高。保留 14/22 的正确样式与原生页码例外。
- 新建前用截图确认空位。按区块调用 `figma_execute({fileKey,parentId,code})`，指定目标页或容器，返回关键节点 ID。修改已有节点先检查父级链。核查 `success`、`error`、`resultAnalysis.warning`、`placement` 及写后真实位置。超时可能已部分生效，按 ID 查清后只补缺项。

## 只读审计

以下命令只生成 `figma_execute` 参数，示例限定规范源文件。替换为实际文件、页、节点和[检查选项](quality-check.md)。不要给只读脚本加 `parentId`。

```sh
node scripts/console.cjs audit <<'JSON'
{"fileKey":"jdoNmrIrno9AXHu5DxHsRO","pageId":"0:1","nodeId":"2047:19710","options":{"shell":"short","roles":{"nav":"2047:19711","bar":"2047:19713","tabs":"2047:19733","card":"2047:19736"},"controls":["2047:19744","2047:19846"],"table":{"kind":"single","grid":"2047:19755","header":"2047:19757","rows":13,"pagination":"2047:19846"}}}
JSON
```

把输出 JSON 直接作为工具参数。脚本先核对文件和所属页，再执行 [audit.js](../scripts/audit.js)。核对返回的目标、统计、覆盖范围和待核项。每类最多列 12 条样例，超出时分区复查。文件 key 不可读时改用能确定文件的连接。未实际执行时不能声称已验收。

整页交付在写入前记录目标 Page 的直接子节点 ID 和确认的新画板数量。调用审计时可附顶层参数 `"scope":{"beforeIds":["已有节点 ID"],"expectedAddedIds":["新画板 ID"],"expectedNewCount":1}`（新 Page 初始 beforeIds 为空，原页改稿不新增时 expectedAddedIds 为空、expectedNewCount 为 0）。检查 `scope.status`、unexpected、missing、removed；不允许为了通过而补画或删除他人的内容。另在 options 内传 `controlSources`、`requireControlSources` 和筛选区 `actions`，见[交付质量门禁](quality-check.md#交付质量门禁)。

整页再用 `figma_audit_adherence({nodeId,fileKey})` 核对实例与变量，使用外部库时补 `libraryFileKeys`。在已核对的活动文件执行 `figma_capture_screenshot({nodeId})` 检查溢出、叠线、底部留白和遮挡。按需运行 `figma_lint_design({nodeId,rules:["wcag","layout"]})`。工具评分只作辅助，区分库内问题、页面偏差与未确认的继承，按[六维走查](quality-check.md)交付。

## 设计与代码对照

- 指定组件比对时启用 `inspect`、`parity`。按实际变体轴、项目 props、计算样式、交互状态整理 `codeSpec`，调用 `figma_check_design_parity({nodeId,codeSpec})`。对照项目渲染验证差异，尤其检查 32/36 控件高度、分页与[表体自适应行高](components.md#表格)。未测属性单列。
- 仅在要求同步时启用 `variables`。导出用 `figma_export_tokens({format:"dtcg",strategy:"dry-run"})` 预览，导入用 `figma_import_tokens({format:"dtcg",payload,dryRun:true})`。核对来源、别名、模式、改名和删除范围。云客服 JSON 是代码子集，不能直接当成完整 DTCG 导回。按授权方向应用后重查差异，保留项目的 `--yk-` 映射。
