export function requireNonProductionTarget() {
  const targetEnv = (__ENV.TEST_ENV || '').toLowerCase()
  const baseUrl = __ENV.BASE_URL
  if (!['local', 'staging'].includes(targetEnv) || !baseUrl) {
    throw new Error('Set TEST_ENV=local or staging and provide BASE_URL explicitly')
  }

  let parsed
  try {
    parsed = new URL(baseUrl)
  } catch {
    throw new Error('BASE_URL must be a valid API origin')
  }

  const host = parsed.hostname.toLowerCase()
  const productionHosts = new Set([
    'hotel-feedback-management-system.onrender.com',
    'hotel-feedback-management-system.vercel.app',
  ])
  if (productionHosts.has(host)) throw new Error('Production URLs are blocked by this test setup')

  const localHosts = new Set(['localhost', '127.0.0.1', '::1'])
  if (targetEnv === 'local') {
    if (!localHosts.has(host)) throw new Error('TEST_ENV=local requires a loopback BASE_URL')
    if (parsed.protocol !== 'http:') throw new Error('Local tests must use HTTP on loopback')
  } else {
    const expectedHost = (__ENV.STAGING_HOST || '').toLowerCase()
    if (!expectedHost || parsed.host.toLowerCase() !== expectedHost || localHosts.has(host)) {
      throw new Error('Staging tests require BASE_URL to exactly match STAGING_HOST')
    }
    if (parsed.protocol !== 'https:' || __ENV.ALLOW_STAGING_TESTS !== 'YES') {
      throw new Error('Staging tests require HTTPS and ALLOW_STAGING_TESTS=YES')
    }
  }

  return baseUrl.replace(/\/+$/, '')
}

export function requireMutationApproval() {
  if (__ENV.ALLOW_MUTATING_TESTS !== 'YES') {
    throw new Error('Mutating tests require ALLOW_MUTATING_TESTS=YES')
  }
  if (__ENV.TEST_DATABASE_CONFIRMATION !== 'DEDICATED_TEST_DATABASE') {
    throw new Error('Set TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE only after checking the backend database target')
  }
  if ((__ENV.TEST_ENV || '').toLowerCase() === 'staging' && __ENV.ALLOW_STAGING_MUTATIONS !== 'YES') {
    throw new Error('Staging writes require ALLOW_STAGING_MUTATIONS=YES')
  }
}

export function resultSummary(data, category, defaultName) {
  const rawName = String(__ENV.RESULT_NAME || defaultName).trim()
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || defaultName
  const timestamp = new Date().toISOString().replace(/[-:.]/g, '')
  const suffix = Math.random().toString(36).slice(2, 8)
  const filename = `load-testing/results/${category}/${safeName}-${timestamp}-${suffix}.json`
  return {
    [filename]: JSON.stringify({ ...data, testCategory: category, resultName: safeName }, null, 2),
  }
}
