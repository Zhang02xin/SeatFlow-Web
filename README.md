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

双实例部署时，将本仓库与 `SeatFlow` 并排放置，保留目录名 `SeatFlow-Web`。从后端仓库执行 Compose 构建，由 Nginx 提供页面和 API 入口。
