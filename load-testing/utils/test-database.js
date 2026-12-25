export async function connectDedicatedTestDatabase(mongoose) {
  const uri = process.env.PAYMENT_TEST_MONGODB_URI
  const targetEnv = (process.env.TEST_ENV || '').toLowerCase()
  const expectedDatabaseName = process.env.PAYMENT_TEST_DATABASE_NAME

  if (
    process.env.APP_DATABASE_ENV !== 'test' ||
    (process.env.NODE_ENV || '').toLowerCase() === 'production'
  ) {
    throw new Error(
      'MongoDB-writing Node tests require APP_DATABASE_ENV=test and a nonproduction NODE_ENV'
    )
  }

  if (!uri || !['local', 'staging'].includes(targetEnv)) {
    throw new Error(
      'Payment integration tests require TEST_ENV and PAYMENT_TEST_MONGODB_URI'
    )
  }

  if (process.env.ALLOW_MUTATING_TESTS !== 'YES') {
    throw new Error(
      'MongoDB-writing Node tests require ALLOW_MUTATING_TESTS=YES'
    )
  }

  if (process.env.TEST_DATABASE_CONFIRMATION !== 'DEDICATED_TEST_DATABASE') {
    throw new Error(
      'Confirm the isolated test database with TEST_DATABASE_CONFIRMATION=DEDICATED_TEST_DATABASE'
    )
  }

  if (targetEnv === 'staging' && process.env.ALLOW_STAGING_MUTATIONS !== 'YES') {
    throw new Error(
      'Staging database tests require ALLOW_STAGING_MUTATIONS=YES'
    )
  }

  let parsed

  try {
    parsed = new URL(uri)
  } catch {
    throw new Error('PAYMENT_TEST_MONGODB_URI is invalid')
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  const dedicatedNames = new Set(['hotel_feedback_loadtest'])

  if (
    !expectedDatabaseName ||
    !dedicatedNames.has(expectedDatabaseName) ||
    databaseName !== expectedDatabaseName
  ) {
    throw new Error(
      'PAYMENT_TEST_DATABASE_NAME must exactly equal hotel_feedback_loadtest and match the URI database name'
    )
  }

  if (
    targetEnv === 'local' &&
    !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname.toLowerCase())
  ) {
    throw new Error('TEST_ENV=local requires a loopback MongoDB host')
  }

  if (targetEnv === 'staging') {
    const allowlist = (process.env.STAGING_DATABASE_HOST_ALLOWLIST || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)

    if (
      allowlist.length === 0 ||
      allowlist.some((value) =>
        value.includes('://') || value.includes('/') || value.includes('*')
      )
    ) {
      throw new Error(
        'Staging database tests require exact STAGING_DATABASE_HOST_ALLOWLIST hostnames'
      )
    }

    if (!allowlist.includes(parsed.hostname.toLowerCase())) {
      throw new Error(
        'PAYMENT_TEST_MONGODB_URI host is not in STAGING_DATABASE_HOST_ALLOWLIST'
      )
    }
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })

  const actualDatabaseName = mongoose.connection.db?.databaseName

  if (actualDatabaseName !== expectedDatabaseName) {
    await mongoose.disconnect()
    throw new Error(
      'Connected MongoDB database name does not match PAYMENT_TEST_DATABASE_NAME'
    )
  }

  const actualDatabaseHost = (mongoose.connection.host || '').toLowerCase()
  const localHosts = new Set(['localhost', '127.0.0.1', '::1'])

  if (targetEnv === 'local' && !localHosts.has(actualDatabaseHost)) {
    await mongoose.disconnect()
    throw new Error('Actual MongoDB connection host is not loopback')
  }

  if (targetEnv === 'staging') {
    const allowlist = (process.env.STAGING_DATABASE_HOST_ALLOWLIST || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)

    if (!allowlist.includes(actualDatabaseHost)) {
      await mongoose.disconnect()
      throw new Error(
        'Actual MongoDB connection host is not in STAGING_DATABASE_HOST_ALLOWLIST'
      )
    }
  }

  const hello = await mongoose.connection.db.admin().command({ hello: 1 })

  if (!hello.setName) {
    await mongoose.disconnect()
    throw new Error('Payment settlement tests require a MongoDB replica set')
  }

  return {
    databaseName,
    replicaSet: hello.setName,
  }
}