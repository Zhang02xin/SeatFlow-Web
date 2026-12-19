# SeatFlow-Web

SeatFlow 的 Vue 3 影院购票前端。需要 Node.js ≥ 22.18.0 和 npm。除 Docker 部分外，以下命令都在前端仓库根目录（含 `package.json` 和 `package-lock.json`）执行。

## 安装与日常开发

```sh
node -v
npm -v
npm ci
npm run dev
```

首次安装或锁文件变更后用 `npm ci` 按锁文件重装依赖。日常只需运行 `npm run dev`，打开 <http://127.0.0.1:5173>，按 Ctrl+C 停止。Vite 仅绑定本机回环地址，5173 被占用时会直接退出。

Vite 将 `/api/v1` 请求转发到 `http://127.0.0.1:8080`。仅启动前端可查看页面框架，查询电影和购票需要按[后端本地购票指南](https://github.com/Zhang02xin/SeatFlow/blob/main/README.md#本地电影院购票演示)准备演示数据并启动服务。若后端监听 8081，运行 `SEATFLOW_API_PORT=8081 npm run dev`，页面端口仍为 5173。

## 检查与测试

- `npm run typecheck` 执行 Vue 和 TypeScript 类型检查，`npm test` 运行领域单元测试。两者均无需启动服务。
- `npm run test:e2e` 需要本机 Google Chrome、已启动的前后端和刚加载的专用演示数据。测试会建单、支付、取消并改变库存，其中一个用例会等待五分钟到期。请勿连接共享库或生产库。

## 生产构建

`npm run build` 先执行 `vue-tsc --noEmit`，通过后才执行 `vite build`。在命令成功退出后，确认 `dist/index.html` 非空，且其中引用的 JS 和 CSS 均在 `dist/assets/` 中。

```sh
npm run build && test -s dist/index.html && ls -lh dist/assets/
```

## Docker 双实例演示

将 `SeatFlow/` 与 `SeatFlow-Web/` 放在同一父目录。按[后端双实例指南](https://github.com/Zhang02xin/SeatFlow/blob/main/README.md#双实例-compose-演示)配置后端 `.env`（含数据库密码和 `SEATFLOW_PROXY_SECRET`），在 **SeatFlow 根目录**构建镜像：

```sh
docker compose --env-file .env -f deployments/compose.yaml --profile demo build seatflow-a nginx
```

后端 Dockerfile 在 Node.js 24 构建阶段安装依赖并打包，将 `dist/` 复制到 Nginx 网关。按指南完成迁移、导入数据并启动服务后，页面和 API 共用 <http://127.0.0.1:8080>，可用 `SEATFLOW_WEB_PORT` 更改网关端口。无需另启 Vite。

## 常见问题

| 现象 | 排查与修复 |
| --- | --- |
| Node 版本警告或无法运行 TS 测试 | 用 `node -v` 确认当前终端的版本，切换到 ≥ 22.18.0 后重新执行 `npm ci`。 |
| `npm ci` 失败 | 确认在前端根目录。若报锁文件不匹配，核对并恢复同一版本的清单和锁文件；若下载超时，用 `npm ping` 检查 npm 源，修复网络或代理后重试。 |
| 找不到 `vite` | 用 `npm ls vite` 检查本地安装，执行 `npm ci --include=dev` 后用 `npm run dev` 启动。 |
| 找不到 `vue-tsc` | 用 `npm config get omit` 检查是否跳过开发依赖，执行 `npm ci --include=dev` 后重跑类型检查。 |
| 构建报 `TSxxxx` | 单独运行 `npm run typecheck`，按首条错误的文件和行号修正类型或组件参数，再重新构建。 |
| 无法解析导入 | 核对相对路径和文件名大小写。包导入用 `npm ls 包名` 检查，已声明但缺失时重新执行 `npm ci`。 |
| 5173 被占用 | 用 `lsof -nP -iTCP:5173 -sTCP:LISTEN` 确认占用者，关闭自己的旧服务或用 `npm run dev -- --port 5174`，测试时相应设置 `SEATFLOW_WEB_ORIGIN=http://127.0.0.1:5174`。 |
| 代理报 `ECONNREFUSED` | 用 `curl -fsS http://127.0.0.1:8080/readyz` 直查后端（按实际端口替换），启动后端或修正 `SEATFLOW_API_PORT` 后重启 Vite。 |
| `SEATFLOW_API_PORT` 非法 | 只填 1–65535 的十进制整数，不带前导零、主机名或空格。用 `unset SEATFLOW_API_PORT` 恢复默认值后重试。 |
| Docker 找不到 `frontend` 上下文 | 从后端根目录检查 `ls ../SeatFlow-Web/package.json`，修正相邻目录名。Compose 的 `additional_contexts.frontend` 相对 `deployments/compose.yaml` 指向 `../../SeatFlow-Web`，需使用支持该配置的 Compose 版本。 |
