<script setup lang="ts">
import { ref } from 'vue'
import { ArrowDown, ArrowRight, RefreshCw, Ticket } from 'lucide-vue-next'
import { api, errorText } from '../api'
import { useCursorPage } from '../composables/useCursorPage'
import { dateTime, money, orderStatus, seatLabel } from '../domain'
import { buyer } from '../identity'
import type { ID, Order } from '../types'

const owner = buyer.value
const page = useCursorPage<Order, string>((cursor, signal) => api.orders(owner, cursor, signal).then(result => ({ items: result.items, next: result.next_cursor })), errorText)
const { items: orders, cursor, busy, error, loaded, signal, load } = page
const cancelling = ref<ID>()

async function cancel(order: Order) {
  if (cancelling.value || busy.value) return
  cancelling.value = order.id
  error.value = ''
  try {
    Object.assign(order, await api.orderAction(owner, order.id, 'cancel'))
  } catch (failure) {
    if (!signal.aborted) error.value = errorText(failure)
    try {
      Object.assign(order, await api.order(owner, order.id, signal))
    } catch { /* 保留本次操作反馈，用户可以手动刷新。 */ }
  } finally { cancelling.value = undefined }
}

</script>

<template>
  <main class="shell inner-page order-page">
    <div class="page-heading">
      <div><p class="eyebrow">订单记录</p><h1>我的订单</h1><p>查看用户 {{ owner }} 的购票记录。</p></div>
      <button class="button outline compact" :disabled="busy || !!cancelling" @click="load()"><RefreshCw :size="15" /> 刷新订单</button>
    </div>
    <div v-if="error" class="notice error" role="alert">{{ error }}</div>
    <p v-if="busy && !loaded" class="notice" role="status">正在加载订单…</p>
    <section v-if="loaded && !orders.length" class="panel empty-orders">
      <span class="soft-icon"><Ticket :size="27" /></span><h2>暂时没有订单</h2><p>选一部想看的电影，购票记录会显示在这里。</p>
      <RouterLink class="button primary" to="/">浏览影片 <ArrowRight :size="17" /></RouterLink>
    </section>
    <div v-if="orders.length" class="order-list">
      <article v-for="order in orders" :key="order.id" class="panel order-card" :data-order-id="order.id">
        <span class="soft-icon order-card-icon"><Ticket :size="24" /></span>
        <div class="order-card-main">
          <div class="order-card-title"><h2>{{ order.event.title }}</h2><span class="chip order-chip" :class="order.status">{{ orderStatus[order.status] }}</span></div>
          <p>{{ dateTime(order.showtime.starts_at, order.venue.time_zone) }} · {{ order.venue.name }}</p>
          <p class="order-preview">{{ order.items.slice(0, 2).map(seatLabel).join('、') }}<span v-if="order.seat_count > 2"> 等 {{ order.seat_count }} 座</span></p>
          <p class="order-id">订单 #{{ order.id }}</p>
        </div>
        <div class="order-card-end">
          <strong>{{ money(order.total_minor, order.currency) }}</strong>
          <div>
            <button v-if="order.status === 'PENDING_PAYMENT'" class="text-button" :disabled="!!cancelling || busy" @click="cancel(order)">取消订单</button>
            <RouterLink class="button outline compact" :to="'/orders/' + order.id">{{ order.status === 'PENDING_PAYMENT' ? '继续支付' : '查看订单' }} <ArrowRight :size="15" /></RouterLink>
          </div>
        </div>
      </article>
    </div>
    <div v-if="cursor" class="more-row"><button class="button outline" :disabled="busy || !!cancelling" @click="load(true)">加载更多订单 <ArrowDown :size="16" /></button></div>
  </main>
</template>
