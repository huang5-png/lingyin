# Anthropic 字体说明

本目录中的三个 WOFF2 文件来自 npm 包 `anthropic-fonts@1.1.0`（`devchauhann/fonts`）随包提供的字体文件：

- `AnthropicSans-Variable.woff2` ← `AnthropicSans@400.woff2`
- `AnthropicSerif-Variable.woff2` ← `AnthropicSerif@400.woff2`
- `AnthropicMono-Variable.woff2` ← `AnthropicMono@400.woff2`

该 npm 包为每个字重放置的是同一份可变字体文件；这里各保留一份，通过 `font-weight: 300 900` 使用完整字重轴。

字体本身归 Anthropic 所有，不受该第三方包的 MIT 许可覆盖。此处仅用于聆听音桌面应用的个人自用界面；若要公开再分发安装包，请先确认字体授权，或移除本目录并回退到系统字体。

字体只包含拉丁等非中文字形；中文由 `src/styles/global.css` 中的系统字体 / Noto 回退栈显示。
