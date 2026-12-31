# 参与接续开发

欢迎提交可复现的问题、改进建议、文档修订和代码。交流可以用中文或英文。请确保你有权提交相关内容，项目按 [MIT 许可证](LICENSE) 分发。

## 报告问题

先检查现有 Issue。请使用最小的虚构项目，说明应用版本、运行方式、操作系统和复现步骤。请勿上传个人备份或原始项目文件。安全问题按[私密报告流程](SECURITY.md)处理。

## 本地开发

建议使用 Node.js 22 或 24、Git 和现代浏览器。普通运行、构建和内置测试不依赖第三方包。

```sh
npm run check
npm test
npm run build
```

- `npm run check` 使用临时目录和随机本机端口，不改动现有用户数据。
- `npm test` 运行 Node 内置测试。Git 不可用时，依赖真实仓库的测试会跳过。
- `npm run build` 生成 `dist/接续工作台.html`。不要把构建产物或本地存档提交到仓库。
- 运行 `node server.mjs --open` 启动应用。日常试验建议设置独立的 `RELAY_HOME`，避免写入自己的正式档案。

### 浏览器测试

安装锁定的开发依赖，构建单文件版，然后在独立的无界面浏览器中验证两版。

```sh
npm ci --ignore-scripts
npm run build
npm run test:browser
```

Windows 默认查找常用 Chrome 或 Edge 路径。其他环境可通过 `RELAY_TEST_BROWSER` 指定本机 Chromium 浏览器可执行文件。没有可用浏览器时可以运行 `npx playwright install chromium` 安装测试用浏览器。设置 `RELAY_TEST_HTML` 可验证指定的 HTML 发行文件。失败截图可能含目录名称，请核对后再分享。

### 提交改动

1. 从最新主分支建立工作分支，一个 PR 解决一个明确问题。
2. 在 `core/` 放跨版本业务逻辑与本机读取操作，在 `public/` 放界面和浏览器交互。浏览器端不要导入仅在 Node.js 中可用的模块。单文件构建器支持单行具名导入和声明式导出。
3. 附上相关测试。涉及存储结构时，请保留旧格式样例，验证升级、回滚保护和重复导入。涉及读取范围时，检查预览、正式读取和导出的边界。
4. 在 PR 中写明实际运行过的检查、未验证环境和用户可见变化。所有示例请使用虚构资料，界面改动可附截图。

## 制作发行文件

需要 Python 3.9+ 和 Node.js 22+。运行 `python tools/release.py` 会重新构建 HTML，在 `dist/release/` 产出完整 ZIP、独立 HTML 和校验清单。运行 `python tools/release.py --verify` 可从头核对文件与当前源码是否一致。

完整 ZIP 只收录 [文件清单](tools/release-files.txt) 中的源码、文档和样例，另附构建好的 HTML 与快速入门。增加运行模块、测试或文档时同步检查清单。把真实数据放在仓库以外，避免一同分发。

版本号来自 `package.json`。更新版本时同步锁文件、[更新记录](CHANGELOG.md)和 `docs/releases/` 下的对应说明，将新说明加入文件清单。GitHub Actions 工作流只做检查和构建，不会推送标签或创建公开 Release。

[项目结构与验收记录](docs/协作与验收.md) · [后续计划](docs/后续计划.md)
