# 同刻 1.0.1 · 预演跨时区周会

**[下载 weekly-1.0.1.html](https://github.com/phonru/weekly/raw/refs/heads/main/releases/weekly-1.0.1.html)**　下载后用近期 Edge 或 Chrome 打开，无需服务器。

[双击打开本地工具](releases/weekly-1.0.1.html)　·　[桌面截图](screens/desktop.png)　·　[窄屏截图](screens/mobile.png)

把同一场周会按两种规则向后排，看哪些周会超出某个地点的可用时段。全程离线，不读取账号或日历，不代发通知。

1. 选择「新建」，填写**发起地**的首场日期和时间。点击每个地点编辑时区、工作日、时段。第一项是发起地。更换发起地时保留界面上的钟点，请复核首场。
2. 选择完整 IANA 时区，如 America/New_York。省略号式缩写如 CST 有歧义，不能使用。工作时段左闭右开，全天填 00:00–24:00。22:00–02:00 的凌晨部分按前一日历日的工作日设置计算。
3. 切换两张方案卡片。固定发起地钟点每隔七个当地日历日开会，固定 UTC 每隔 168 小时，均从同一绝对首场起算。超界意味着至少一分钟不在某地可用时段。每个地点按一个人算，可为同地区不同班次单独建项。
4. 选择「只看超界或待定」。若时钟跳过目标时刻，改时间或选另一个完整方案。若时钟回拨产生两个时刻，可显式选第一次或第二次，这一规则会应用到所有重复周。
5. 选定规则后可生成通知草稿并复制或下载，也可导出 CSV 逐项核对。保存计划生成 JSON，重新打开可恢复所选规则。关闭页面前请手动保存。计划不自动上传或同步。

示例从 2026 年 3 月 2 日纽约 09:00 开始，共 5 周每次 60 分钟。伦敦只在 14:00–15:00 有空。固定发起地时，伦敦在 3 月 9、16、23 日超界。固定 UTC 时，伦敦在 30 日超界。示例可核对季节错峰，不代表真实团队。

## 限制与验证

每次 1–240 分钟，最多 26 周、10 个参会地点，发起地排程参考日期限 2000–2050 年，固定 UTC 的实际当地日期可能跨到相邻日期或年份。依赖设备自带的时区规则，未来政策可能变动。未计公休日、个人忙闲、临时调班或网络日历例外。跨日和回拨时请以通知中的日期与偏移为准。

1.0.1 修正固定 UTC 模式跨午夜的页首和悬浮提示，未确定的场次标记为参考日。纽约 2026-03-01 23:30 开始的两次周会，按 UTC 间隔 168 小时，第二次当地实际为 3 月 9 日 00:30。[查看跨日示例](screens/midnight.png)。两种排期分别说明待定状态。计划文件的 mode 若提供，须为 wall 或 utc。

26 项 Node 测试通过，另以 Python zoneinfo 复核 9 个时区的 1629 个当地时刻。Edge 159 单文件覆盖五种宽度、两个设备时区、重复和不存在时刻、修改参会地、规则保存重开、CSV 和通知文件。审查发现的 UTC 模式丢失、结束时刻变化和跨日标注已修复。未向真实参与者发送通知。下一步可用匿名团队历史日程评估遗漏率。

```powershell
node --test "tests/*.test.cjs"
python tests/oracle.py
python build.py
node tests/browser.cjs releases/weekly-1.0.1.html
```

## 本地开发环境

发布包已在 releases 目录。用 Python 3.10+ 执行 `python build.py` 重建。自动化浏览器测试另用 Node.js 24 和 Playwright，可使用近期 Edge 或 Playwright Chromium。测试临时输出不进入发布包。

## 许可

Copyright (c) 2026 phonru

本项目采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。这是带有 Anthropic 排除条款的源码可用许可证。使用和再分发须遵守完整许可，包括第 2 条及其独立用户例外。第三方软件和标准保留各自的权利与条款。

Source available under [MITNC-1.0](LICENSE), with an Anthropic exclusion. See the [original license text](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE).
