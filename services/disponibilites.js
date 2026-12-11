const fs = require('fs')
const path = require('path')

function isTruthy(value) {
  return value === '1' || value === 'true' || value === 'yes'
}

/** Serveur : activer le module disponibilités (local uniquement par défaut) */
function isDisponibilitesEnabled() {
  return isTruthy(process.env.ENABLE_DISPONIBILITES)
}

/** Client Next.js : afficher les liens UI */
function isDisponibilitesEnabledPublic() {
  return isTruthy(process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES)
}

function featureDisabledResponse(res) {
  return res.status(404).json({ error: 'feature_disabled', message: 'Module disponibilités non activé' })
}

async function ensureSlotTables(pool) {
  const sqlPath = path.join(process.cwd(), 'sql', '026_create_availability_date_slots.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
  }

  await pool.query(
    'ALTER TABLE availability_date_slots ADD COLUMN IF NOT EXISTS title VARCHAR(255) DEFAULT NULL'
  )
}

async function ensureAdminStatusColumn(pool) {
  const sqlPath = path.join(process.cwd(), 'sql', '027_add_admin_status_to_availability_responses.sql')
  if (fs.existsSync(sqlPath)) {
    const sql = fs.readFileSync(sqlPath, 'utf8')
    const statements = sql.split(';').map(s => s.replace(/^--[^\n]*\n?/gm, '').trim()).filter(s => s.length > 0)
    for (const statement of statements) {
      await pool.query(statement)
    }
  } else {
    await pool.query(
      'ALTER TABLE availability_responses ADD COLUMN IF NOT EXISTS admin_status VARCHAR(20) DEFAULT NULL'
    )
  }
}

async function ensureMonthlyAvailabilityTable(pool) {
  const check = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_monthly_availabilities'
    LIMIT 1
  `)
  if (check.rows?.length) {
    await pool.query(
      'ALTER TABLE user_monthly_availabilities ADD COLUMN IF NOT EXISTS admin_status VARCHAR(20) DEFAULT NULL'
    )
    return
  }

  const sqlPath = path.join(process.cwd(), 'sql', '033_create_user_monthly_availabilities.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
  }
  await pool.query(
    'ALTER TABLE user_monthly_availabilities ADD COLUMN IF NOT EXISTS admin_status VARCHAR(20) DEFAULT NULL'
  )
  await ensureMonthlyAvailabilitySlotsTable(pool)
}

async function ensureActivityTimeSlotsTable(pool) {
  const check = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'activity_time_slots'
    LIMIT 1
  `)
  if (!check.rows?.length) {
    const sqlPath = path.join(process.cwd(), 'sql', '036_create_activity_time_slots.sql')
    if (fs.existsSync(sqlPath)) {
      const sql = fs.readFileSync(sqlPath, 'utf8')
      const statements = sql
        .split(';')
        .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
        .filter(s => s.length > 0)

      for (const statement of statements) {
        await pool.query(statement)
      }
    }
  }

  await pool.query(
    `ALTER TABLE activity_time_slots ADD COLUMN IF NOT EXISTS allowed_roles TEXT DEFAULT '["INFI","MED"]'`
  )
}

async function ensureMonthlyAvailabilitySlotsTable(pool) {
  const check = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_monthly_availability_slots'
    LIMIT 1
  `)
  if (check.rows?.length) return

  const sqlPath = path.join(process.cwd(), 'sql', '035_create_user_monthly_availability_slots.sql')
  if (!fs.existsSync(sqlPath)) return
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
  }
}

async function ensureTables(pool) {
  const check = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'availability_calls'
    LIMIT 1
  `)
  if (check.rows?.length) {
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS activity_label VARCHAR(255) DEFAULT NULL'
    )
    await ensureSlotTables(pool)
    await ensureAdminStatusColumn(pool)
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_location TEXT DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_lat DECIMAL(10, 7) DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_lon DECIMAL(10, 7) DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_time VARCHAR(10) DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS departure_location TEXT DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS departure_lat DECIMAL(10, 7) DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS departure_lon DECIMAL(10, 7) DEFAULT NULL'
    )
    await pool.query(
      'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10) DEFAULT NULL'
    )
    await ensureMonthlyAvailabilityTable(pool)
    await ensureMonthlyAvailabilitySlotsTable(pool)
    await ensureActivityTimeSlotsTable(pool)
    return
  }

  const sqlPath = path.join(process.cwd(), 'sql', '025_create_availability_tables.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
  }

  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS activity_label VARCHAR(255) DEFAULT NULL'
  )
  await ensureSlotTables(pool)
  await ensureAdminStatusColumn(pool)
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_location TEXT DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_lat DECIMAL(10, 7) DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_lon DECIMAL(10, 7) DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS mission_time VARCHAR(10) DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS departure_location TEXT DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS departure_lat DECIMAL(10, 7) DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS departure_lon DECIMAL(10, 7) DEFAULT NULL'
  )
  await pool.query(
    'ALTER TABLE availability_calls ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10) DEFAULT NULL'
  )
  await ensureMonthlyAvailabilityTable(pool)
  await ensureMonthlyAvailabilitySlotsTable(pool)
  await ensureActivityTimeSlotsTable(pool)
}

async function getUserByEmail(pool, email) {
  const q = await pool.query(
    'SELECT id, email, first_name, last_name, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
    [email]
  )
  return q.rows?.[0] || null
}

function isAdminRole(role) {
  const r = String(role || '').toLowerCase()
  return r.includes('admin') || r.includes('moder')
}

module.exports = {
  isDisponibilitesEnabled,
  isDisponibilitesEnabledPublic,
  featureDisabledResponse,
  ensureTables,
  ensureMonthlyAvailabilityTable,
  ensureMonthlyAvailabilitySlotsTable,
  ensureActivityTimeSlotsTable,
  getUserByEmail,
  isAdminRole,
}
