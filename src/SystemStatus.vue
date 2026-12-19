<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import { Activity, RefreshCw, X } from 'lucide-vue-next'
import { api, ApiError } from './api'
import { duration, type SystemStatus } from './status'

const dialog = ref<HTMLDialogElement>()
const pending = shallowRef<AbortController>()
const snapshot = ref<SystemStatus>()
const error = ref('')
const localTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium', hour12: false })

function open() {
  snapshot.value = undefined
  dialog.value?.showModal()
  refresh()
}

function close() {
  pending.value?.abort()
  pending.value = undefined
  dialog.value?.close()
}
onBeforeUnmount(close)

function failure(reason: unknown) {
  if (reason instanceof ApiError && !reason.status) {
    if (reason.code === 'TIMEOUT') return '请求超时，请重试。'
    if (reason.code === 'NETWORK_ERROR') return '网络连接中断，请检查网络后重试。'
    if (reason.code === 'INVALID_RESPONSE') return '系统状态格式异常，请重试。'
  }
  return '服务暂时不可用，请稍后重试。'
}

async function refresh() {
  if (pending.value) return
  const controller = new AbortController()
  pending.value = controller
  error.value = ''
  try {
    const data = await api.systemStatus(controller.signal)
    if (!controller.signal.aborted) snapshot.value = data
  } catch (reason) {
    if (!controller.signal.aborted) error.value = failure(reason)
  } finally {
    if (pending.value === controller) pending.value = undefined
  }
}
</script>

<template>
  <button class="button compact outline" aria-haspopup="dialog" @click="open">
    <Activity :size="16" aria-hidden="true" />系统状态
  </button>
  <dialog ref="dialog" aria-labelledby="status-title" @cancel.prevent="close">
    <div class="heading">
      <h2 id="status-title">系统状态</h2>
      <button class="icon-button" aria-label="关闭" autofocus @click="close"><X :size="20" aria-hidden="true" /></button>
    </div>
    <p>仅显示本次请求命中的后端实例，时间按本地时区显示。</p>
    <dl v-if="snapshot">
      <dt>服务名称</dt><dd>{{ snapshot.service_name }}</dd>
      <dt>服务器时间</dt><dd>{{ localTime.format(new Date(snapshot.server_time)) }}</dd>
      <dt>启动时间</dt><dd>{{ localTime.format(new Date(snapshot.started_at)) }}</dd>
      <dt>运行时长</dt><dd>{{ duration(snapshot.uptime_seconds) }}</dd>
    </dl>
    <p v-if="error" role="alert">{{ error }}{{ snapshot ? '刷新失败，仍显示上次成功获取的数据。' : '' }}</p>
    <div role="status">
      <button class="button primary wide" :disabled="!!pending" @click="refresh">
        <RefreshCw :size="16" aria-hidden="true" />{{ pending ? '加载中…' : error ? '重试' : '刷新' }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
dialog { width: min(420px, calc(100% - 32px)); padding: 22px; border: none; border-radius: var(--radius); color: var(--ink); font-size: 14px; box-shadow: 0 20px 64px #1e193533; }
dialog::backdrop { background: #1e193566; }
.heading { display: flex; align-items: center; justify-content: space-between; }
p, dt { color: var(--muted); }
p { margin-top: 10px; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 12px; border-block: 1px solid var(--line); padding-block: 16px; }
dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
[role=alert] { color: #a42643; }
[role=status] { margin-top: 18px; }
@media (max-width: 400px) {
  dl { grid-template-columns: 1fr; gap: 4px; }
  dd { text-align: left; margin-bottom: 6px; }
}
</style>
