# SeatFlow-Web

SeatFlow 的 Vue 3 影院购票前端。使用 Node.js 22.18 及以上版本和 npm。

```sh
npm ci
npm run dev
```

打开 http://127.0.0.1:5173 。Vite 将 `/api/v1` 转发至本机 8080 端口，可用 `SEATFLOW_API_PORT` 指定其他端口。后端与演示数据的启动步骤见 [SeatFlow README](https://github.com/Zhang02xin/SeatFlow/blob/main/README.md)。

```sh
npm test
npm run build
```

构建包含类型检查。运行 `npm run test:e2e` 前需启动开发服务和后端，准备 Google Chrome 与全新的专用演示数据。测试会修改订单和库存。

座位页进入或切场时通过 `seat-availability?include=layout` 读取布局，轮询只读轻量快照，手动刷新和建单冲突刷新强制回源。页面按场次、数据库快照时间和座位 ID 校验响应。座位 ID 增删时会保留旧布局，暂停新选座和建单，同时补读带布局快照。补读失败后，下次轮询或手动刷新可重试。未知建单结果仍可用原请求键、座位和报价重试。

双实例部署时，将本仓库与 `SeatFlow` 并排放置，保留目录名 `SeatFlow-Web`。从后端仓库执行 Compose 构建，由 Nginx 提供页面和 API 入口。
