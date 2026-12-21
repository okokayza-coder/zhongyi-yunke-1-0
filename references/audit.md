# 生成后规范审计

每次生成或改版页面后**必须**跑一遍，并把结果报给用户。不通过不得交付。

## 一、判定标准

| 项 | 通过条件 | 常见违规 |
|---|---|---|
| 画布 | 宽 1440；短页高 900、长页按内容递增 | 长页仍锁 900 导致截断 |
| 外壳 | 导航 232 / 顶栏 64 / 页签 42 | 顶栏 56、页签 48 |
| 内容区留白 | 左=右=底=顶 **8px**；页签与卡片间 **2px** | 底部留 12，或卡片顶到页签 |
| 两栏布局 | 栏间距 8，两栏底边对齐 | 两栏不等高、间距 12/16 |
| 圆角 | ∈ {4, 8, 32}；圆形元素（徽标/头像）取半高 | 2 / 5 / 6 / 10 / 12（非圆形时） |
| 字号 | ∈ {12, 14, 16, 18, 30} | 13 / 15 / 20；**标题静默回落 12** |
| 文字色 | 只用 `#333` `#5E5F77` `#9999A4` `#CDCDCD` `#FFF` `#00B8C4` | 主色 `#04CBD8` 当文字色 |
| 变量绑定 | 填充/描边/文字/字号/行高**默认全绑**；未绑仅限变量库缺令牌，且已列清单 | 手写十六进制、跳过字号/行高绑定 |
| 间距归属 | 每个间距只有一个归属者；垂直链累加无重复 | 父 gap 与子 margin/padding 各给一次 |
| 组件 | 交互元素全部实例化 | 手绘按钮/输入框 |

## 二、审计脚本

在一次 `use_figma` 调用里跑（不要用 `readOnly:true`，它禁止 `loadAllPagesAsync`）：

```js
await figma.loadAllPagesAsync();
const page = figma.root.children.find(p => p.name === '<页面名>');
const frame = page.children[0];
const inInst = (n) => { let p = n.parent; while (p && p.type !== 'PAGE') { if (p.type === 'INSTANCE') return true; p = p.parent; } return false; };
const hexOf = (c) => '#' + [c.r, c.g, c.b].map(x => Math.round(x * 255).toString(16).padStart(2, '0').toUpperCase()).join('');

const radii = new Map(), sizes = new Map(), tcolors = new Map();
let fillBound = 0, fillUnbound = 0, strokeUnbound = 0, tealText = 0;
let fontTotal = 0, fontBound = 0;
const unboundColors = new Map();
for (const n of frame.findAll(() => true)) {
  if (inInst(n)) continue;
  if (typeof n.cornerRadius === 'number' && n.cornerRadius > 0) radii.set(n.cornerRadius, (radii.get(n.cornerRadius) || 0) + 1);
  for (const p of (n.fills || [])) {
    if (p.type !== 'SOLID') continue;
    if (p.boundVariables && p.boundVariables.color) fillBound++;
    else { fillUnbound++; const k = hexOf(p.color); unboundColors.set(k, (unboundColors.get(k) || 0) + 1); }
  }
  for (const p of (n.strokes || [])) {
    if (p.type === 'SOLID' && !(p.boundVariables && p.boundVariables.color)) strokeUnbound++;
  }
  if (n.type === 'TEXT') {
    sizes.set(n.fontSize, (sizes.get(n.fontSize) || 0) + 1);
    fontTotal++; if (n.boundVariables && n.boundVariables.fontSize) fontBound++;
    const p = n.fills && n.fills[0];
    if (p && p.type === 'SOLID') {
      const k = hexOf(p.color);
      tcolors.set(k, (tcolors.get(k) || 0) + 1);
      if (k === '#04CBD8') tealText++;
    }
  }
}
return JSON.stringify({
  画布: Math.round(frame.width) + 'x' + Math.round(frame.height),
  圆角: [...radii.entries()].sort((a, b) => a[0] - b[0]),
  字号: [...sizes.entries()].sort((a, b) => a[0] - b[0]),
  文字色: [...tcolors.entries()],
  填充已绑: fillBound, 填充未绑: fillUnbound,
  未绑色值: [...unboundColors.entries()],
  描边未绑: strokeUnbound,
  字号已绑: fontBound + '/' + fontTotal,
  主色文字: tealText,
  实例数: frame.findAll(n => n.type === 'INSTANCE').length
});
```

外壳尺寸与留白用节点坐标直接比对：

```js
const L = frame.children.find(c => c.name === '<左卡名>');
const R = frame.children.find(c => c.name === '<右卡名>');
[L.x, R.x + R.width, frame.height - (L.y + L.height)]   // 期望 240 / 1432 / 8
```

## 三、判定与修复

- **圆角 12 / 17**：只允许出现在**圆形**元素上（24 徽标、34 头像）。方形元素出现 2/5/6/10 一律改 4。
- **字号出现 12 的标题**：多半是 `setTextStyleIdAsync` 静默失败后回落默认，见 SKILL.md 4.3。
- **变量默认全绑**：任何文件默认用规范变量（填充/描边/文字/图标/字号/行高）。只有变量库确实没有令牌（如标签底色、图标色调、13/15 字号、行高 22）或需求方明确要求保留原值时，才可不绑；**必须在交付里列「未绑清单：值 + 用途 + 原因」**，不能默认略过，也不能用「还原 HTML / 旧稿」作理由。
- **主色文字 > 0**：文字主色一律换 `#00B8C4` 并绑 `文本属性/按钮/默认`。
- **裸色值 > 0**：按 binding.md 的对照表补绑，再复查。**例外白名单**见下方。
- **半透明装饰填充不绑变量**（已实测：`setBoundVariableForPaint` 会把 `paint.opacity` 重置为 1）。以下图层允许「纯色 + opacity」且不计入裸色值：指标卡图标底（12%）、状态点/圆点、遮罩（45%~65%）、图表面积（10%）、标签底色（10%）。文字与实心块必须绑。
- **间距疑似双份**：从面板顶到分页底逐段累加高度与间距（SKILL.md「垂直链核算表」）。若两段之和比目测多出一个 12/16，说明该间距被父 `gap` 与子 `margin` 各给了一次，删掉子元素的 margin。

## 四、报告格式

交付时附一张检查表，逐项给「检查值 / 结论」，把修复过的项单独列出来。不要只说「已符合规范」。
