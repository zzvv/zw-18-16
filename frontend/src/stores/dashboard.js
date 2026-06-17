import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { getDashboard } from '../api/dashboard.js'

export const useDashboardStore = defineStore('dashboard', () => {
  const stats = ref(null)
  const mileageTrend = ref([])
  const expenseTrend = ref([])
  const upcomingMaintenance = ref([])
  const recentDispatches = ref([])

  const loading = ref(false)
  const error = ref(null)
  const lastUpdated = ref(null)
  const degraded = ref(false)

  const statCards = computed(() => {
    if (!stats.value) return []
    const s = stats.value
    return [
      { label: '车辆总数', value: s.total_vehicles, color: '#409eff' },
      { label: '可用车辆', value: s.available_vehicles, color: '#67c23a' },
      { label: '出车中', value: s.on_duty_vehicles, color: '#e6a23c' },
      { label: '维修中', value: s.in_repair_vehicles, color: '#f56c6c' },
      { label: '司机总数', value: s.total_drivers, color: '#409eff' },
      { label: '待派车', value: s.pending_dispatches, color: '#909399' },
      { label: '今日完成', value: s.completed_dispatches_today, color: '#67c23a' },
      { label: '本月费用', value: '¥' + (s.total_expenses_this_month || 0).toFixed(2), color: '#f56c6c' },
    ]
  })

  const isDataStale = computed(() => {
    if (!lastUpdated.value) return true
    const diff = Date.now() - lastUpdated.value
    return diff > 2 * 60 * 1000
  })

  const isDegraded = computed(() => {
    return degraded.value
  })

  async function fetchDashboard(showError = true) {
    loading.value = true
    try {
      const data = await getDashboard()
      stats.value = data.stats
      mileageTrend.value = data.mileage_trend || []
      expenseTrend.value = data.expense_trend || []
      upcomingMaintenance.value = data.upcoming_maintenance || []
      recentDispatches.value = data.recent_dispatches || []
      error.value = null
      degraded.value = false
      lastUpdated.value = Date.now()
      return data
    } catch (err) {
      if (stats.value) {
        degraded.value = true
      }
      if (showError) {
        error.value = err.response?.data?.detail || '获取看板数据失败，请稍后重试'
      }
      throw err
    } finally {
      loading.value = false
    }
  }

  function clearError() {
    error.value = null
  }

  function $reset() {
    stats.value = null
    mileageTrend.value = []
    expenseTrend.value = []
    upcomingMaintenance.value = []
    recentDispatches.value = []
    loading.value = false
    error.value = null
    lastUpdated.value = null
    degraded.value = false
  }

  return {
    stats,
    mileageTrend,
    expenseTrend,
    upcomingMaintenance,
    recentDispatches,
    loading,
    error,
    lastUpdated,
    degraded,
    statCards,
    isDataStale,
    isDegraded,
    fetchDashboard,
    clearError,
    $reset,
  }
})
