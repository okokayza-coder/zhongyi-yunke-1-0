# HTML、CSS 与前端实现

按项目实际框架、已有主题、控件和构建流程实现。仅在需要对照指定设计稿时读取 Figma。代码任务无需 Figma 实例、插件或变量 ID。

## 取值

- [tokens.json](../assets/tokens.json) 是本地代码令牌源，[tokens.css](../assets/tokens.css) 是同值 CSS 自定义属性。引入项目可访问的副本，或映射到项目主题，避免产物引用本机 Skill 路径。
- 变量名以 `--yk-` 开头，层级及驼峰转短横线。长度用 px，字重转 400/500/600，栅格列数无单位，图表序列从 1 开始。卡片内距为上右下左，阴影长度已补单位。
- `layout.table.rowHeight` 已含分隔。`rowHeightTwoLine` 兼容旧代码，新多行表优先读 `multiLine`。`radius.sm` 只兼容旧稿。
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
2. 复用实际控件与图标。单行表按边框盒计算 41，分隔计入其中。检查表格默认边距、边框合并和内容撑高。多行按同一行最高内容对齐。
3. 使用语义元素、可访问名称、可见键盘焦点、错误提示和禁用状态。按需求接通查询、重置、翻页、展开和对话框焦点返回。保留现有接口和数据逻辑。

## 验收

运行相关项目检查，查看实际渲染、计算样式、滚动边界和关键状态。按 [分级检查](quality-check.md) 验证。无浏览器或依赖时区分静态检查与未实测项。
