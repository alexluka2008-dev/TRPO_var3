require('dotenv').config();
const sql = require('mssql');

const dbConfig = {
  user: process.env.DB_USER || 'banya_user',
  password: process.env.DB_PASSWORD || 'Banya12345!',
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'BanyaSaunaDB',
  options: {
    encrypt: false,
    trustServerCertificate: true
  }
};

let poolPromise = null;

async function getPool() {
  if (!poolPromise) {
    poolPromise = sql.connect(dbConfig).catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

module.exports = { sql, getPool };
