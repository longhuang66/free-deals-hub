<p align="center"><img src="assets/banner.svg" alt="羊毛情报站 Free Deals Hub" width="100%"></p>

<h1 align="center">羊毛情报站</h1>
<p align="center">购物 / AI / VIP / 生活 / 银行 / 游戏 / 出行——七类免费福利一站汇总，分级核实，每日自动更新。</p>

<p align="center">

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Muse Space](https://img.shields.io/badge/Muse-Space-6C5CE7)

</p>

免费福利散落在各个平台的活动页里，靠刷信息流很容易错过、也容易踩坑。这个空间把七类福利收进一个页面：每条标注 S/A/B 等级、核实状态与截止时间，游戏类直连 Epic / Steam 官方接口拿限免信息，每天 8 / 12 / 20 点自动抓取更新。领取动作始终由用户本人完成，空间只做情报汇总与状态管理。

## 功能

| 功能 | 说明 |
|---|---|
| 七类分类 | 购物、AI、VIP、生活、银行、游戏、出行，顶部页签切换 |
| S/A/B 分级 | 按价值与易领程度分级，优先看 S 级 |
| 核实标注 | 每条标注官方核实 / 多源一致 / 未核实，附来源链接 |
| 游戏限免直连 | Epic、Steam 官方接口抓取限时免费游戏 |
| 搜索与筛选 | 关键词搜索，按分类、等级、地区筛选 |
| 收藏与已领取 | 收藏想领的，领完标记已领取，避免重复 |
| 过期清理 | 自动清理过期条目，去重合并同活动多条线报 |
| 每日自动更新 | 每天 8 / 12 / 20 点后台抓取核实后写入 |

## 界面与结构

移动端优先的卡片列表：顶部分类页签 + 搜索框，卡片内含等级徽章、核实状态、截止时间与领取入口；收藏、已领取状态持久化在空间数据库里。

## 技术栈

- React 19 + TypeScript + Tailwind CSS 4
- Drizzle ORM（SQLite）+ Zod 校验
- TanStack Query 数据层、Recharts 图表
- Muse 空间运行时（服务端 actions + 定时刷新）

## 目录结构

```
client/src/    前端界面（React + TypeScript）
server/src/    服务端 actions 与数据模型（Drizzle ORM）
drizzle/       数据库迁移
assets/        README 横幅等静态素材
space.json     Muse 空间元信息
package.json   依赖与构建脚本
```

## 如何在 Muse 中使用

这是一个 **Muse 空间（Space）应用**的源码：前端界面 + 服务端 actions + 数据库表结构，运行在 Muse 的空间运行时里，数据由 Muse 后台通过 actions 读写与定时刷新。

1. 在 Muse 里新建一个空间，把本仓库源码作为空间代码导入（或把仓库链接发给 Muse，让它按源码重建）。
2. 首次打开会自动建表（`drizzle/` 迁移）；种子数据为示例，正式数据由后台 actions 写入。
3. 依赖中的 `@hatch/space-sdk` 等由 Muse 空间运行时提供；`package.json` 里标注 `latest` 的本地依赖同理。

> 说明：脱离 Muse 空间运行时，本仓库不能直接 `npm run dev` 独立运行；它公开的是完整的界面、业务逻辑与数据模型，供学习、复刻与二次开发。

## 灵感与致谢

版式与信息组织方式受公开分享的福利汇总类视频启发，分类体系、分级与核实规则为本项目自创，代码为原创实现。感谢 Epic、Steam 提供的公开接口。

## 免责声明

- 福利信息来自公开渠道与官方活动页，**时效、资格与规则以官方页面为准**，领取前请自行核实截止时间、地区与绑卡/自动续费条件。
- 谨防诈骗：正规免费活动不会要求交保证金、培训费或刷单垫付；遇到此类要求直接放弃。
- 本空间只汇总信息，不代领、不自动登录、不填写任何兑换码。

- 本仓库版式灵感来自公开分享的视频与作品，代码为原创实现；与文中提及的任何平台、媒体、公司均无隶属或合作关系，相关名称与商标归其各自权利人所有。

## 许可证

[MIT](LICENSE) © 2026 longhuang66
