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

## 查看系统状态

在任意页面点击页脚的「系统状态」，可查看本次请求命中的 SeatFlow 实例、服务器时间、启动时间和运行时长。时间按浏览器本地时区显示到秒。多实例部署时，刷新可能命中另一实例。

只有打开弹窗、点击「刷新」或「重试」时才请求 `GET /api/v1/system/status`，无需买家身份或数据库。加载期间不能重复刷新，按 Esc 或点击关闭会取消请求并将焦点送回页脚按钮。刷新失败时会注明仍显示上次成功的数据。可在选座后打开弹窗，关闭后检查已选座位保持不变。
