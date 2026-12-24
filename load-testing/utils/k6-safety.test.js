import { validateNonProductionTarget } from './k6-safety.js'

const tests = [
  {
    name: 'accepts local HTTP on IPv4 loopback',
    input: { targetEnv: 'local', baseUrl: 'http://127.0.0.1:8000' },
    expected: 'http://127.0.0.1:8000',
  },
  {
    name: 'accepts local HTTP on localhost and trims trailing slashes',
    input: { targetEnv: 'local', baseUrl: 'http://localhost:8000///' },
    expected: 'http://localhost:8000',
  },
  {
    name: 'accepts local HTTP on IPv6 loopback',
    input: { targetEnv: 'local', baseUrl: 'http://[::1]:8000' },
    expected: 'http://[::1]:8000',
  },
  {
    name: 'rejects HTTPS in local mode',
    input: { targetEnv: 'local', baseUrl: 'https://127.0.0.1:8000' },
    rejects: true,
  },
  {
    name: 'rejects a non-HTTP protocol in local mode',
    input: { targetEnv: 'local', baseUrl: 'ftp://127.0.0.1:8000' },
    rejects: true,
  },
  {
    name: 'rejects a non-loopback host in local mode',
    input: { targetEnv: 'local', baseUrl: 'http://127.0.0.2:8000' },
    rejects: true,
  },
  {
    name: 'rejects the production Render hostname',
    input: { targetEnv: 'staging', baseUrl: 'https://hotel-feedback-management-system.onrender.com', stagingHostAllowlist: ['hotel-feedback-management-system.onrender.com'], allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'rejects the production Vercel hostname',
    input: { targetEnv: 'staging', baseUrl: 'https://hotel-feedback-management-system.vercel.app', stagingHostAllowlist: ['hotel-feedback-management-system.vercel.app'], allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'rejects every Vercel hostname',
    input: { targetEnv: 'staging', baseUrl: 'https://preview-team.vercel.app', stagingHostAllowlist: ['preview-team.vercel.app'], allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'accepts an exact allowlisted HTTPS staging hostname',
    input: { targetEnv: 'staging', baseUrl: 'https://staging.example.test:8443', stagingHostAllowlist: ['staging.example.test'], allowStagingTests: 'YES' },
    expected: 'https://staging.example.test:8443',
  },
  {
    name: 'rejects HTTP in staging mode',
    input: { targetEnv: 'staging', baseUrl: 'http://staging.example.test', stagingHostAllowlist: ['staging.example.test'], allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'rejects a hostname not exactly in the staging allowlist',
    input: { targetEnv: 'staging', baseUrl: 'https://staging.example.test.evil.test', stagingHostAllowlist: ['staging.example.test'], allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'rejects staging without explicit staging approval',
    input: { targetEnv: 'staging', baseUrl: 'https://staging.example.test', stagingHostAllowlist: ['staging.example.test'] },
    rejects: true,
  },
  {
    name: 'rejects staging without an allowlist',
    input: { targetEnv: 'staging', baseUrl: 'https://staging.example.test', allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'rejects wildcard staging allowlists',
    input: { targetEnv: 'staging', baseUrl: 'https://staging.example.test', stagingHostAllowlist: ['*.example.test'], allowStagingTests: 'YES' },
    rejects: true,
  },
  {
    name: 'rejects an unsupported environment',
    input: { targetEnv: 'production', baseUrl: 'https://example.test' },
    rejects: true,
  },
  {
    name: 'rejects an invalid URL',
    input: { targetEnv: 'local', baseUrl: 'not a URL' },
    rejects: true,
  },
]

export const options = { vus: 1, iterations: 1 }

export default function () {
  for (const testCase of tests) {
    let result
    let threw = false
    try {
      result = validateNonProductionTarget(testCase.input)
    } catch {
      threw = true
    }

    if (testCase.rejects && !threw) {
      throw new Error(`URL safety case failed: ${testCase.name} should reject`)
    }
    if (!testCase.rejects && (threw || result !== testCase.expected)) {
      throw new Error(`URL safety case failed: ${testCase.name} should accept ${testCase.expected}`)
    }
  }
}
