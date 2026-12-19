# SeatFlow-Web

SeatFlow 的 Vue 3 影院购票前端。本地开发时，浏览器统一访问 http://127.0.0.1:5173 ，Vite 将 API 请求转发到本机的 Go 服务。

## 启动本地联调

准备 Node.js 22.18.0 及以上版本和 npm，在 SeatFlow-Web 根目录运行 `npm ci`。后端需要 Go 和 Docker。先按 [SeatFlow README](https://github.com/Zhang02xin/SeatFlow/blob/main/README.md) 初始化专用 MySQL 演示库、执行迁移并导入演示数据，在后端终端保留已导出的 `MYSQL_DSN`。更多说明见[前后端联调指南](https://github.com/Zhang02xin/SeatFlow/blob/main/docs/frontend-backend-integration.md)。

选择下面一组命令，先启动后端，再在另一个终端启动前端。确认 5173 和选用的 API 端口空闲。

### 默认 API 端口 8080

```sh
# 终端一 · SeatFlow 根目录
HTTP_ADDR=127.0.0.1:8080 SEATFLOW_DEV_RESERVATION=true go run ./cmd/server
```

```sh
# 终端二 · SeatFlow-Web 根目录
unset SEATFLOW_API_PORT
npm run dev
```

### 改用 API 端口 9090

```sh
# 终端一 · SeatFlow 根目录
HTTP_ADDR=127.0.0.1:9090 SEATFLOW_DEV_RESERVATION=true go run ./cmd/server
```

```sh
# 终端二 · SeatFlow-Web 根目录
SEATFLOW_API_PORT=9090 npm run dev
```

切换端口时，用 Ctrl+C 停止本次启动的两个进程，再按对应组合重启。后端的 `HTTP_ADDR` 决定监听地址，前端的 `SEATFLOW_API_PORT` 只决定代理目标。[Vite 配置](vite.config.ts) 在启动时读取进程环境变量，单独修改代理端口后也要重启 Vite，刷新页面不会重新加载配置。

## 验证请求链路

打开首页，在浏览器开发者工具的 **Network（网络）** 中筛选 Fetch/XHR，刷新页面并查看 `events` 请求。首屏列表的 Request URL 应为 `http://127.0.0.1:5173/api/v1/events?limit=3`，状态应为 200，Response 中应有 JSON 字段 `items`。

[API 客户端](src/api.ts) 使用以 `/api/v1` 开头的同源相对路径。浏览器向页面所在的 5173 端口发请求，Vite 保留路径和查询参数，转发给 `127.0.0.1:8080` 或 `127.0.0.1:9090`。两种配置下浏览器看到的 URL 相同，无需在客户端写死后端地址或开启跨域访问。

在第三个终端逐层检查。使用 9090 时将第一行改为 `api_port=9090`。

```sh
api_port=8080
# 1. 直连后端，检查进程存活与服务就绪状态
curl -i "http://127.0.0.1:${api_port}/healthz"
curl -i "http://127.0.0.1:${api_port}/readyz"
# 2. 直连业务接口，检查数据
curl -i "http://127.0.0.1:${api_port}/api/v1/events?limit=3"
# 3. 通过 Vite 请求同一接口，比较状态码和 JSON 内容
curl -i 'http://127.0.0.1:5173/api/v1/events?limit=3'
```

Vite 只代理 `/api/v1` 前缀。通过 5173 请求 `/healthz` 或 `/readyz` 可能得到前端 HTML，不能据此判断后端是否正常。

### 常见问题

| 现象 | 排查方法 |
| --- | --- |
| Vite 提示 5173 已占用 | 开发服务固定绑定 `127.0.0.1`，默认启用 `strictPort`，不会自动换端口。确认占用进程归属后再处理。 |
| 提示 API 端口无效 | 使用 1 至 65535 的十进制整数，不带前导零、主机名或协议。恢复默认值用 `unset SEATFLOW_API_PORT`。 |
| 后端拒绝连接或就绪检查失败 | 核对启动日志和 `HTTP_ADDR`，检查 MySQL、`MYSQL_DSN` 及依赖服务。9090 也可能被 Prometheus 占用。 |
| 直连成功，代理报错或 Vite 输出 `ECONNREFUSED` | 核对 Vite 启动命令中的端口与后端实际监听端口，重启 Vite。若返回 HTML，检查请求是否包含完整的 `/api/v1` 前缀。 |
| 两次列表请求都成功但没有影片 | 核实后端连接的是已迁移并导入演示数据的专用库。不要向已有业务数据的库重复导入。 |
| 浏览器提示跨域 | 核对页面和请求的协议、主机、端口，使用 5173 页面及同源路径，避免混用 localhost 和 127.0.0.1。 |

## Compose 双实例部署

将 `SeatFlow-Web` 与 `SeatFlow` 并排放置，保留目录名，在后端仓库按其 README 执行 Compose 构建和启动。Nginx 提供静态页面并向两个后端实例转发 API 请求，统一入口默认是 `http://127.0.0.1:8080`，宿主机端口由 `SEATFLOW_WEB_PORT` 控制。此模式无需启动 Vite，`SEATFLOW_API_PORT` 不控制 Nginx。注意避免与本地 Go 服务争用 8080。

## 测试与构建

在前端根目录运行单元测试和构建。构建会先执行类型检查。

```sh
npm test
npm run build
```

### Playwright 浏览器测试

**测试会创建订单、修改库存并模拟支付。每次运行前请准备全新的隔离演示库，切勿指向共享或生产环境。** 安装 Google Chrome 并提前启动对应服务。[Playwright 配置](playwright.config.ts) 只接受形如 `http://127.0.0.1:端口` 的页面入口。

本地开发使用默认入口 5173，即使 API 改为 9090 也保持不变。

```sh
npm run test:e2e
```

单独运行 [Compose 部署用例](tests/browser/deployment.spec.ts) 时，显式启用用例，并将 `SEATFLOW_WEB_ORIGIN` 指向实际的 Nginx 入口。

```sh
SEATFLOW_COMPOSE_BROWSER=true SEATFLOW_WEB_ORIGIN=http://127.0.0.1:8080 npm run test:e2e -- tests/browser/deployment.spec.ts
```
