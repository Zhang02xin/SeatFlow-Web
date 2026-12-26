<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ArrowLeft, CalendarDays, CircleCheck, Clock3, CreditCard, MapPin, RefreshCw, Ticket, X } from 'lucide-vue-next'
import { useRoute } from 'vue-router'
import { api, errorText } from '../api'
import { buyer } from '../identity'
import { countdown, dateTime, money, orderStatus, seatLabel } from '../domain'
import type { Order } from '../types'

const id = String(useRoute().params.id)
const owner = buyer.value
const order = ref<Order>()
const busy = ref(false)
const loading = ref(false)
const issue = ref('')
const actionIssue = ref('')
const cancelDialog = ref<HTMLDialogElement | null>(null)
const now = ref(Date.now())
const remaining = computed(() => order.value ? countdown(order.value.expires_at, now.value) : null)
const awaiting = computed(() => order.value?.status === 'PENDING_PAYMENT')
let active = true
let read: AbortController | undefined

async function refresh() {
  if (read || busy.value || !active) return
  const request = new AbortController()
  read = request
  loading.value = true
  try {
    const data = await api.order(owner, id, request.signal)
    if (!request.signal.aborted) { order.value = data; issue.value = '' }
  } catch (failure) {
    if (!request.signal.aborted) issue.value = errorText(failure)
  } finally {
    if (read === request) { read = undefined; loading.value = false }
  }
}
async function act(action: 'pay' | 'cancel') {
  if (busy.value || !awaiting.value) return
  busy.value = true
  actionIssue.value = ''
  read?.abort()
  read = undefined
  loading.value = false
  try {
    const state = await api.orderAction(owner, id, action)
    if (active && order.value) order.value = { ...order.value, ...state }
  } catch (failure) {
    if (active) actionIssue.value = errorText(failure)
  } finally {
    busy.value = false
    if (active) void refresh()
  }
}

function openCancelDialog() {
  if (!busy.value && awaiting.value) cancelDialog.value?.showModal()
}

function confirmCancel() {
  const dialog = cancelDialog.value
  if (!dialog?.open || busy.value || loading.value || !awaiting.value) return
  dialog.close()
  void act('cancel')
}

let clock: ReturnType<typeof setInterval>
let poll: ReturnType<typeof setInterval>
onMounted(() => {
  void refresh()
  clock = setInterval(() => { now.value = Date.now() }, 1000)
  poll = setInterval(() => { if (!document.hidden && (awaiting.value || !order.value)) void refresh() }, 4000)
})
onUnmounted(() => { active = false; read?.abort(); clearInterval(clock); clearInterval(poll) })
</script>

<template>
  <main class="shell inner-page order-page">
    <RouterLink class="back-link" to="/orders"><ArrowLeft :size="16" /> 返回我的订单</RouterLink>
    <div class="page-heading"><div><p class="eyebrow">订单详情</p><h1>{{ order?.event.title ?? '查看订单' }}</h1><p v-if="order">订单 #{{ order.id }}</p></div>
      <button class="button outline compact" :disabled="loading || busy" @click="refresh"><RefreshCw :size="15" /> 刷新订单</button>
    </div>
    <p v-if="issue" class="notice error" role="alert">{{ issue }}</p>
    <p v-if="loading && !order" class="notice" role="status">正在读取订单…</p>
    <div v-if="order" class="booking-grid order-grid">
      <section class="panel order-ticket">
        <div class="ticket-top"><span class="soft-icon"><Ticket :size="22" /></span><div><h2>座位与票价</h2><p>价格和座位以本订单快照为准</p></div></div>
        <div class="ticket-meta"><span><CalendarDays :size="18" />{{ dateTime(order.showtime.starts_at, order.venue.time_zone) }}</span><span><MapPin :size="18" />{{ order.venue.name }}</span></div>
        <ul class="ticket-items">
          <li v-for="item in order.items" :key="item.seat_id"><span>{{ seatLabel(item) }}</span><strong>{{ money(item.unit_price_minor, order.currency) }}</strong></li>
        </ul>
        <div class="ticket-bottom"><span>共 {{ order.seat_count }} 张票</span><strong>{{ money(order.total_minor, order.currency) }}</strong></div>
      </section>
      <aside class="panel summary-panel order-state">
        <div class="summary-heading"><span class="soft-icon"><component :is="order.status === 'PAID' ? CircleCheck : Clock3" :size="21" /></span><h2>订单状态</h2></div>
        <span class="chip order-chip" :class="order.status" data-test="order-status">{{ orderStatus[order.status] }}</span>
        <template v-if="awaiting">
          <div class="countdown"><span>预留剩余时间</span><strong data-test="countdown">{{ remaining?.label }}</strong></div>
          <p v-if="remaining?.seconds === 0" class="notice" data-test="awaiting-release">已到预留截止时间，座位仍可能被占用。页面会等后台更新订单状态。</p>
          <button class="button primary wide" :disabled="busy" @click="act('pay')"><CreditCard :size="18" /> 模拟支付</button>
          <button class="button outline wide secondary-action" aria-haspopup="dialog" :disabled="busy" @click="openCancelDialog">取消订单</button>
          <dialog ref="cancelDialog" class="panel cancel-dialog" aria-labelledby="cancel-title" aria-describedby="cancel-description">
            <div class="cancel-dialog-heading">
              <h2 id="cancel-title">确认取消订单？</h2>
              <button type="button" class="icon-button" aria-label="关闭" @click="cancelDialog?.close()"><X :size="20" aria-hidden="true" /></button>
            </div>
            <p id="cancel-description">取消后将释放此订单预留的座位。</p>
            <div class="cancel-dialog-actions">
              <button type="button" class="button outline" autofocus @click="cancelDialog?.close()">返回</button>
              <button type="button" class="button primary" :disabled="busy || loading" @click="confirmCancel">确认取消</button>
            </div>
          </dialog>
        </template>
        <p v-else-if="order.status === 'PAID'" class="notice success">支付已确认，座位已售出。</p>
        <p v-else class="notice">订单已关闭，后台已释放本单座位。历史明细仍可查看。</p>
        <p v-if="actionIssue" class="notice error" role="alert">{{ actionIssue }}</p>
        <dl class="order-times">
          <div><dt>下单时间</dt><dd>{{ dateTime(order.created_at, order.venue.time_zone) }}</dd></div>
          <div><dt>预留截止</dt><dd>{{ dateTime(order.expires_at, order.venue.time_zone) }}</dd></div>
          <div v-if="order.paid_at"><dt>支付时间</dt><dd>{{ dateTime(order.paid_at, order.venue.time_zone) }}</dd></div>
          <div v-if="order.closed_at"><dt>关闭时间</dt><dd>{{ dateTime(order.closed_at, order.venue.time_zone) }}</dd></div>
        </dl>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.cancel-dialog {
  color: inherit;
  width: min(420px, calc(100% - 32px));
  padding: 22px;
  box-shadow: 0 16px 48px #21164238;
}
.cancel-dialog::backdrop { background: #21164280; }
.cancel-dialog-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.cancel-dialog-heading h2 { font-size: 21px; }
.cancel-dialog p { margin-top: 8px; color: var(--muted); }
.cancel-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 10px; margin-top: 22px; }
</style>
