# U校园学习小助手（Unipus Study Helper）

一套适用于 **脚本猫（ScriptCat）** / **Tampermonkey** 的 U 校园网页学习辅助脚本，包含青春活力风格的 Bento 卡片界面、实时**听课进度 & 答题进度**双进度条、**最小化快捷胶囊**（收起后依然保留进度条与核心操作按钮），以及可选的 **DeepSeek 文字练习辅助脚本**。

## 文件说明

| 文件 | 版本 | 说明 |
| --- | --- | --- |
| `unipus-ai-autoplayer-local.user.js` | `v5.2.20.0` | 主脚本：学习小助手悬浮面板、实时听课/答题双进度看板、最小化快捷胶囊、课程小节顺序学习与视频倍速/完播等待 |
| `unipus-deepseek-answer.user.js` | `v1.2.9` | 可选配套脚本：自动挂载到主面板「本页 AI 快捷操作」卡片中，支持调用 DeepSeek API 辅助完成文字练习与讨论题，并在左下角显示实时状态提示 |

## 主要特性

- **实时双进度监控**：主进度条汇总整体进度，下方拆分为 **听课进度**（自动识别左侧目录完成状态圆圈、当前小节/子任务位置或音视频播放进度）和 **答题进度**（实时统计本页单选、多选、填空、下拉、单词卡及提交状态）。
- **最小化保留进度与核心操作**：点击右上角 `−` 收起后，面板会变成贴合右下角的紧凑胶囊，保留「听课 · 答题」摘要、进度条与百分比、`开始 / 暂停 / 停止` 核心按钮及练习页 AI 快捷按钮；点击「展开」或左上角图标即可恢复完整面板。
- **清爽精简交互**：默认移除繁琐的起始目录与总时长手动填写，支持自由拖拽、自动记住视口边界限制，适配小窗口。
- **视频倍速与完播等待**：开启后支持 `1x–4x` 倍速播放，并在进入含视频的子任务时等待播放结束后再继续。

## 安装与使用

1. 在浏览器中安装 **[脚本猫（ScriptCat）](https://scriptcat.org/)**（推荐，支持可视化配置界面）或 **Tampermonkey** 扩展。
2. 点击下面的一键安装链接（或在仓库中点开对应 `.user.js` 后点右上角 **Raw**），脚本管理器会自动弹出安装页面，点击安装并启用即可：
   - **主脚本（U校园学习小助手）**：[点击安装 `unipus-ai-autoplayer-local.user.js`](https://raw.githubusercontent.com/czwz666/unipus-study-helper/main/unipus-ai-autoplayer-local.user.js)
   - **配套脚本（DeepSeek 自动答题）**：[点击安装 `unipus-deepseek-answer.user.js`](https://raw.githubusercontent.com/czwz666/unipus-study-helper/main/unipus-deepseek-answer.user.js)
3. （可选）如需使用 DeepSeek 辅助答题功能，打开浏览器右上角的脚本猫图标 → 找到「U校园 DeepSeek 自动答题」→ 打开「脚本配置」，填入你自己的 DeepSeek API Key（密钥仅保存在你本地浏览器的脚本存储中）。
4. 打开或刷新 U 校园课程页面（`ucontent.unipus.cn` / `ipub.unipus.cn`），右下角即会出现学习小助手面板。

## 致谢与说明

- 主脚本的目录识别与播放基础逻辑衍生自开源项目 [uxudjs/UnipusAIAutoPlayer](https://github.com/uxudjs/UnipusAIAutoPlayer)，在此基础上重构了卡片式 UI、实时听课/答题双进度条、最小化快捷胶囊交互及子任务视频完播等待逻辑。
- 本仓库仅供个人学习与前端界面交互研究参考；仓库不包含任何 API Key 或个人隐私信息。
