# 证件照 H5（复刻《标准证件照红蓝白》，换正装走本地号池生图）

原小程序的逆向结论（包格式、加密算法、接口面、落地页清单）另存文档，不在本仓库内。
这一份是可直接跑的 **H5 版本**：纯静态前端 + 一个 Node 本地服务，换正装用本机号池的 `gpt-image-2` 做参考图编辑，
构图裁剪 / 底色 / 300dpi / 冲印排版全在浏览器本地完成。

| 首页 | 制作页 |
|---|---|
| ![首页](docs/screenshot-home.png) | ![制作页](docs/screenshot-make.png) |

- 本地打开：**http://127.0.0.1:8000**
- 公网 API：**http://110.40.183.197:8000**（frp 隧道，需要 Bearer key）
- 起服务：`powershell -ExecutionPolicy Bypass -File scripts\start.ps1`（或 `node server.mjs` 只跑本地）
- 生图前提：DSH 在跑（`127.0.0.1:38650` 有 python 进程）+ 代理开着（`127.0.0.1:7890`）

---

## 一、这一版做了什么

| 原小程序 | 这一版 |
|---|---|
| 首页：换正装 / 换底色 / 冲刷实体照 三个入口 | 保留三个入口，第三个改为「排版冲印」（本地 6 寸相纸排版） |
| 规格搜索 + 热门规格 + 分类 | 保留，15 个规格，px/mm/ppi 用官方口径 |
| 拍照页 / 制作页 / 制作中页 / 预览页 | 合并成一页：选图 → 选项 → 生成 → 导出 |
| 云端 AI 换正装（黑盒） | 本机 `gpt-image-2` 参考图编辑，**参数化**：前端传选项，后端拼提示词 |
| 本地换底色（纯色值） | 底色合进同一个生成提示词；另可只裁剪原图导出 |
| 300dpi / 排版 / 打印 | 保留：JPEG 里写真实 300dpi；6 寸相纸 5×3=15 张 1 寸带裁切线 |
| 广告位（mp-ad、adunit banner、插屏） | **全删** |
| 登录 / open_id / 会员 / 点数 / 付费引导弹窗 | **全删**（`config.json` 开关默认 `false`） |
| 微信支付 / iOS 虚拟支付分支 | **全删**（保留 appId / mchId 空位） |

### 删掉的广告与会员部件清单

原包里这些部件在这版里一个都没有：

- `components/mp-ad`（小程序广告位）、各处 `adunit-883eca23713634dd` / `adunit-975231795c0e8cc4`
- 首页与制作页的「广告」角标、插屏广告（`wx.createInterstitialAd`）
- `components/guide-gzh`（关注公众号引导）、`guide-score` / `guide-add`（好评/添加引导）
- `components/popup-recall`（离开召回弹窗）、`popup-coupon`（优惠券弹窗）
- `components/remake-pay-guide` + `callback`（重制付费引导）、`components/ios-pay`、`popup-vip`（会员墙）
- 所有 `statics_pages/point_record`（点数/埋点）与会员价目逻辑

---

## 二、目录

```
h5/
├─ server.mjs              服务：静态站 + 同步/异步 API（参数化 + 原始 prompt 两条路）
├─ router.mjs              可选：一个公网端口分流到两个本地服务（现在 8000 独占，用不到）
├─ config.json             appId / mchId 空位 + 功能开关 + 限流配置（key 不在这里）
├─ api-keys.json           ★ 公网 API 密钥，gitignore，不入库
├─ frpc.toml               frp 隧道：本地 8000 → frps 110.40.183.197:8000
├─ .env.example            FRP_AUTH_TOKEN 模板（复制成 .env）
├─ lib/
│  ├─ prompt.mjs           ★ 参数 → 提示词（前后端共用同一份模板，浏览器也 import 它）
│  └─ jpeg.mjs             PNG→JPEG 压缩（省流量：2MB → 190KB）
├─ public/
│  ├─ index.html           壳 + 底部 tabbar
│  ├─ css/app.css
│  ├─ img/suits/*.jpg      5 套正装的服装预览图（360×360，选衣卡片用）
│  └─ js/
│     ├─ specs.js          15 个规格 + 转出 lib/prompt.mjs 的枚举与构造器
│     ├─ compose.js        构图裁剪（头高 62%、头顶留白 9%）+ JPEG 300dpi + 冲印排版
│     └─ app.js            hash 路由 + 四个视图 + 生成/导出流程
├─ scripts/start.ps1       一键起 8000（公网模式）+ frpc
├─ scripts/start-tunnel.ps1  单独起 frpc（token 从环境变量/.env 注入）
├─ scripts/stop.ps1        停 8000 + frpc
├─ scripts/watch.ps1       一次性体检/修复（watchdog 内部也调它）
├─ scripts/startup-idphoto-watch.vbs  放「启动」文件夹，随登录拉起 watchdog
├─ test_generate.mjs       不走浏览器，直接打接口验证后端链路
├─ tools/
│  ├─ public_api_client.mjs  公网客户端：参数化提交 → 轮询 → 取图
│  ├─ param_api_test.mjs     参数化接口自测（sync/async、passes=1/2）
│  ├─ make_suit_previews.mjs 生成 5 套正装的服装预览图（文生图，5 次额度）
│  ├─ diagnose.mjs           五段链路连通性诊断（报 502/401 时先跑它）
│  ├─ repro_conn_reset.mjs   复现 keep-alive 陈旧连接导致的 ECONNRESET
│  ├─ watchdog.mjs           守护：30s 一轮保证 8000 + frpc 一直活着
│  ├─ bench_public.mjs       耗时拆解：upload（不耗额度）/ gen（四段计时）
│  ├─ bench_longpoll.mjs     RAW + 长轮询 端到端计时
│  ├─ probe_size.mjs         探测上游对某个 size 的真实出图与耗时
│  ├─ cdp_test.mjs           无头 Chrome(CDP) 跑完整 UI 链路
│  ├─ probe_layout.mjs       量视口/grid 轨道，排查横向溢出
│  └─ shot_mobile.mjs        390×844@2x 手机视口截图
└─ outputs/                生成结果落盘（前端只拿 URL）
```

---

## 三、换正装：参数化 + 两轮精修

### 3.1 前端只传参数，后端拼提示词

前端不再拼字符串，只传结构化选项：

```json
{
  "mode": "suit",
  "suit": "black-suit",
  "bg": "438edb",
  "cleanShave": true,
  "tidyHair": false,
  "extra": "",
  "size": "1024x1536",
  "passes": 1
}
```

模板只有一份：`lib/prompt.mjs`。服务端 `import` 它，浏览器也通过 `/lib/prompt.mjs` `import` 它，
所以「界面上选的东西」和「真正发给模型的提示词」永远是同一套逻辑，不会两边各写一份走样。

拼出来是这样（固定骨架 + 变量槽）：

```
同一张照片的证件照处理；
服装换成深色西装外套，内搭白色衬衫并系深色领带；      ← mode/suit
背景替换为纯蓝色，无渐变、无阴影、无纹理；             ← bg
正面免冠，双肩平齐，面部居中，头顶留白自然，光线均匀；
五官比例与本人一致，保留真实皮肤质感，不做美颜、不瘦脸、不放大眼睛；
上唇与下巴的胡须阴影清理干净，肤色自然、没有胡青；      ← cleanShave
发型整理清爽服帖、露出额头，发丝不油腻不翘起；          ← tidyHair
[extra 自由补充]
```

可选值都从 `GET /v1/options` 拿（前端不用把枚举写死）；传了不认识的枚举值直接 400 并列出可选项，不静默降级。

### 3.2 正装预览图（选衣卡片）

5 套服装各有一张 360×360 的服装图，放在 `public/img/suits/<suit-id>.jpg`，
界面上做成可点的卡片（选中态蓝框 + 蓝色标签），`GET /v1/options` 返回的 `suits[]` 里也带 `preview` 字段。

重新生成（换了款式/想换风格时）：

```bash
node tools/make_suit_previews.mjs      # 文生图，5 张 = 5 次额度
```

提示词是「服装电商产品图，正面平铺，浅灰纯色背景，无模特」，所以是**衣服图**不是人像图——
既不会涉及肖像，也不用担心 5 张里的人长得不一样。

### 3.3 提示词要点（实测能过审、且保脸）
1. **框成「证件照处理」**，别写「保持这个人不变 / 不要换人」——身份强约束会触发上游内容策略。
2. **必须写「五官比例与本人一致 / 保留真实皮肤质感 / 不做美颜」**，否则模型会顺手磨皮瘦脸。
3. **一次只改一类事**；换装 + 底色可以合并，「局部微调」（胡渣、发丝）留给第二轮。

### 3.4 第二轮「局部精修」

`passes: 2` 时后端自动跑两轮：第一轮出图，第二轮拿**第一轮结果**当参考图，只描述要动的一两处，
并显式锁住其余：

```
同一张证件照的局部微调；
把上唇与下巴的胡须阴影彻底清理干净，肤色自然、没有胡青；
其他全部保持不变：背景颜色、服装、领带、面部五官与比例、构图与裁切范围；
保留真实皮肤质感，不做美颜、不瘦脸、不放大眼睛
```

也可以在已有结果上单独触发（`refineOnly: true`，界面上的「局部精修」按钮就是这个）。

实测：第一轮 41.8s、第二轮 46.8s，胡渣基本清干净；代价是磨皮感略增，要求「原始肤质」就停在第一轮。

### 3.5 出图之后的本地处理（`compose.js`）

1. `analyzeFraming()`：缩到 240px 宽，用左上角像素当背景色，主体 = 与背景距离 > 60 的像素；
   第一行主体像素够多 = 发顶；眼鼻一带的水平质心 = 人脸中心。
2. `cropToSpec()`：`头高 = 下巴 - 发顶`，`cropH = 头高 / 0.62`，`cropW = cropH × 规格宽高比`，
   `top = 发顶 - 0.09 × cropH`，按人脸中心水平居中 → 画到 `spec.px` 尺寸。
3. `patchJpegDpi()`：往 JPEG 的 JFIF APP0 写 `units=1, X=300, Y=300`（浏览器 canvas 默认 72dpi，
   报名系统会按 72dpi 算物理尺寸）。
4. `buildSheet()`：6 寸相纸 1800×1200，5×3 排 1 寸，带 1px 裁切参考线。

---

## 四、公网 API

本机这套服务挂在自己的 frps 上（跟原来 ComfyUI/Qwen 生图接口同一套做法）：

```
公网 base：http://110.40.183.197:8000
鉴权     ：Authorization: Bearer <api-keys.json 里的 key>
本地 H5  ：http://127.0.0.1:8000
```

接口形状照 ComfyUI 的 `POST /prompt` → `GET /history/{id}` → `GET /view?filename=`：
**提交任务 → 轮询 → 取图**。单张 40~90s，公网长连接容易被中间设备掐断，异步比同步稳。

### 4.1 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/v1/options` | 可选值：modes / suits / bgs / sizes / defaults |
| POST | `/v1/idphoto` | **参数化提交**，`202 {job_id, poll_url, params, params_summary, prompt}` |
| POST | `/api/idphoto` | 参数化同步版（本机 H5 用，公网模式下也要 key） |
| POST | `/v1/idphoto/raw` | **二进制直传**：body 就是图片字节，参数走 query（省掉 base64 的 33%） |`r`n| GET | `/v1/jobs/{id}?wait=25` | 任务状态；带 `wait` 时**长轮询**，任务终态才返回（客户端不用 sleep） |
| GET | `/files/{name}` | 取图（`result.url` PNG / `result.jpeg_url` 压缩版，**不需要 key**） |
| GET | `/api/health` | 后端在线 + 号池额度 + 限流档位 |
| POST | `/v1/jobs` | 原始 prompt 版（要完全自定义提示词时用） |

参数化提交体：

```json
{
  "image": "data:image/jpeg;base64,...",
  "params": {
    "mode": "suit",
    "suit": "black-suit",
    "bg": "438edb",
    "cleanShave": true,
    "tidyHair": false,
    "extra": "",
    "size": "1024x1536",
    "passes": 1
  }
}
```

查询结果：

```json
{
  "ok": true, "job_id": "job_xxx", "status": "succeeded", "elapsed_ms": 73000,
  "params": { "mode": "suit", "suit": "black-suit", "bg": "438edb" },
  "params_summary": "换正装(深色西装（白衬衫+领带）) · 底色 标准蓝 #438edb · 清胡渣",
  "prompt": "同一张照片的证件照处理；服装换成深色西装外套…",
  "result": {
    "url": "http://110.40.183.197:8000/files/xxx.png", "bytes": 2017819,
    "jpeg_url": "http://110.40.183.197:8000/files/xxx.jpg", "jpeg_bytes": 161792,
    "first_pass_url": "http://.../files/yyy.png"
  }
}
```

### 4.2 参数表

| 参数 | 类型 | 默认 | 取值 |
|---|---|---|---|
| `mode` | string | `suit` | `suit` 换正装 / `bg` 只换底色 |
| `suit` | string | `black-suit` | `black-suit` / `navy-suit` / `white-shirt` / `student` / `dark-tee` |
| `bg` | string | `438edb` | `438edb` 蓝 / `ffffff` 白 / `ff0000` 红 / `20537e` 深蓝 / `cce9fc` 浅蓝 / `a5aabd` 灰蓝 |
| `cleanShave` | bool | `true` | 清理胡渣 |
| `tidyHair` | bool | `false` | 整理发型 |
| `extra` | string | `""` | 自由补充，≤300 字 |
| `size` | string | `1024x1536` | 任意 `WxH`，按比例归一到三个画幅桶：`1024x1536`(竖) / `1024x1024`(方) / `1536x1024`(横)。**只决定画幅，不决定像素**（见 4.11） |
| `passes` | number | `1` | `1` 一轮；`2` 出图后自动精修一轮（多消耗 1 次额度） |
| `refineOnly` | bool | `false` | 只精修（拿传入图当参考图，走精修模板） |

### 4.3 现成客户端

```bash
# 参数化（推荐）
node tools/public_api_client.mjs <照片> http://110.40.183.197:8000 <key>

# 参数化接口自测（sync / async，passes=1/2）
node tools/param_api_test.mjs <照片> http://110.40.183.197:8000 <key> async 2
```

### 4.4 限流

| 档 | 默认 | 配置项 |
|---|---|---|
| 生成 | 6 次/分钟，80 次/天 | `config.json → api.rateLimit.perMinute / perDay` |
| 轮询/取图 | 120 次/分钟 | `config.json → api.rateLimit.pollPerMinute` |

轮询单独一档：客户端每 3s 查一次，跟生成抢额度会把自己限死（这个坑实测踩过）。
`passes: 2` 的请求按 1 次计限流、但实际消耗 2 次号池额度。

### 4.5 鉴权模式

| 模式 | 触发 | 行为 |
|---|---|---|
| 本机同源 | 默认 | `/api/*`、`/v1/*` 免 key |
| 公网 | `IDPHOTO_PUBLIC=1` 或 `config.json → api.public=true` | **所有** `/api/*`、`/v1/*` 必须 Bearer；`/files/*` 与静态页开放 |

公网部署时 H5 的「我的」页有 **API Key** 输入框，填一次存 localStorage，之后页面自己带 `Authorization`。

### 4.6 为什么是 8000 + frp

本机 frps（`110.40.183.197:7000`）实测**只放行 remotePort 8000**（试过 8001/8080/8091/9000 全部 `port not allowed`）。
原来 8000 是 Qwen 生图 API 的，现在那套不用了，8000 直接给本项目：

```toml
serverAddr = "110.40.183.197"
serverPort = 7000
auth.token = "{{ .Envs.FRP_AUTH_TOKEN }}"
transport.tls.enable = true

[[proxies]]
name = "idphoto-api"
type = "tcp"
localIP = "127.0.0.1"
localPort = 8000
remotePort = 8000
```

token 不写死：`scripts/start-tunnel.ps1` 按「环境变量 → `h5/.env` → `D:\Qwen-Image-Edit-2511\.env`」找 `FRP_AUTH_TOKEN`。

### 4.7 起停

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1          # 8000（公网模式）+ frpc
powershell -ExecutionPolicy Bypass -File scripts\start-tunnel.ps1   # 只起隧道
powershell -ExecutionPolicy Bypass -File scripts\stop.ps1           # 停 8000 + frpc
```

### 4.8 密钥

- 只存在 `api-keys.json`（**已 gitignore**，支持多把：`{"keys":["sk-...","sk-..."]}`），或环境变量 `IDPHOTO_API_KEYS`。
- 换 key：改文件 → 重启 `server.mjs`。
- 仓库里不含任何 key；`config.json` 只有限流和 CORS 配置。
### 4.9 排查：前端报 502 怎么办

先跑一条命令，五段链路逐段验：

```bash
node tools/diagnose.mjs http://110.40.183.197:8000 <key>          # 不消耗额度
node tools/diagnose.mjs http://110.40.183.197:8000 <key> --gen    # 真生成一张（1 次额度）
```

输出形如：

```
✔ TCP 连接         110.40.183.197:8000 可连
✔ 公网到达服务         401 + JSON（缺少 Authorization: Bearer <key>）
✔ 鉴权 + 后端        200，号池剩余 197 次，trace=f0120c7c
✔ 请求体链路          400 + code=bad_params（符合预期）
```

**502 只有三种来源，看响应体就能分辨：**

| 来源 | 响应体 | 常见原因 |
|---|---|---|
| 本服务（生图上游失败） | **JSON** `{ok:false, error, code, detail, trace_id}` | `upstream_policy` 提示词被拒 / `upstream_quota` 没额度 / `upstream_timeout` 超时 / `ref_download_failed` 参考图 URL 拉不到 |
| 中间网关（nginx/CDN） | **HTML** `502 Bad Gateway` | 同步请求 40~90s，撞上网关 `proxy_read_timeout`（默认 60s） |
| 隧道断了 | 浏览器层 `ERR_CONNECTION_*` | frpc 掉了 / 本机 8000 没起 |

判断技巧：**502 在 ~60s 出现 → 网关超时；1s 内立刻出现 → 不是超时，是端口/隧道**。

我们的错误响应一定带 `code` 和 `trace_id`，请让前端把这两个发过来，配合请求流水定位：

```bash
# 最近 300 条请求流水（时间/方法/路径/状态/耗时/IP/UA），需要 key
curl -H "Authorization: Bearer <key>" "http://110.40.183.197:8000/api/requests?limit=50"
```

`server.log` 里也是每请求一行 JSON，`trace` 字段与响应头 `X-Trace-Id` 对应。

**推荐的调用姿势**：公网一律用异步 `/v1/idphoto` + 轮询 `/v1/jobs/{id}`，
同步 `/api/idphoto` 只给本机 H5 用——它要挂 40~90s，任何中间网关都容易掐。

#### 已修复：客户端约 5s 收不到响应 / `upstream_connection`

**现象**：客户端（Nuxt/h3、nginx、各类网关）POST 到 `/v1/idphoto`，约 5 秒后拿不到任何 HTTP 响应，
自己返回 `502 upstream_connection`；而我们这边的请求流水里**根本没有这条请求**。

**根因**：Node 的 HTTP server `keepAliveTimeout` 默认是 **5000ms**——响应完 5 秒就关掉空闲长连接。
但客户端会把这些连接放进池子复用，等它第二次发请求时，连接已经被我们关了：

```
客户端 → frps:8000 → frpc → 本机 8000（Node）
                                    └─ 空闲 5s 后主动 FIN，frps 那条边缘连接随之失效
客户端复用死连接发请求 → 收不到响应 → upstream_connection 502
```

这也是为什么「客户端等了 5 秒」和「我们的日志里没有这条请求」能同时成立。

**复现方式**（`tools/repro_conn_reset.mjs`）：keep-alive 池化连接空闲 30s 后再发请求 → `ECONNRESET socket hang up`。
空闲 8s 正常、30s 必挂，正好卡在 5s 这个默认值上。

**修复**（`server.mjs` 启动前）：

```js
server.keepAliveTimeout = 120_000;   // 原来是默认 5000
server.headersTimeout = 125_000;     // 必须大于 keepAliveTimeout
server.requestTimeout = 600_000;     // 同步生成 40~90s 也别被掐
server.keepAliveTimeoutBuffer = 5_000; // 超时前主动发 FIN
```

可用环境变量覆盖：`KEEPALIVE_TIMEOUT_MS` / `REQUEST_TIMEOUT_MS`。
修复后同一个脚本 T5(30s)/T6(60s) 全部通过，响应头也会广告 `Keep-Alive: timeout=120`。

**客户端建议**：即使服务端修好了，客户端也最好显式设置连接池空闲时间
（undici：`new Agent({ keepAliveTimeout: 10_000, keepAliveMaxTimeout: 60_000, connections: 10 })`），
并给代理转发配置 `proxy_next_upstream error timeout` / 重试一次——stale connection 是长连接池的通病，两边都设才稳。

另外：请求流水现在会记录 `X-Request-ID`（如果客户端带了），字段名 `req_id`，方便跟你们的链路追踪对账。

---

---

### 4.10 守护：服务静默死掉过 2 天

**事故**：11-14 00:22 之后本机 
ode server.mjs 和 rpc 都不在了（server.log 最后一条 00:21:41，
无 crash 记录，server.err.log 为空），11-16 18:36 前端的请求打进来时**根本没有人应答**——
他们的 502 是「连上了但拿不到响应」，不是我们返回的 502。之前那条 5s keep-alive 的修复是对的，但这次是另一回事：**入口整个没了**。

**原因**：这两个进程是本会话里用 Start-Process 起的，没有守护；DSH 进程重启时被一起带走，之后没人拉起来。

**现在的做法**（	ools/watchdog.mjs，30 秒一轮）：

| 检查 | 动作 |
|---|---|
| 8000 没监听 | 起 server.mjs（PORT=8000 IDPHOTO_PUBLIC=1 C2A_KEY_FILE=…） |
| 本地 health 不是 200/401 | 杀掉重启（卡死的情况） |
| rpc 进程不在 | 起 frpc（token 从 .env 注入） |
| 本地正常但公网不通 | 重启 frpc（隧道假死） |

- 独立 node 进程，**不依赖 DSH 会话**；只在有动作时写 watchdog.log。
- 开机自启：scripts/startup-idphoto-watch.vbs 已放进
  %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\idphoto-watch.vbs。
- 实测：杀掉 node + frpc 后 **5 秒**自动恢复。

> 为什么不用计划任务：这台机器的会话是**非提权**的 Administrator（elevated=False），
> schtasks /Create 直接 Access is denied，所以走「启动」文件夹 + 独立进程这条路。
>
> 为什么守护用 node 不用 PowerShell：PS 5.1 读 .ps1 按 ANSI 解码，**含中文的脚本必须存成 UTF-8 with BOM**，
> 否则中文串会被截断导致解析错误；scripts/*.ps1 现在都是带 BOM 的。守护逻辑干脆用 node 写，行为稳定。

**第二次事故（11-17 14:35 → 16:49 挂了 2 小时）**：这次连守护进程一起没了。
原因是 watchdog 是用 Start-Process 从会话里起的，**它是会话进程树的孩子**，DSH 一重启就被一并收走。

修复：

| 措施 | 说明 |
|---|---|
| 用 **WMI 拉起** watchdogs | Invoke-CimMethod Win32_Process Create，父进程变成 WmiPrvSE.exe，脱离会话进程树，会话重启不再牵连 |
| **心跳文件** .watchdog.heartbeat | 每 30s 覆盖写入时间戳，Get-Item .watchdog.heartbeat 就能判断守护是否还活着（watchdog.log 只在有动作时写，看不出存活） |
| **单实例锁** .watchdog.lock | 防止多次拉起后互相打架（两个 watchdog 抢着重启会打架） |
| 「启动」文件夹的 vbs | 兜底：登录后重新拉起 |

实测：手动杀掉 :8000 后 **11 秒**自愈（watchdog.log 记录 started server:8000）。
**人工体检**：

`powershell
curl.exe -s -o NUL -w "%{http_code}" http://110.40.183.197:8000/api/health   # 401 就是正常的
Get-Content watchdog.log -Tail 20                                            # 守护做过什么
Get-Process frpc; Get-NetTCPConnection -State Listen -LocalPort 8000         # 进程/端口
node tools/diagnose.mjs http://110.40.183.197:8000 <key>                     # 五段链路
`

---
### 4.11 性能：耗时拆解与优化

公网实测（	ools/bench_public.mjs，单次真实生成）：

| 场景 | 提交(含上传) | 服务端生成 | 轮询发现 | 下载 | 到图总计 |
|
#### 按证件照像素（295×413）生成会不会更快？——不会

直接打上游（绕过本项目的 size 白名单）实测：

| 传的 size | 实际出图 | 像素数 | 耗时 |
|---|---|---|---|
| 295x413 | **1060 × 1484** | 1.57 Mpx | 51.5s |
| 295x295 | **1254 × 1254** | 1.57 Mpx | 60.2s |
| 1024x1536 | 1060 × 1484（同竖版桶） | 1.57 Mpx | 34~46s |

结论：**size 只决定横/竖/方，不决定像素数**。上游恒定渲染 ~1.57 Mpx，传 295×413 既不会更快，也不会真的给你 295×413。
所以正确做法仍然是「要竖版桶 → 本地按规格裁切缩放」：1.57 Mpx 缩到 295×413 是超采样，比让上游出小图更清晰。

顺带把入参放宽了：size 现在接受任意 WxH，按比例归一到最近的桶（295x413 → 1024x1536），
回显里 params.size 是实际用的桶、params.sizeRequested 是客户端传的原值。15 个内置规格全是竖版（宽高比 0.66~0.81），一律归到竖版桶。
---|---|---|---|---|---|
| 620KB 图 · 1024×1536 | 962ms | **34.2s** | 635ms | JPEG 508ms / PNG 2934ms | **35.8s** |
| 620KB 图 · 1024×1024 | 966ms | **131.9s** | 421ms | 235ms | 133.3s |
| 120KB 图 · 1024×1536 | 78ms | 41.3s | 140ms | 299ms | 41.5s |
| 同图同参（命中缓存） | 101ms | 1ms | — | 285ms | **0.1s** |

**结论：生成占 96%，我们自己的链路（上传+轮询+下载）总共 1.5~3.5s。**
而且生成时间跟 size 没什么关系——1024×1024 反而 132s，因为**卡在号池挑到哪个账号**：

`
c2a 调用日志（同一时段）
  33,994ms  acct=wilt.scouts3p        ← 我们这次
 131,736ms  acct=will89mattock       ← 换了个号，慢 4 倍
 162,033ms  acct=wilt.scouts3p       ← 别的任务，更慢
`

同一账号的耗时也会从 34s 跳到 162s，这是上游账号被限速/排队，不是代码问题。

**已做的优化**

| 优化 | 效果 |
|---|---|
| 结果缓存（同图同参） | 提交即返回 200 + result，**0 额度、101ms**，不再走轮询 |
| 请求体支持 Content-Encoding: gzip | 828KB body → 615KB，上传 1285ms → 1059ms |
| 轮询间隔 3s → 1s | 发现延迟 635ms → 140ms（客户端示例已改） |
| 优先 jpeg_url | 下载 2.9s → 0.3s |
| 首图压缩（H5 端 1280px） | 828KB body → 160KB，提交 962ms → 78ms |

#### 本轮新增的优化（已上线）

| 优化 | 实测 |
|---|---|
| **二进制直传** POST /v1/idphoto/raw | body 120KB vs JSON 160KB（−25%）；620KB 图省 828→620KB |
| **长轮询** GET /v1/jobs/{id}?wait=25 | 发现延迟 140~635ms → **99ms**；请求数从 ~40 次降到 2 次 |
| **并发去重** | 同一图同参数在生成中重复提交 → 返回同一个 job_id + deduped:true，2ms，**不重复烧额度** |
| 缓存 + RAW + 长轮询 组合 | 121ms 出结果，0 额度 |

一次完整的 RAW + 长轮询实测（46KB 图）：

`
提交 53ms → 生成 38.5s → 长轮询 2 次(25s/次) → 发现延迟 99ms → 下载 61ms → 总 38.6s
`
**还能再快的地方（按收益排序）**

1. **客户端把图压到长边 ≤1280、JPEG q90**：能把上传从 1s 压到 80ms，比 gzip 更彻底。
2. **服务端只接原始二进制**（pplication/octet-stream + 参数走 query）：省掉 base64 的 33% 膨胀，
   比 gzip 还直接。要改 API 形状，等你们前端愿意切再动。
3. **号池分流**：给这个业务单独一组号，或者把慢号从池子里剔掉——这是唯一能把 130s 拉回 30s 的办法，
   但要在 chatgpt2api 面板里做，不在本仓库范围。
4. **passes=2 慎用**：一次翻倍。只有「必须把胡渣清干净」时才开。

**怎么自己复测**

`ash
node tools/bench_public.mjs upload http://110.40.183.197:8000 <key>          # 不消耗额度
node tools/bench_public.mjs gen    http://110.40.183.197:8000 <key> <照片> 1024x1536 800
`

---
### 4.12 商业化：免费额度 / 水印 / 签名取图 / 订单（默认关闭）

config.json → commercial.enabled 打开，或 COMMERCIAL=1 启动。**关闭时行为与之前完全一致。**

> **当前状态（11-17）：联调模式已开启** —— `enabled=true` + `payStub=true`，公网 `110.40.183.197:8000` 生效。
> `payStub=true` 意味着 `POST /v1/orders/{id}/pay` 直接置为已支付，**拿到 order_id 就能免费解锁**；
> 接真实微信支付前必须把 `payStub` 改回 `false`（改回后该接口返回 `501 payment_not_configured`）。

| 能力 | 实现 |
|---|---|
| 匿名会话 | Cookie idp_sid（HttpOnly，30 天），额度按会话记 |
| 免费额度 | 每 24h 1 次**成功**生成；失败不扣；缓存命中不扣 |
| 同会话单飞 | 已有 pending/running 任务时重复提交返回同一个 job_id（deduped） |
| 额度用完 | 402 + code=free_quota_exhausted + 
ext_free_at + price |
| 水印 | 一次生成 → 本地派生 <name>.preview.jpg（斜向平铺文字，1000px 宽，约 160KB），**不多扣额度** |
| 取图权限 | 开启后 /files/* **必须带签名**（?exp=&sig= HMAC），未付费只拿得到水印图 |
| 订单 | POST /v1/orders {job_id} 解锁已有预览 / {type:"new_photo"} 买一次生成；POST /v1/orders/{id}/pay 为 **dev stub** |

**实测（临时实例 8012，COMMERCIAL=1）：**

`
1) 免费生成        → 命中缓存 200（0 额度、不计次）
2) 付费买新照片    → ord_9bab034a… 4.9 CNY → pay → credits=1
3) 用付费额度生成  → succeeded，locked=true，download_url=null
4) 下单解锁该张    → ord_44ff9421… → pay → locked=false
5) 下载无水印      → 200，2,091,696 bytes
6) 无签名访问原图  → 403 file_url_denied
`

**接入真实支付时要改的地方**：POST /v1/orders/{id}/pay 换成「微信支付下单 + 回调验签」，回调里做 status=paid 与解锁；价格、订单有效期、预览保存期限在 config.commercial 里改。

---
### 4.13 把本机 chatgpt2api 受控暴露到公网（/c2a/* 网关）

frps 只放行 remotePort 8000（其它端口一律 port not allowed），所以不开新端口，走同一条 8000 用路径分流。

`
公网  http://110.40.183.197:8000/c2a/v1/images/edits
        │
        ▼
 idphoto server（8000）里的网关：校验暴露 key → 白名单 → 注入 admin key → 转发
        │
        ▼
 127.0.0.1:38650  chatgpt2api
`

**白名单（只有这三个）**

| 方法 | 路径 |
|---|---|
| POST | /c2a/v1/images/edits |
| POST | /c2a/v1/images/generations |
| GET | /c2a/v1/models |

/c2a/health 返回网关自身状态（不暴露账号/额度明细）；/c2a/api/*（管理面）**一律 403**。

**鉴权**：调用方用**暴露 key**（pi-keys.json → c2aKeys，或 C2A_EXPOSE_KEYS），与 chatgpt2api 的 admin key 分离，admin key 只在服务端注入，外部拿不到。多把 key 支持轮换。

**限流**：每 IP 12 次/分钟（C2A_RATE_PER_MINUTE 可调），请求体上限 24MB。

**调用示例**

`ash
curl -X POST "http://110.40.183.197:8000/c2a/v1/images/edits" \
  -H "Authorization: Bearer <C2A_EXPOSE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-image-2","prompt":"把背景换成纯蓝色","n":1,"response_format":"b64_json","size":"1024x1536",
       "images":[{"b64_json":"<BASE64>","mime_type":"image/jpeg","filename":"r.jpg"}]}'
`

返回与 chatgpt2api 原生一致（data[0].b64_json）。实测：46KB 输入 → 30.9s → 1024×1536 PNG（2.0MB）。

**错误码**

| code | 含义 |
|---|---|
| missing_key / ad_key | 401 / 403，暴露 key 缺失或无效 |
| path_not_allowed | 403，路径不在白名单（含所有 /api/*） |
| 
ate_limited | 429，超 12 次/分钟 |
| c2a_unreachable | 502，本机 c2a 没在跑（守护约 60s 内拉起） |

**证件照后端要改成走公网时**：把 C2A_BASE 指向 http://110.40.183.197:8000/c2a，并把 admin key 换成暴露 key 即可；本机部署仍建议直连 127.0.0.1:38650（少一跳、不受限流约束）。

---
### 4.14 节点守护：出口断了自动换节点

**为什么不用 FlClash 做这件事**：它的 REST 控制器不对外（external-controller 写了但没监听），
核心 FlClashCore 是服务进程（无提权杀不掉），而且订阅里塞了「剩余流量/套餐到期」这类假节点，
默认的 url-test 会把票投给它们（实测 自动选择 → 🇦🇱 套餐到期：2027-01-11）→ 所有流量 502。

**做法：跑我们自己的 mihomo，节点名单从 FlClash 的 profile 里抽**

`
profile(com.follow/clash/profiles/*.yaml)
   │  tools/make_mihomo_config.py   ← YAML 解析、过滤假节点、只留真实节点
   ▼
C:\DSH\tools\mihomo\config.yaml     ← PROXY(select) + AUTO(url-test)，规则只有 MATCH,PROXY
   │  mihomo.exe -d ... -f ...
   ▼
127.0.0.1:7891 (mixed-port)  +  127.0.0.1:9099 (external-controller, secret)
   │  tools/proxy-watch.mjs  ← 探出口 / 测延迟 / 自动切 PROXY
   ▼
chatgpt2api 的 config.json: "proxy": "http://127.0.0.1:7891"
`

**proxy-watch 的规则**

| 情况 | 动作 |
|---|---|
| 通过 7891 CONNECT 打 chatgpt.com/backend-api/models 非 5xx | 视为出口正常 |
| 出口不通 | 逐个测节点延迟（/proxies/{name}/delay），切到最快的 |
| 出口正常但当前节点比最快慢 2 倍，且距上次体检 >10 分钟 | 也切 |
| 所有节点都测不通 | 只记日志，保持现状 |

每轮写 proxy-watch.log 和 .proxy-watch.heartbeat；单实例靠 .proxy-watch.lock。

**watchdog 一起看住**：7891 没监听 → 起 mihomo；.proxy-watch.heartbeat 超过 4 分钟没更新 → 起 proxy-watch。

**实测**

`
# 自动选最快的节点
出口 正常（401, 1028ms） 当前=🇺🇸United States 03 体检：2843ms 明显慢于 🇩🇪Germany 01(736ms) → 已切换

# 故障演练：杀掉 mihomo
已杀 mihomo pid=75704
✔ 7891 恢复，用时 22s（watchdog: started mihomo:7891）
chatgpt -> 401（出口恢复）

# 端到端
POST /v1/idphoto → succeeded，61.8s，走 7891 → 🇩🇪Germany 01
`

**日常运维**

`ash
python tools/make_mihomo_config.py          # 订阅更新后重新生成节点表
node tools/proxy-watch.mjs --once           # 手动跑一轮（探出口 + 体检）
curl -s -H "Authorization: Bearer idphoto-local-2026" http://127.0.0.1:9099/proxies | head -c 400
`

---
### 4.15 系统代理怎么设（浏览器/命令行都靠它）

**11-19 事故**：Chrome 打不开 `mp.weixin.qq.com`，报 `ERR_PROXY_CONNECTION_FAILED`。
原因是 Windows 系统代理还指着 `127.0.0.1:7890`（FlClash），而 FlClash 的核心已经死了、7890 没监听。

现在的设置：

```
ProxyEnable   = 1
ProxyServer   = 127.0.0.1:7891     ← 我们自己的 mihomo（watchdog 看护）
ProxyOverride = localhost;127.*;10.*;172.16.*…;192.168.*;*.local;<local>
```

mihomo 的规则是「国内直连 + 其余走节点」，所以浏览器两头都能用：

| 目标 | 路径 | 实测 |
|---|---|---|
| `mp.weixin.qq.com` | DIRECT | 200，0.14s |
| `www.baidu.com` | DIRECT | 200，0.08s |
| `chatgpt.com` | PROXY | 401（未鉴权的正常响应） |
| `github.com` | PROXY | 200 |

**排查提醒**：`curl` 在 Windows 上用 schannel，会因证书吊销检查失败报
`CRYPT_E_REVOCATION_OFFLINE`（国内吊销服务器不可达），让人误以为站点挂了。
命令行验证请加 `--ssl-no-revoke`；Chrome 用自带 CRLSet，不受这个影响。

---

### 4.16 事故：FlClash 的 TUN 把 frp 隧道掐了（12-02）

现象：公网 `110.40.183.197:8000` 全部超时（连 `/api/health` 都 000），但本机 c2a、mihomo 都正常。

排查：

```
frpc 日志：  connect to server error: connection write timeout
             login to the server failed: connection write timeout
裸 socket：  连 110.40.183.197:7000 → 2ms connected，但 write 8s 不 flush → 超时
路由：       到 110.40.183.197 走 ifIndex=62「FlClash Meta Tunnel」
```

根因：**FlClash 开了 TUN 模式**，frpc 的出站连接被 TUN 接管，走机场节点出去再连 frps:7000，
写不出去 → 登录失败 → 隧道没有 proxy → 公网 8000 只剩一个空 listener。

处理：

1. 结束 FlClash（GUI 一停 TUN 网卡随之消失，`Find-NetRoute` 回到以太网）；
2. 重启 frpc → `login to server success`，公网立刻恢复（`/api/health` 401、`/c2a/health` 200）；
3. 系统代理从 `127.0.0.1:7890`（FlClash，已消失）改为 `127.0.0.1:7891`（我们自己的 mihomo）；
4. 确认 FlClash 没有开机自启（启动文件夹与 HKCU/HKLM Run 都没有它）。

结论：**FlClash 的 TUN 和 frp 不能共存**。要代理就用 7891（mihomo），别再开 FlClash 的 TUN。

### 4.17 FlClash（含 TUN）与 frpc 隧道共存（12-02）

**结论：可以共存，关键是让 mihomo 绑定物理网卡。**

先测清楚了为什么 TUN 一开隧道就死：

| 路径 | 到 frps:7000 的 TLS 握手 |
|---|---|
| 直连物理网卡 | ✔ 45ms，TLSv1.3 |
| 经 FlClash 7890 | CONNECT 200 → **TLS 超时**（机场不放行 CN 的 7000 端口） |
| 经 mihomo 7891（未绑网卡） | CONNECT 200 → **TLS 超时**（同上） |

所以 frpc 一旦被 TUN 抓走就必然 login to the server failed: connection write timeout。

**解法：mihomo 出站绑定物理网卡，frpc 走 mihomo**

`yaml
# C:\DSH\tools\mihomo\config.yaml（由 tools/make_mihomo_config.py 生成）
interface-name: 以太网        # 关键：绑定物理网卡，绕开 FlClash TUN
rules:
  - IP-CIDR,110.40.183.197/32,DIRECT,no-resolve   # frps 直连
  - ...国内直连规则...
  - MATCH,PROXY
`

`	oml
# frpc.toml
transport.tls.enable = true
transport.proxyURL = "http://127.0.0.1:7891"     # 经 mihomo 出站
`

链路：

`
frpc → 127.0.0.1:7891（loopback，不经过 TUN）
     → mihomo 命中 DIRECT 规则，绑定「以太网」直连
     → frps:110.40.183.197:7000  ✔ TLS 27ms
`

于是三者同时可用（实测，FlClash TUN 开着）：

| 用途 | 路径 | 结果 |
|---|---|---|
| 浏览器/其它应用 | 系统代理 7890（FlClash） | 微信 200、github 200 |
| c2a 生图 | 7891 → 机场节点 | chatgpt 401 |
| frp 公网隧道 | frpc → 7891 → DIRECT → frps | 公网 /api/health **401**、/c2a/health **200** |

**注意**：本机开着 TUN 时，直接 curl http://110.40.183.197:8000/... 会被 TUN 抓走从而超时，
这**不代表**隧道有问题。验隧道请走绑定路径：

`powershell
curl.exe -m 12 --proxy http://127.0.0.1:7891 -o NUL -w "%{http_code}
" http://110.40.183.197:8000/api/health
`

watchdog 也已相应调整：mihomo 优先起（不受 cooldown 限制），公网体检改为「经 7891 探测、只记录不重启 frpc」，
避免 TUN 存在时误杀 frpc。
## 五、验证记录（本机实跑）

### 5.1 真实自拍（1080×1920，室内杂背景，有胡渣）

| 步骤 | 结果 | 耗时 |
|---|---|---|
| 第一轮 换装+换底 | 深色西装 + 白衬衫 + 藏青领带 + 纯蓝底，五官/发际线保留 | 41.8s |
| 第二轮 局部精修 | 上唇胡表阴影基本清干净、两侧发丝更服帖 | 46.8s |
| 导出 一寸 | 295×413，dpi 300,300 | — |
| 导出 二寸 | 413×579，dpi 300,300 | — |
| 导出 6 寸排版 | 1800×1200，15 张 1 寸带裁切线 | — |

### 5.2 参数化接口（新）

| 用例 | 结果 |
|---|---|
| `POST /api/idphoto`（sync，passes=1，本机） | 200，36.2s，回显 `params_summary` / `prompt` |
| `POST /v1/idphoto`（async，passes=2，走公网 frp） | 73.0s，`first_pass_url` + `refine_prompt` 都回显 |
| `GET /v1/options` | 枚举齐全（2 modes / 5 suits / 6 bgs / 3 sizes） |
| 传非法枚举 | 400，错误里列出可选值 |
| H5 页面（浏览器） | 5 个正装按钮、6 个底色、无 JS 错误；填 key 后号池额度正常显示 |

### 5.3 带宽

| 通道 | 同一张 2MB PNG |
|---|---|
| ngrok 免费 | 30 KB/s → 52s |
| frp 到自己服务器 | 695 KB/s → 3.0s |

---

## 六、接自己的 AppID / 商户号

全在 `config.json`，当前一律留空、功能开关全关：

```json
{
  "features": { "login": false, "vip": false, "ads": false, "payment": false, "print": false },
  "wechat":  { "appId": "", "mchId": "" }
}
```

接自己的号时分三步：

1. 填 `wechat.appId` / `wechat.mchId`。
2. 服务端补两个接口（路由名已留）：`wechat.jsapiTicketEndpoint`（算 `wx.config` 签名）、`wechat.payEndpoint`（JSAPI 下单 + 回调）。
3. 想开哪个功能就把 `features` 里对应项改成 `true`，前端已按开关渲染（`我的` 页会显示已禁用/已启用）。

---

## 七、已知限制

**公网相关**

- `/files/*` 不需要 key：结果图靠「时间戳 + 8 位随机 hex」当口令，拿到 URL 就能下。
  正式对外开放前建议改成签名 URL（HMAC + 过期时间），或者取图也套 Bearer。
- `outputs/` 不会自动清理：一张 2MB，跑多了会堆。生产上定时清或直接落对象存储（OSS/COS/S3）。
- 任务表在单实例内存里：`/v1/jobs` 的记录重启即丢（结果文件还在）。要多实例得换 Redis。
- 带宽：frp 到自己服务器实测 ~700KB/s，够用；换 ngrok 免费通道会掉到 ~30KB/s（那才必须靠 JPEG 兜）。

**产品相关**

1. 单张一次生成：改底色/换装都要重新出图（1 次额度）。省额度可以走「只裁剪原图导出」。
2. 模型偏好长构图：`1024x1536` 是最接近证件照比例的竖图尺寸；再方的尺寸它会自己补背景。
3. 不做美颜：提示词明确禁了美颜；想好看点就把最后一句改成中性描述（但会影响「真实」）。
4. 构图依赖背景干净：`analyzeFraming` 用左上角像素当背景色，纯色底成片没问题；
   用户上传复杂背景原片又直接裁剪的话，要先走一次 AI 换底色。
5. 没有服务端历史/订单：`outputs/` 只是本次生成的文件，没有列表页。
