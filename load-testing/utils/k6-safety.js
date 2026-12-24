import http from 'k6/http'
import { URL } from 'https://jslib.k6.io/url/1.0.0/index.js'

export function validateNonProductionTarget({ targetEnv, baseUrl, stagingHostAllowlist = [], allowStagingTests }) {
  targetEnv = String(targetEnv || '').toLowerCase()
  if (!['local', 'staging'].includes(targetEnv) || !baseUrl) {
    throw new Error('Set TEST_ENV=local or staging and provide BASE_URL explicitly')
  }

  let parsed
  try {
    parsed = new URL(baseUrl)
  } catch {
    throw new Error('BASE_URL must be a valid API origin')
  }

  const rawHost = parsed.hostname.toLowerCase()
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost
  const productionHosts = new Set([
    'hotel-feedback-management-system.onrender.com',
    'hotel-feedback-management-system.vercel.app',
  ])
  if (productionHosts.has(host) || host.endsWith('.vercel.app')) {
    throw new Error('Production and Vercel URLs are blocked by this test setup')
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '::1'])
  if (targetEnv === 'local') {
    if (!localHosts.has(host)) throw new Error('TEST_ENV=local requires a loopback BASE_URL')
    if (parsed.protocol !== 'http:') throw new Error('Local tests must use HTTP on loopback')
  } else {
    const allowlist = Array.isArray(stagingHostAllowlist)
      ? stagingHostAllowlist.map((value) => String(value).trim().toLowerCase()).filter(Boolean)
      : []
    if (allowlist.length === 0 || allowlist.some((value) => value.includes('://') || value.includes('/') || value.includes('*') || value.includes(':'))) {
      throw new Error('Staging tests require a comma-separated STAGING_HOST_ALLOWLIST of exact hostnames')
    }
    if (!allowlist.includes(host) || localHosts.has(host)) {
      throw new Error('BASE_URL hostname is not in STAGING_HOST_ALLOWLIST')
    }
    if (parsed.protocol !== 'https:' || allowStagingTests !== 'YES') {
      throw new Error('Staging tests require HTTPS and ALLOW_STAGING_TESTS=YES')
    }
  }

  return baseUrl.replace(/\/+$/, '')
}

export function requireNonProductionTarget() {
  return validateNonProductionTarget({
    targetEnv: __ENV.TEST_ENV,
    baseUrl: __ENV.BASE_URL,
    stagingHostAllowlist: (__ENV.STAGING_HOST_ALLOWLIST || '').split(','),
    allowStagingTests: __ENV.ALLOW_STAGING_TESTS,
  })
}

export function requireMutationApproval() {
  if ((__ENV.TEST_ENV || '').toLowerCase() !== 'local') {
    throw new Error('API-mutating k6 tests are restricted to a local backend and local MongoDB')
  }
  if (__ENV.ALLOW_MUTATING_TESTS !== 'YES') {
    throw new Error('Mutating tests require ALLOW_MUTATING_TESTS=YES')
  }
  if (__ENV.TEST_DATABASE_CONFIRMATION !== 'DEDICATED_TEST_DATABASE') {
    throw new Error('Set TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE only after checking the backend database target')
  }
  if (__ENV.API_TEST_DATABASE_NAME !== 'hotel_feedback_loadtest') {
    throw new Error('Mutating API tests require API_TEST_DATABASE_NAME=hotel_feedback_loadtest')
  }
  if (__ENV.APP_DATABASE_ENV !== 'test' || (__ENV.NODE_ENV || '').toLowerCase() === 'production') {
    throw new Error('Mutating API tests require APP_DATABASE_ENV=test and a nonproduction NODE_ENV')
  }
  const databaseHost = (__ENV.API_TEST_DATABASE_HOST || '').toLowerCase()
  const localDatabaseHosts = new Set(['localhost', '127.0.0.1', '::1'])
  if ((__ENV.TEST_ENV || '').toLowerCase() === 'local' && !localDatabaseHosts.has(databaseHost)) {
    throw new Error('Local API mutation tests require API_TEST_DATABASE_HOST to be a loopback host')
  }
  if ((__ENV.TEST_ENV || '').toLowerCase() === 'staging' && __ENV.ALLOW_STAGING_MUTATIONS !== 'YES') {
    throw new Error('Staging writes require ALLOW_STAGING_MUTATIONS=YES')
  }
}

export function verifyConnectedTestDatabase(baseUrl) {
  const response = http.get(`${baseUrl}/api/health`, {
    tags: { endpoint: 'test_database_preflight' },
  })
  const databaseName = response.headers['X-Test-Database-Name'] || response.headers['x-test-database-name'] || ''
  const databaseHost = (response.headers['X-Test-Database-Host'] || response.headers['x-test-database-host'] || '').toLowerCase()
  let body = null
  try { body = response.json() } catch { /* fail closed below */ }
  if (response.status !== 200 || body?.success !== true
    || databaseName !== 'hotel_feedback_loadtest'
    || databaseHost !== (__ENV.API_TEST_DATABASE_HOST || '').toLowerCase()) {
    throw new Error('Backend database preflight failed; no mutation was started')
  }
  return databaseName
}

export function requireRateLimitApproval() {
  if (__ENV.ALLOW_RATE_LIMIT_TEST !== 'YES') {
    throw new Error('The 101-request limiter test requires ALLOW_RATE_LIMIT_TEST=YES')
  }
  if ((__ENV.TEST_ENV || '').toLowerCase() === 'staging' && __ENV.ALLOW_STAGING_RATE_LIMIT_TEST !== 'YES') {
    throw new Error('Staging limiter tests require ALLOW_STAGING_RATE_LIMIT_TEST=YES')
  }
}

export function resultSummary(data, category, defaultName) {
  const rawName = String(__ENV.RESULT_NAME || defaultName).trim()
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || defaultName
  const timestamp = new Date().toISOString().replace(/[-:.]/g, '')
  const suffix = `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`
  const filename = `load-testing/results/${category}/${safeName}-${timestamp}-${suffix}.json`
  return {
    [filename]: JSON.stringify({ ...data, testCategory: category, resultName: safeName }, null, 2),
  }
}

