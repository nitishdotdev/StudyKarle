require('dotenv').config();

const base = {
  client: 'pg',
  connection: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'studykarle',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres'
  },
  pool: { min: 2, max: 10 },
  migrations: {
    directory: './src/db/migrations',
    tableName: 'knex_migrations'
  },
  seeds: {
    directory: './src/db/seeds'
  }
};

module.exports = {
  // min: 0 lets idle connections close, so short-lived processes (tests,
  // migrations, scripts) exit instead of waiting on open sockets.
  development: Object.assign({}, base, {
    pool: { min: 0, max: 10, idleTimeoutMillis: 10000 },
  }),
  production: Object.assign({}, base, {
    connection: process.env.DATABASE_URL
      ? {
          connectionString: process.env.DATABASE_URL,
          connectionTimeoutMillis: 5000,
          ssl: {
            rejectUnauthorized: false,
          },
        }
      : base.connection,
    // Let all idle connections drain before Neon suspends. Retry only pool
    // creation, never a submitted query or transaction.
    acquireConnectionTimeout: 15000,
    pool: {
      min: 0, max: 20,
      idleTimeoutMillis: 30000,
      reapIntervalMillis: 1000,
      createTimeoutMillis: 6000,
      createRetryIntervalMillis: 1000,
      propagateCreateError: false,
    },
  }),
};
