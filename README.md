# 进度舱桌面版

进度舱是一款本地优先的任务进度、DDL 与多分支学习路线桌面小组件。数据只保存在本机浏览器中，无需账号，也不会上传。

## 功能

- 自定义任务当前值、目标值与单位，自动换算百分比。
- 支持进度条、圆环和数字显示。
- 可直接拖动进度，也可点击数值进行精确输入。
- DDL 月历与倒计时视图，事件日期使用醒目标记。
- 悬停“最近 DDL”标题，在一个日历中预览全部 DDL。
- 创建串行或并行的多分支学习路线，并逐项标记完成。
- 普通桌面窗口，不会始终浮在其他软件之上。
- 支持安装为 PWA 并离线使用。

## Windows EXE 安装（推荐）

1. 从 [Releases](https://github.com/ririririse/progress-dock-desktop/releases) 下载 `Progress-Dock-Setup-1.1.0.exe`。
2. 双击 EXE，选择安装目录并完成安装。
3. 安装程序会创建桌面和开始菜单快捷方式。
4. 启动后无需 Node.js，也无需保持命令窗口运行。

当前安装包尚未购买代码签名证书；如果 Windows SmartScreen 显示未知发布者，请先核对文件来自本仓库的 Release，再选择“更多信息 → 仍要运行”。

## Windows ZIP 安装（备用）

1. 从 [Releases](https://github.com/ririririse/progress-dock-desktop/releases) 下载 `Progress-Dock-Windows-v1.0.0.zip`。
2. 将压缩包完整解压到固定文件夹，不要直接在压缩包内运行。
3. 双击 **安装进度舱.cmd**。
4. 安装程序会检查 Node.js、安装运行组件、构建软件，并在桌面创建 **进度舱** 快捷方式。
5. 以后双击桌面快捷方式即可启动。

首次安装需要联网。如果电脑没有 Node.js，安装程序会尝试通过 Windows `winget` 自动安装 Node.js LTS。

## 使用说明

- 启动后会出现一个命令窗口和一个独立应用窗口；保持命令窗口运行。
- 关闭命令窗口即可结束本地服务。
- 在主界面点击 **安装到桌面**，可进一步安装为 Edge/Chrome PWA。
- 点击 **小组件** 会在桌面右下角打开紧凑窗口；它会被其他应用正常遮挡，不会始终置顶。

## 开发

```powershell
npm install
npm run dev
```

生产构建：

```powershell
npm run build
npm run start
```

## 隐私

任务、DDL 和学习路线保存在浏览器 `localStorage` 中。本软件不提供网络同步，也不会修改本地笔记文件。

## 许可证

MIT
