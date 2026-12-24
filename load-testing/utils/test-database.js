export async function connectDedicatedTestDatabase(mongoose) {
  const uri = process.env.PAYMENT_TEST_MONGODB_URI
  const targetEnv = (process.env.TEST_ENV || '').toLowerCase()
  if (!uri || !['local', 'staging'].includes(targetEnv)) {
    throw new Error('Payment integration tests require TEST_ENV and PAYMENT_TEST_MONGODB_URI')
  }
  if (process.env.TEST_DATABASE_CONFIRMATION !== 'DEDICATED_TEST_DATABASE') {
    throw new Error('Confirm the isolated test database with TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE')
  }
  if (targetEnv === 'staging' && process.env.ALLOW_STAGING_MUTATIONS !== 'YES') {
    throw new Error('Staging database tests require ALLOW_STAGING_MUTATIONS=YES')
  }

  let parsed
  try {
    parsed = new URL(uri)
  } catch {
    throw new Error('PAYMENT_TEST_MONGODB_URI is invalid')
  }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  if (!/(test|loadtest)/i.test(databaseName)) {
    throw new Error('The payment test database name must include test or loadtest')
  }

  if (targetEnv === 'local' && !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname.toLowerCase())) {
    throw new Error('TEST_ENV=local requires a loopback MongoDB host')
  }
  if (targetEnv === 'staging') {
    const expectedHost = (process.env.PAYMENT_TEST_MONGODB_HOST || '').toLowerCase()
    if (!expectedHost || parsed.hostname.toLowerCase() !== expectedHost) {
      throw new Error('Staging MongoDB host must exactly match PAYMENT_TEST_MONGODB_HOST')
    }
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName) {
    await mongoose.disconnect()
    throw new Error('Payment settlement tests require a MongoDB replica set')
  }
  return { databaseName, replicaSet: hello.setName }
}
