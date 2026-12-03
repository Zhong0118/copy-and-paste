# Copy & Paste 1.0.0 维护调研

2026-12-03 · macOS · 源码 `219467b`。建议先修可能改写用户数据的两条路径，同时定位「只选中就提示已复制」。快捷键和搜索各有可以用自动化测试固定下来的失败场景。发布功能先做手动检查版本，内存优化先用合成历史对照测量。

上游标注发行包对应提交 `a806fd1`。从这个提交到本地 HEAD 的 Git 差异只有 README 和配图。本机运行中的应用标示版本 1.0.0，以下进程测量来自这个已安装版本。局部验证执行了项目函数，使用模拟 IPC 和独立命名的 macOS 剪贴板。此次仅新增调研报告，未运行完整测试套件、注册系统快捷键或读取个人剪贴板正文和历史库。[上游发行说明](https://github.com/ChongWang0407/copy-and-paste/releases/tag/v1.0)

## 只选中文字，胶囊却显示上一次复制

**关键观察是历史记录是否也在同一时间更新。** 当前监听器每 80 ms 比较一次通用剪贴板的 `changeCount`，有变化才通知采集线程；胶囊取本次分发条目的内容。源码里没有从「选中文字」直接调用复制提示的路径。Apple 对这个计数的定义是剪贴板所有权变化。用独立的 AppKit 剪贴板连续写同一条合成文本，读到的内容相同，计数从 1 变为 2。因此序号变化本身无法证明用户主动复制了新文本。[监听器](../../src-tauri/src/services/clipboard_listener.rs#L43) · [条目分发](../../src-tauri/src/services/clipboard/pipeline.rs#L601) · [Apple NSPasteboard.changeCount](https://developer.apple.com/documentation/appkit/nspasteboard/changecount)

| 复测观察 | 值得查的代码路径 | 对应的修复或验证 |
|---|---|---|
| 旧文本 A 回到历史首位，或活动时间更新，同时弹出 A | 如果某个应用重新写入同样的 A，同指纹的两秒去重窗口过后，A 可以再次被处理；去重阶段也可以复用已有 ID。来源图标取采样时的前台应用，单凭图标无法确定写入者。 | 比较采集前后的序号、自写标记和条目 ID；保留用户间隔一段时间主动再复制 A 的行为。[去重窗口](../../src-tauri/src/services/clipboard/mod.rs#L296) · [复用旧条目](../../src-tauri/src/services/clipboard/pipeline.rs#L402) |
| 最新历史仍是 B，胶囊却在 B 之后显示 A | 每个提示独立开线程准备图标或缩略图，到了主线程才分配显示序号。慢 A 有机会晚于快 B 显示。 | 在捕获时编号，用合成慢 A、快 B 验证较旧结果不能覆盖新胶囊。[异步准备](../../src-tauri/src/app/capsule.rs#L307) · [呈现时分配序号](../../src-tauri/src/app/capsule.rs#L359) |

反馈中没有确切的应用名称，也无法确认此前是否从历史面板粘贴。这个现象仍待复现。

复测可以从系统「文本编辑」开始。复制无敏感内容的 A，等提示消失，仅选中不同的 B，观察胶囊和历史，再显式复制 B 作对照。第二轮先从历史面板粘贴 A，再重复选择 B。若需要诊断，记录时间、读前后序号、内部写入标记、条目 ID 和呈现顺序即可。

Maccy 也轮询剪贴板，并给自己的写入附加标记。这里可以借鉴按写入来源识别内部操作。当前项目已经识别自己的快照恢复，但普通回贴另用内容指纹和十秒窗口，用户刚贴过 A 再主动复制 A 时可能漏记。单纯延长去重窗口会加重这种情况。[Maccy 监听实现](https://github.com/p0deje/Maccy/blob/master/Maccy/Clipboard.swift) · [本项目的自写过滤](../../src-tauri/src/services/clipboard/mod.rs#L488)

## 快捷键到底支持哪些组合

「三键组合不生效」来自评论区反馈。具体按键、录制时的显示和保存后的唤醒结果均未知。下表的 ⌘⇧V 是调研选取的测试用例。正式注册失败后仍显示新值的问题已经独立复现，能否解释原评论仍待验证。

| 输入 | 实际录制函数 + 合成键盘事件的结果 |
|---|---|
| ⌘⇧V | 得到 `Shift+Command+V`。项目锁定的底层解析器接受；本机系统占用和实际唤醒待测。 |
| ⌘⇧，一直没有按普通键 | 控件继续等待。 |
| 按住 ⌘，先按 A 再按 B | 第一枚普通键已完成录制，只得到 `Command+A`。 |
| ⌘+退格 / ⌘+Esc | 分别清空 / 取消。控件先检查删除和退出，再检查修饰键。 |

可向用户明确显示「一个普通键，可加多个修饰键」。这和实现一致，也给出了判断具体三键组合的办法。[录制控件](../../src/features/settings/components/controls.tsx#L159) · [锁定版 global-hotkey 解析器](https://github.com/tauri-apps/global-hotkey/blob/2a620bf3852008b568f6d36c2baedcc3dd0822f2/src/hotkey.rs#L168-L230) · [macOS 注册实现](https://github.com/tauri-apps/global-hotkey/blob/2a620bf3852008b568f6d36c2baedcc3dd0822f2/src/platform_impl/macos/mod.rs#L83-L129)

**已复现的缺陷是失败后界面仍显示新快捷键。** 给实际设置函数注入「预检成功、正式注册失败」，观察到先发起保存，再发起注册；错误提示出现后，界面值和模拟持久化值仍为新组合。后端也先改内存设置，再注销旧绑定并重注册。建议把注册和保存收口到同一操作，失败时保住旧绑定和旧显示值。另有一处规则不一致：为保护系统粘贴，正式注册会跳过单独的 ⌘V，但预检仍可能接受它。默认 `⇧Z` 又与输入大写 Z 共用按键，维护版可在首次设置时提示这一取舍。[设置提交](../../src/features/settings/components/SettingsPage.tsx#L97) · [后端注册](../../src-tauri/src/app/commands/hotkey_cmd.rs#L76) · [保留系统粘贴](../../src-tauri/src/app/commands/hotkey_cmd.rs#L34) · [默认值](../../src-tauri/src/database.rs#L231)

## 另外四个影响日常使用的问题

| 优先级 | 触发条件与后果 | 建议与验收 |
|---|---|---|
| 高 · 批量粘贴覆盖新复制 | **源码确认条件。** 批量开始时保存旧剪贴板并暂停监听，步骤间等 350 ms，最后再等 450 ms，直接恢复旧快照。如果用户在最后这段时间复制了新内容，新值可被旧快照覆盖。 | 只在剪贴板仍属于本次内部写入时恢复。独立剪贴板夹具插入一次外部写入，结束后应保留新值；无人打断时应照常恢复。[批量粘贴](../../src-tauri/src/services/clipboard_ops.rs#L517) |
| 高 · 全文读取失败仍能覆盖原文 | **源码确认条件。** 历史列表把长文本截为 2,000 字符加标记。编辑器获取全文失败会悄悄回退到列表内容，非空就可保存。如果读取暂时失败但随后写入成功，截断文本会覆盖原记录。 | 获取全文失败时保留预览并提供重试，成功前禁用覆盖和保存后粘贴。以 3,000 字符、末尾带校验标记的记录注入一次读取失败，确认原文仍完整。[列表截断](../../src-tauri/src/app/commands/history_cmd.rs#L114) · [编辑器回退](../../src/features/edit/EditPanel.tsx#L28) · [保存](../../src/features/edit/EditPanel.tsx#L64) |
| 中 · 搜索加分类会显示假空结果 | **实际前端函数、模拟 IPC 已复现。** 搜索先跨类型取最近 300 个匹配，再在前端筛类型，并关闭分页。让前 300 条匹配都是文字、第 301 条是命中的图片，「图片」筛选显示 0 条，也不能翻页。 | 搜索请求带上类型，在数据库和会话两路都先筛类型，再排序、分页。用同一夹具验收，应返回这张图片。[搜索请求](../../src/features/app/useHistory.ts#L40) · [前端筛选](../../src/features/app/useHistory.ts#L135) · [数据库排序和上限](../../src-tauri/src/infrastructure/repository/clipboard_repo.rs#L1419) |
| 中 · 浏览到 1,000 条后刷新会断页 | **实际前端函数、模拟后端上限已复现。** 1,301 条合成记录，翻到 1,040 条时仍可加载；触发保留已读条数的刷新后，只剩 1,000 条且不再加载。前端从头请求 1,041 条，后端每次最多返回 1,000 条。 | 刷新可见页或分段重拉，让分页显式返回是否还有数据。滚过 1,000 条后触发 `clipboard-changed`，仍应能翻到第 1,301 条。此路径影响可见列表，数据库记录仍在。[刷新逻辑](../../src/features/app/useHistory.ts#L49) · [后端上限](../../src-tauri/src/app/commands/history_cmd.rs#L84) |

## 内存应该先优化哪里

本机 arm64、macOS 27.0.1、应用运行约两天。通过系统报告的负责进程或父进程关系筛选 WebKit 服务，再用 `footprint --noCategories` 逐进程采样。这里记录物理内存占用（physical footprint），单位 MiB。采样时没有控制窗口状态、内容组成或使用历史。各进程的历史峰值可能发生在不同时刻。

| 进程 | 采样时 | 该进程生命周期峰值 |
|---|---:|---:|
| Copy & Paste 主进程 | 134.7 | 471.5 |
| WebKit WebContent ① | 164.8 | 489.7 |
| WebKit WebContent ② | 152.8 | 156.5 |
| WebKit GPU | 25.2 | 193.0 |
| WebKit Networking | 7.4 | 8.8 |

**第一轮先测两个 WebView。** 主窗口关闭时隐藏，启动时还会创建一个初始隐藏的胶囊 WebView。两份 WebContent 此次各自都超过 150 MiB，足以把这项对照排在第一。当前无法把某个 PID 直接标为胶囊，也无法从这次采样推算节省量。在隔离数据目录比较「当前行为」和「首次提示时创建，无提示时不创建」，同时记录冷启动、关闭主窗口后稳定值和首条提示延迟。[启动逻辑](../../src-tauri/src/app/setup.rs#L145) · [胶囊窗口构建](../../src-tauri/src/app/capsule.rs#L487) · [WebKit 进程模型](https://docs.webkit.org/Deep%20Dive/Architecture/WebKit2.html)

**第二轮测图片冷缓存峰值。** 磁盘已有缩略图缓存，图片卡片最长边 800 像素，列表也已经虚拟化。冷缓存路径会完整解码原图再缩小，不同图片各自进入阻塞任务，侧栏预览直接加载原图。以 3,840 × 2,160 的 RGBA8 图为例，单份像素缓冲约 31.6 MiB，缩到 800 × 450 约 1.37 MiB。这个估算只说明解码尺寸的量级。先比较限制同时解码张数，再比较 Apple ImageIO 从图源直接生成缩略图；保留 EXIF 方向、透明度和打开原图的能力。[缩略图实现](../../src-tauri/src/app/commands/thumbnail_cmd.rs#L267) · [侧栏原图](../../src/features/preview/PreviewPanel.tsx#L14) · [Apple WWDC18 图像内存与降采样](https://developer.apple.com/videos/play/wwdc2018/416/)

**本机做了一组缩略图对照。** 用同一份优化编译的 Swift 程序、同一张合成 3,840 × 2,160 JPEG，两条路径各运行三个独立进程，交替测试，最终都实际绘制为 800 × 450。用 macOS `/usr/bin/time -l` 读峰值 physical footprint。ImageIO 立即解码整图后用 Core Graphics 缩放，三次中位数为 **66.7 MiB**；ImageIO 直接创建指定尺寸的缩略图，中位数为 **9.3 MiB**（三次约 7.9–9.4 MiB）。这证明该方法在这张 JPEG 上值得接入试验。整图对照也使用 Apple 解码器，仓库实际使用 Rust `image`，应用级收益、其他格式和画质仍需单独验证。

**第三轮测历史列表的长期留存。** 每页 80 条，虚拟列表约束的是挂载到屏幕的卡片，React 数组仍保留已翻过的所有页；非搜索状态下新复制也会继续进入数组。数据库查询会先读正文和 HTML，再在命令层截断。优先让列表只取展示所需字段，详情继续按 ID 取全文；如果稳定占用仍随页数增长，再做带滚动定位的有限页缓存。Maccy 2.7.0（2026-07-28）也专门优化了不必要的历史读取、图片解码缓存和长文本展示，发行说明没有给出可移植的内存指标。[前端留存](../../src/features/app/useHistory.ts#L71) · [列表行处理](../../src-tauri/src/app/commands/history_cmd.rs#L110) · [Maccy 2.7.0 发行说明](https://github.com/p0deje/Maccy/releases/tag/2.7.0)

复测使用同一发布构建、隔离历史库和合成数据。分别测空库隐藏、连续复制长文本、翻 13 页、滚动一批不同的 4K 图、反复打开和关闭原图；图片区分冷暖缓存。每组重复三轮，记每进程峰值、关闭后 30–60 秒稳定值、首条提示和打开列表的 p95 延迟。用 Instruments 的 VM Tracker 与 Allocations 标记各阶段，再判断哪里值得改。这次采样尚不能判断内存泄漏。[Apple WWDC24 内存分析](https://developer.apple.com/videos/play/wwdc2024/10173/)

## 检查更新与维护版发布

截至 2026-12-03，你的 fork 公开 Releases 为 0，上游为 1。上游于 2026-11-07 发布 `v1.0`，带 DMG 和 SHA256 校验文件。项目配置版本是 `1.0.0`，设置页的 GitHub 按钮和 README 下载入口仍指向原作者。当前没有应用内版本检查、更新清单或 updater 插件。[你的 Releases](https://github.com/Zhong0118/copy-and-paste/releases) · [上游发行页](https://github.com/ChongWang0407/copy-and-paste/releases/tag/v1.0) · [项目链接配置](../../src/shared/config.ts#L2)

1. **先做「检查更新」和「查看发行说明」。** 如果 fork 将独立发版，按钮应查你的稳定 Release。复用本机应用版本，读取 GitHub 最新正式 Release，规范化现有的 `v1.0` 与 `1.0.0` 再比较。有新版时显示版本和发行说明，由用户打开下载页。首版发布前显示「尚无发布版本」，离线或请求受限时显示可重试状态。这个阶段可以继续分发 DMG。[GitHub 最新发行版 API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)
2. **等发布流程稳定，再接应用内安装。** Tauri 官方 updater 支持 GitHub Releases 上的静态 `latest.json`，macOS 需提供匹配架构的 `.app.tar.gz` 和签名，应用内置更新公钥。macOS 对外分发的 Developer ID 签名、公证和更新包签名是两条分别配置的验证链。仓库目前用 ad-hoc 签名并关闭 hardened runtime。旧版已经安装的用户需先手动安装带更新器的版本。[Tauri Updater](https://v2.tauri.app/plugin/updater/) · [Tauri macOS 分发签名](https://v2.tauri.app/distribute/sign/macos/) · [现有打包配置](../../src-tauri/tauri.conf.json#L174)

发第一个 fork 版之前还有一个产品选择：接替原版，还是允许两者并装。当前两者沿用同一 bundle ID 和发布版数据目录；若计划并装，需要同时设计独立应用标识、数据路径和用户主动迁移，避免两个版本共享历史。[应用标识](../../src-tauri/tauri.conf.json#L5) · [数据目录](../../src-tauri/src/app/data_directory.rs#L11)

## 适合继续发展的功能

- **临时暂停记录并自动恢复。** 现有设置支持按应用忽略和关闭持久化，关闭持久化后仍会保留会话历史。可在菜单栏增加「暂停 15 分钟／直到恢复」，明确显示状态；恢复时从当前剪贴板序号开始，避免补录暂停期间的内容。后端已有供录制快捷键和批量粘贴使用的暂停状态，用户主动暂停需要独立记录，避免内部操作结束时误恢复。[已有设置](../../src/locales.ts#L264) · [录制期间的暂停](../../src-tauri/src/app/hooks/mod.rs#L11) · [批量粘贴期间的暂停](../../src-tauri/src/services/clipboard_ops.rs#L485)
- **让网页富文本的远程配图下载可选。** 复制带网络图片的 HTML 时，当前实现可以在采集线程中下载并保存配图；单个请求限制 4 秒、8 MiB。等待期间监听器会合并待采集事件，快速连续复制时中间内容可能错过。优先提供「仅保留文字和已有本地内容／保留网页配图」的选择；需要保真时先保存文本，再异步补图。验收时用慢图源加连续 A、B、C 三次复制，检查历史完整性和出网行为。[网络图片处理](../../src-tauri/src/services/clipboard/utils.rs#L96) · [富文本管线](../../src-tauri/src/services/clipboard/pipeline.rs#L303) · [采集事件合并](../../src-tauri/src/services/clipboard_listener.rs#L7)

后续变更可复用现有快测入口 `npm test -- src/shared/lib/hotkeyKey.test.ts src/capsule/capsuleText.test.ts`、`npm run test:rust -- history`、`npm run test:rust -- thumbnail`。这些现成用例覆盖键位映射、文案和部分后端逻辑。上面的失败注入、深分页和 macOS 端到端事件顺序仍需各自的回归用例。
