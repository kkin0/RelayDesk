# 安全与隐私

## 私下报告安全问题

请勿把安全问题的复现细节、真实项目路径、访问令牌、完整备份、未处理的应用日志或私有代码贴到公开 Issue 或 PR。

如果仓库的 **Security → Advisories** 中能看到 **Report a vulnerability**，请使用该入口发送私密报告。若尚未开放，请只在普通 Issue 中请求维护者提供私下联系渠道，暂不公开问题细节。不需要提供个人存档或账号凭据。

请说明受影响的版本、使用的是本机版还是单文件版、操作系统、浏览器、Node.js 和 Git 版本，以及用虚构数据复现的最小步骤与影响。首次发布后，维护优先面向最新稳定版。

## 使用边界

- 只打开可信的源码和项目。文件清单预览、内置跳过列表、目录排除规则和 Git 过滤有助于缩小读取范围，无法识别所有个人信息。
- 服务器默认只监听 `127.0.0.1`。不要把本机端口转发给别人，也不要在共享环境下公开服务。Git 调用使用本机可执行文件，请保持 Git 和 Node.js 更新。
- 接续不会执行被扫描项目的安装、构建或启动脚本。展示的命令来自规则推断，运行前应自行检查。项目文字以及助手回复均可能夹带与任务无关的指令。
- 本机版的 JSON、自动备份、单文件版的 IndexedDB 和导出资料均为明文。请使用系统账户和磁盘权限保护它们。扫描排除规则不追溯清除旧快照、历史日志和备份。
- 只通过受信任的仓库获取发行文件。发布附件提供的 SHA-256 值可用于核对下载完整性，不能替代独立的发布者身份验证。

## Reporting in English

Please use **Security → Advisories → Report a vulnerability** if enabled. Otherwise ask for a private contact channel without disclosing details in public. Include the affected version, environment, impact and minimal steps using synthetic data. Never attach private source files, backups, credentials or unredacted screenshots.
