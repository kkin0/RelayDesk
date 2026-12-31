# RelayDesk · 接续

A local-first workspace for returning to unfinished projects. Find the last decision, inspect changed files, and turn a short note into a handoff for a teammate or a coding assistant. The interface is currently in Simplified Chinese.

[简体中文](README.md) · [Release notes](docs/releases/v1.0.1.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

![RelayDesk showing a fictional hiking notebook, open tasks, changes, a next step and activity](docs/assets/overview.png)

## Try it

Download the HTML asset from **Releases** and open it in Chrome or Edge. No account, install, or API key is required. The portable app uses IndexedDB and can read a folder you select. It does not read Git history.

1. Start with the fictional hiking project **山野手记**. Open **项目线索** to turn a comment or Markdown checkbox into a task.
2. Press **N** to write a note. Use **下一步** to leave a concrete next step.
3. Press **H** to prepare a handoff. Review the text before copying it. Use **整理回复** to preview a reply and choose the tasks or notes to keep.
4. Under **数据管理**, choose **导入备份** to try the [project's own development record](examples/接续开发档案.json). Choose **导出备份** to save your workspace as JSON.

## Run the local server

For Git history and daily backups, extract the full ZIP and open `启动接续.cmd` on Windows, or run these commands from the source directory. Node.js 22 or newer is required. Git is optional. There are no third-party runtime dependencies.

```sh
node tools/check.mjs
node server.mjs --open
```

The default address is `http://127.0.0.1:48635/`. Use **Ctrl+C** to stop the server. To create the portable app from source, run `node tools/build.mjs` and open `dist/接续工作台.html`. The source archive from GitHub does not include a prebuilt HTML file.

## Privacy and limitations

- Only select trusted projects. Folder previews, task extraction and reports run locally. The app does not send handoffs to any assistant. Review text and paths before sharing.
- The local server and portable app use separate stores. Back up your data before switching browsers, moving the HTML file or clearing browser storage. Backups are readable JSON and may contain private information.
- Folder comparisons use relative paths, file sizes and modification times. They can miss edits that preserve both metadata fields. Snapshots cannot restore the original files. Reply extraction is rule-based and needs your review.

See the [Chinese guide](docs/使用指南.md), [contributing instructions](CONTRIBUTING.md), and [release history](CHANGELOG.md).
