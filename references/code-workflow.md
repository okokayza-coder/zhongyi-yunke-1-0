# HTML、CSS 与前端实现

按项目实际框架、已有主题、控件和构建流程实现。仅在需要对照指定设计稿时读取 Figma。代码任务无需 Figma 实例、插件或变量 ID。用户要求与指定稿件比对或同步令牌时，可查 [Console 对照与同步](figma-console.md#设计与代码对照)。

## 取值

- [tokens.json](../assets/tokens.json) 是本地代码令牌源，[tokens.css](../assets/tokens.css) 是同值 CSS 自定义属性。引入项目可访问的副本，或映射到项目主题，避免产物引用本机 Skill 路径。
- 变量名以 `--yk-` 开头，层级及驼峰转短横线。长度用 px，字重转 400/500/600，栅格列数无单位，图表序列从 1 开始。卡片内距为上右下左，阴影长度已补单位。
- `layout.table.rowHeight`、`cellHeight` 和 `rowHeightTwoLine` 仅为正文行高 20px 时的参考值。表体统一用 `cellPaddingBlock` 和 `separator` 实现自适应，`multiLine.rowHeight` 为 `auto`。`radius.sm` 只兼容旧稿。
- 指标卡按[数字字体回退](tokens.md#数字字体回退)使用实际可用的 Medium。顶栏账户名用 `color.text.topbarAccount`。抽屉用 `color.overlay.drawer`，常规弹窗用 `color.overlay.normal`，两者分别核对合成透明度。指标图标底的 `layout.metric.tintOpacity` 是无单位比值，仅应用在底色上。
- JSON 为常用子集。缺少所需语义时查 [令牌表](tokens.md) 与 [组件配方](components.md)，复用项目对应角色或在主题层补有依据的映射，记录差异。维护时同步更新 JSON、CSS 及有关示例。

```css
.yk-card {
  box-sizing: border-box;
  background: var(--yk-color-bg-white);
  border-radius: var(--yk-layout-content-card-radius);
  padding: var(--yk-layout-content-card-padding);
  color: var(--yk-color-text-primary);
  font-family: var(--yk-type-family), sans-serif;
  font-size: var(--yk-type-styles-body-size);
  line-height: var(--yk-type-styles-body-line-height);
}
.yk-card a { color: var(--yk-color-brand-text); }
```

## 结构与交互

1. 参考 [页面模板](page-patterns.md) 用布局和间距表达约束。标准桌面在 1440×900 对照。长内容保留可达滚动，窄屏沿用项目适配规则。新增断点作为建议说明。
2. 复用实际控件与图标。列表行高度设为 `auto`，单元格 `padding-block: 10px`、`vertical-align: middle`，每行只计一条 1px 分隔线。表体文字在单元格内部的文本容器使用 `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; white-space: normal; overflow-wrap: anywhere`，保留完整原文。检查第三行末尾的省略号，按最高可见内容撑开行。
3. 使用语义元素、可访问名称、可见键盘焦点、错误提示和禁用状态。按需求接通查询、重置、翻页、展开和对话框焦点返回。保留现有接口和数据逻辑。
4. 按[筛选区配方](components.md#筛选区)限制默认可见条件数。使用按钮切换附加行，更新 `aria-expanded`，通过 `aria-controls` 关联内容。收起后隐藏项不参与键盘导航，保留其值。操作组按内容宽度、无左内边距，由首行父级 gap 提供一次 8px；浏览器中测量实际可见边距。

## 验收

运行相关项目检查，查看实际渲染、计算样式、滚动边界和关键状态。按 [分级检查](quality-check.md) 验证。无浏览器或依赖时区分静态检查与未实测项。
