<template>
  <div class="dashboard">
    <div class="dashboard-header">
      <div class="header-left">
        <el-tag :type="dashboardStore.isDataStale ? 'warning' : 'success'" size="small" class="status-tag">
          <el-icon v-if="!dashboardStore.loading" style="margin-right: 4px;">
            <component :is="dashboardStore.isDataStale ? 'Warning' : 'CircleCheck'" />
          </el-icon>
          <el-icon v-else class="is-loading" style="margin-right: 4px;"><Loading /></el-icon>
          {{ statusText }}
        </el-tag>
        <span v-if="dashboardStore.lastUpdated" class="update-time">
          更新于 {{ formatUpdateTime(dashboardStore.lastUpdated) }}
        </span>
      </div>
      <div class="header-right">
        <el-button size="small" :icon="Refresh" :loading="dashboardStore.loading" @click="manualRefresh">
          刷新数据
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="dashboardStore.error && !dashboardStore.loading"
      type="error"
      show-icon
      :closable="false"
      class="error-alert"
    >
      <template #title>
        <span>{{ dashboardStore.error }}</span>
        <el-button
          type="primary"
          link
          size="small"
          style="margin-left: 12px;"
          @click="manualRefresh"
        >
          点击重试
        </el-button>
      </template>
    </el-alert>

    <el-row :gutter="16" v-loading="dashboardStore.loading && !dashboardStore.stats">
      <el-col :span="6" v-for="(item, index) in displayStatCards" :key="item.label">
        <el-card shadow="hover" class="stat-card" :class="{ 'stat-card-error': dashboardStore.error && !dashboardStore.stats }">
          <div class="stat-value" :style="{ color: dashboardStore.error && !dashboardStore.stats ? '#909399' : item.color }">
            <template v-if="dashboardStore.error && !dashboardStore.stats">--</template>
            <template v-else>{{ item.value }}</template>
          </div>
          <div class="stat-label">{{ item.label }}</div>
          <div v-if="dashboardStore.error && !dashboardStore.stats" class="stat-error-tip">数据获取失败</div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="16" class="mt-16" v-loading="dashboardStore.loading && !dashboardStore.stats">
      <el-col :span="12">
        <el-card title="近7日里程趋势">
          <div ref="mileageChart" style="height: 280px;"></div>
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card title="近6个月费用趋势">
          <div ref="expenseChart" style="height: 280px;"></div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="16" class="mt-16" v-loading="dashboardStore.loading && !dashboardStore.stats">
      <el-col :span="12">
        <el-card>
          <template #header>近期维保提醒</template>
          <el-table :data="dashboardStore.upcomingMaintenance" size="small" empty-text="暂无维保提醒">
            <el-table-column prop="vehicle.plate_no" label="车牌" width="120" />
            <el-table-column prop="maintenance_type" label="类型" />
            <el-table-column prop="scheduled_date" label="计划日期" width="120">
              <template #default="{ row }">{{ fmtDate(row.scheduled_date) }}</template>
            </el-table-column>
            <el-table-column prop="days_until" label="剩余天数" width="90">
              <template #default="{ row }">
                <el-tag v-if="row.days_until <= 3" type="danger" size="small">{{ row.days_until }}天</el-tag>
                <el-tag v-else-if="row.days_until <= 7" type="warning" size="small">{{ row.days_until }}天</el-tag>
                <span v-else>{{ row.days_until }}天</span>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card>
          <template #header>最近调度单</template>
          <el-table :data="dashboardStore.recentDispatches" size="small" empty-text="暂无调度记录">
            <el-table-column prop="order_no" label="单号" width="160" />
            <el-table-column prop="destination" label="目的地" />
            <el-table-column prop="status" label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="statusType(row.status)" size="small">{{ statusText(row.status) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="created_at" label="创建时间" width="160">
              <template #default="{ row }">{{ fmtDateTime(row.created_at) }}</template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick, computed, watch } from 'vue'
import * as echarts from 'echarts'
import { useDashboardStore } from '../stores/dashboard.js'
import { ElMessage } from 'element-plus'
import { Refresh, Loading, Warning, CircleCheck } from '@element-plus/icons-vue'

const dashboardStore = useDashboardStore()
const mileageChart = ref(null)
const expenseChart = ref(null)
let refreshInterval = null
let mcInstance = null
let ecInstance = null

const REFRESH_INTERVAL = 30 * 1000

const statusText = computed(() => {
  if (dashboardStore.loading) return '数据刷新中...'
  if (dashboardStore.error) return '数据异常'
  if (dashboardStore.isDataStale) return '数据待更新'
  return '数据正常'
})

const defaultStatCards = [
  { label: '车辆总数', value: 0, color: '#409eff' },
  { label: '可用车辆', value: 0, color: '#67c23a' },
  { label: '出车中', value: 0, color: '#e6a23c' },
  { label: '维修中', value: 0, color: '#f56c6c' },
  { label: '司机总数', value: 0, color: '#409eff' },
  { label: '待派车', value: 0, color: '#909399' },
  { label: '今日完成', value: 0, color: '#67c23a' },
  { label: '本月费用', value: '¥0.00', color: '#f56c6c' },
]

const displayStatCards = computed(() => {
  if (dashboardStore.statCards.length > 0) {
    return dashboardStore.statCards
  }
  return defaultStatCards
})

function fmtDate(d) {
  if (!d) return '-'
  return d.split('T')[0]
}

function fmtDateTime(d) {
  if (!d) return '-'
  return d.replace('T', ' ').substring(0, 16)
}

function formatUpdateTime(timestamp) {
  const date = new Date(timestamp)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}

function statusText(s) {
  const map = { pending: '待派车', assigned: '已派车', in_progress: '进行中', completed: '已完成' }
  return map[s] || s
}

function statusType(s) {
  const map = { pending: 'info', assigned: 'warning', in_progress: 'primary', completed: 'success' }
  return map[s] || 'info'
}

function initCharts() {
  if (!mileageChart.value || !expenseChart.value) return

  if (!mcInstance) {
    mcInstance = echarts.init(mileageChart.value)
  }
  mcInstance.setOption({
    tooltip: {},
    xAxis: { type: 'category', data: dashboardStore.mileageTrend.map(i => i.date) },
    yAxis: { type: 'value', name: '公里' },
    series: [{ data: dashboardStore.mileageTrend.map(i => i.mileage), type: 'bar', itemStyle: { color: '#409eff' } }]
  })

  if (!ecInstance) {
    ecInstance = echarts.init(expenseChart.value)
  }
  ecInstance.setOption({
    tooltip: {},
    xAxis: { type: 'category', data: dashboardStore.expenseTrend.map(i => i.month) },
    yAxis: { type: 'value', name: '元' },
    series: [{ data: dashboardStore.expenseTrend.map(i => i.amount), type: 'line', smooth: true, areaStyle: { color: 'rgba(103,194,58,0.2)' }, itemStyle: { color: '#67c23a' } }]
  })
}

async function fetchData(showMessage = false) {
  try {
    await dashboardStore.fetchDashboard(true)
    await nextTick()
    initCharts()
    if (showMessage) {
      ElMessage.success('数据刷新成功')
    }
  } catch (err) {
    if (showMessage) {
      ElMessage.error('数据刷新失败，请稍后重试')
    }
  }
}

async function manualRefresh() {
  await fetchData(true)
}

function handleResize() {
  mcInstance?.resize()
  ecInstance?.resize()
}

watch(
  () => [dashboardStore.mileageTrend, dashboardStore.expenseTrend],
  () => {
    if (dashboardStore.stats) {
      nextTick(() => initCharts())
    }
  },
  { deep: true }
)

onMounted(async () => {
  await fetchData(false)
  refreshInterval = setInterval(() => {
    fetchData(false)
  }, REFRESH_INTERVAL)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  if (refreshInterval) {
    clearInterval(refreshInterval)
    refreshInterval = null
  }
  window.removeEventListener('resize', handleResize)
  if (mcInstance) {
    mcInstance.dispose()
    mcInstance = null
  }
  if (ecInstance) {
    ecInstance.dispose()
    ecInstance = null
  }
})
</script>

<style scoped>
.dashboard {
  position: relative;
}

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding: 8px 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.status-tag {
  display: inline-flex;
  align-items: center;
}

.update-time {
  font-size: 12px;
  color: #909399;
}

.error-alert {
  margin-bottom: 16px;
}

.stat-card {
  text-align: center;
  transition: all 0.3s;
}

.stat-card-error {
  background-color: #fafafa;
}

.stat-value {
  font-size: 24px;
  font-weight: 700;
  transition: all 0.3s;
}

.stat-label {
  font-size: 13px;
  color: #666;
  margin-top: 6px;
}

.stat-error-tip {
  font-size: 11px;
  color: #f56c6c;
  margin-top: 4px;
}

.mt-16 {
  margin-top: 16px;
}

.is-loading {
  animation: rotate 1s linear infinite;
}

@keyframes rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
