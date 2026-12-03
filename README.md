<div align="center">
  <img src="assets/icon.png" width="96" height="96" alt="AntigravityNetCheck Icon" />
  <h1>Antigravity 网络与模型健康预检器</h1>
  <p><strong>在启动 Google Antigravity 前，一键无痕检测登录准入、代理分流一致性及 Gemini 模型流式连接健康度</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square" alt="Platform" />
    <img src="https://img.shields.io/badge/Runtime-Node.js%2018%2B%20%7C%20.NET%20WPF-339933?style=flat-square" alt="Runtime" />
    <img src="https://img.shields.io/badge/Zero--Risk-100%25%20No%20Token%20Touch-10B981?style=flat-square" alt="Zero Risk" />
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="License" />
  </p>
</div>

---

## 界面预览

![UI Preview](assets/ui-preview.png)

---

## 为什么需要这款工具？

在使用 **Google Antigravity** 时，许多网络与登录异常往往发生在客户端启动后的黑盒阶段：
- **仅开系统代理未开 TUN 虚拟网卡**：浏览器授权走代理节点，而客户端后台守护进程直连或跨区，导致一直卡在 `Signing in...` 或触发跨区风控。
- **节点地区受限或广播 IP 漂移**：部分受限国家/地区或被 Google 定位数据库判入受限区的机房广播 IP，启动即报 `UNSUPPORTED_LOCATION`（地区不可用）。*（v1.2.0 已同步支持中国香港 `HK` 与中国澳门 `MO`，并升级为官方门户实时动态准入识别）*
- **共享节点被 Google 限流 / 证书劫持**：节点触发 `429 / Sorry` 验证码，或企业防火墙/安全软件重签名 TLS 证书导致内置运行时握手失败。
- **HTTP/2 多路复用被降级**：普通测速看似延迟低，但代理将协议降级为 `HTTP/1.1` 或高抖动丢帧，导致模型对话与代码补全频繁卡顿断流。

**`AntigravityNetCheck`** 专为**客户端启动前**设计：双击即可在数秒内完成全链路体检并给出明确评分与修复建议，达标后可一键拉起 Antigravity。

---

## 🛡️ 零风控无痕安全设计（不破坏、不受 Google 风控影响）

本工具严格遵循无侵入原则，确保检测过程本身**绝不触发或加剧 Google 账号风控**：

1. **零凭证接触**：完全不读取、不解密、不复制本地 `%APPDATA%` 或 `~/.gemini` 中的任何 OAuth Token、Cookie 或会话文件，彻底杜绝并发刷新令牌或指纹不一致引发的掉登录。
2. **零登录模拟**：不向 Google 登录接口提交任何账号或模拟授权请求；仅验证标准 DNS、TCP、TLS 1.3 官方证书链（核验 `Google Trust Services` 签发机构）及与浏览器一致的 `generate_204` 连通探针。
3. **HTTP/2 传输层 `PING` 帧测量**：在单条标准 TLS + HTTP/2 (`h2`) 连接上发送协议原生 `PING` 帧，**零模型额度消耗**即可精准测量 `cloudcode-pa.googleapis.com`、`daily-cloudcode-pa.googleapis.com`、`generativelanguage.googleapis.com` 的真实流延迟、抖动与丢帧率。
4. **内置防刷冷却保护**：自带最小重测间隔保护，防止短时间连续高频点击产生异常连接峰值。

---

## 核心功能

- **高分屏原生桌面窗口**：基于 Windows 原生 WPF 构建（支持 Per-Monitor DPI V2 缩放），零第三方 npm 包依赖。
- **实时滚动过程日志**：毫秒级展示路由扫描、代理/TUN 通道比对、TLS 证书核验、首包耗时（TTFB）及每次 HTTP/2 `PING` 采样数组；支持跨节点连续对比记录与一键 **「🗑️ 清除消息」**。
- **代理协议智能适配**：自动识别 Windows 系统代理（支持 HTTP 与 SOCKS5 自动回退，无缝兼容 Clash / Mihomo / v2rayN / Sing-box）及各类 TUN 虚拟网卡。
- **可选真实流式吐字实测**：支持在「⚙️ 检测设置」中选填独立的 Google AI Studio `GEMINI_API_KEY`（与 Antigravity 个人账号完全隔离），自动优选最新一代可用 Flash 模型实测 **首字响应耗时 (TTFT)** 与**流式吐字速率**。
- **一键联动启动客户端**：自动扫描本机 `Antigravity.exe` 安装路径（支持注册表与自定义路径记忆），支持「检测达标自动启动」与「启动时同步代理环境变量（修复非 TUN 模式分流隐患）」。

---

## 环境要求

- **操作系统**：Windows 10 / Windows 11 (x64)
- **运行环境**：已安装 [Node.js](https://nodejs.org/)（建议 `v18+` / `v20+` / `v22+`，用于驱动底层 `node:http2` 与 `node:tls` 诊断引擎）

---

## 快速使用

1. 下载本仓库（或从 **Releases** 下载解压便携包）。
2. 在启动 Antigravity 之前，直接双击运行 **`AntigravityNetCheck.exe`**。
3. 程序默认自动开始检测（约 5~7 秒完成），查看顶部三张核心状态卡片及下方详细滚动日志：
   - **绿灯（健康就绪）**：点击右下角 **「🚀 一键启动 Antigravity」** 即可安心使用。
   - **黄灯 / 红灯**：对照日志中的具体提示切换支持地区纯净节点（如中国香港 `HK`、中国澳门 `MO`、中国台湾 `TW`、新加坡 `SG`、日本 `JP`、欧美等）或开启代理软件的 **TUN 模式**，再点击右上角 **「⚡ 一键重新检测」**。

> **隐私说明**：你在「⚙️ 检测设置」中填写的自定义路径或可选 API Key 仅保存在本地运行目录的 `config.json` 中（已被 `.gitignore` 忽略），点击「📋 复制结果」时也会自动对公网 IP 后两段做脱敏处理。

---

## 从源码编译

本仓库无需安装庞大的 Visual Studio，直接调用 Windows 系统自带的 `.NET Framework` 编译器即可一键重新生成 `AntigravityNetCheck.exe`：

- **方式一（双击脚本）**：直接双击仓库根目录的 **`build.bat`**。
- **方式二（PowerShell 命令行编译并打便携包）**：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1 -PackageZip
  ```

---

## 目录结构

```text
antigravity-netcheck/
├── .github/workflows/build.yml  # GitHub Actions 自动编译校验与 Release 打包工作流
├── assets/
│   ├── app.ico                  # 多尺寸 Windows 原生程序图标
│   ├── icon.png                 # 窗口内嵌高清圆角图标
│   └── ui-preview.png           # 软件界面预览图
├── engine/
│   └── checker.mjs              # 零依赖 Node.js HTTP/2 & TLS 无痕网络诊断引擎
├── scripts/
│   └── build.ps1                # PowerShell 编译与便携压缩包构建脚本
├── src/
│   └── Program.cs               # Windows 原生 WPF 桌面窗口与启动器源码
├── AntigravityNetCheck.exe      # 预编译独立桌面可执行文件
├── build.bat                    # 一键重编译批处理入口
├── config.example.json          # 配置文件结构示例
├── LICENSE                      # MIT 开源协议
└── README.md                    # 项目说明文档
```

---

## License

本项目基于 [MIT License](LICENSE) 开源。
