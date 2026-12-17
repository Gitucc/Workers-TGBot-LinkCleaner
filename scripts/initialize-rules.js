export async function initializeRules(deployUrl, key) {
  if (!deployUrl) throw new Error('缺少部署地址 DEPLOY_URL')

  const response = await fetch(new URL('/update-rules', deployUrl), {
    method: 'POST',
    headers: { 'X-Admin-Key': key },
    redirect: 'error',
  })
  if (response.status !== 200) {
    throw new Error(`规则初始化失败: HTTP ${response.status}`)
  }

  const result = await response.json()
  if (result.status !== 'ok') {
    throw new Error(`规则未更新 (${result.status}): ${result.reason}`)
  }
  return result.count
}

if (import.meta.main) {
  const count = await initializeRules(
    process.env.DEPLOY_URL,
    process.env.RULE_UPDATE_KEY,
  )
  console.log(`已更新 ${count} 条规则`)
}
