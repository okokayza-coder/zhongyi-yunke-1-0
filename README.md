# zhongyi-yunke-1-0
中移云客服 1.0 设计系统 Skill，基于云客服视觉规范 V2.2，含组件规范、设计令牌、页面模板与审计清单。

- ~~可以用官方mcp链接figma，也可以用这个插件，不会消耗官方额度 https://github.com/Duoasa/Figmote~~

- 用到的figma规范文件：https://www.figma.com/design/jdoNmrIrno9AXHu5DxHsRO/%E4%BA%91%E5%AE%A2%E6%9C%8D%E8%A7%86%E8%A7%89%E8%A7%84%E8%8C%83%E7%BB%84%E4%BB%B6V2.2--Copy-?node-id=0-1&t=7WLPGW46HnZRP2j7-1

- 需要下载的figma插件：https://github.com/southleft/figma-console-mcp

## 中移云客服 1.0 Skill 更新说明

**更新日期** 2026-12-21

本次更新针对新一代模型进行适配，保持原有视觉规范，优化执行效率与设计准确性。

- **指令精简** — 核心指令减少 73%，移除冗余约束，支持按需加载。
- **规范校准** — 重新核对 Figma 源文件，修正表格尺寸、组件映射、文字样式及变量绑定规则。
- **结构重构** — 分离 Figma 与前端代码工作流，新增 130 个 CSS 变量。
- **智能检查** — 新增自动化审计脚本，按任务规模分级检查，减少重复操作。

完整保留原有组件库、设计令牌及页面模板，已通过本地自动化测试与 Figma 实测验证。
