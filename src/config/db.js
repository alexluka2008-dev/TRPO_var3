require('dotenv').config();
const fs = require('fs');
const path = require('path');

const USE_PG = Boolean(process.env.DATABASE_URL);

const mssql = {
  UniqueIdentifier: 'UniqueIdentifier',
  VarChar: () => 'VarChar',
  NVarChar: () => 'NVarChar',
  SmallInt: 'SmallInt',
  Decimal: () => 'Decimal',
  Date: 'Date',
  Bit: 'Bit',
  MAX: 'MAX'
};

function translateSqlToPg(queryText) {
  let q = queryText;
  q = q.replace(/SYSUTCDATETIME\(\)/gi, 'NOW()');
  q = q.replace(/ISNULL\(/gi, 'COALESCE(');
  q = q.replace(/DATEPART\(HOUR,\s*([^)]+)\)/gi, 'EXTRACT(HOUR FROM $1)::int');
  q = q.replace(/CONVERT\(VARCHAR\(10\),\s*([^,]+),\s*23\)/gi, "TO_CHAR($1, 'YYYY-MM-DD')");
  q = q.replace(/LEFT\(CONVERT\(VARCHAR\(8\),\s*([^,]+),\s*108\),\s*5\)/gi, "TO_CHAR($1, 'HH24:MI')");
  q = q.replace(/CAST\((@[\w_]+)\s+AS\s+TIME\(0\)\)/gi, 'CAST($1 AS TIME)');

  let returningCols = null;
  q = q.replace(/OUTPUT\s+INSERTED\.([a-zA-Z0-9_,\s.]+?)(?=\s+(?:VALUES|WHERE|$))/i, (_, cols) => {
    returningCols = cols.replace(/INSERTED\./gi, '').trim();
    return '';
  });
  q = q.replace(/OUTPUT\s+DELETED\.([a-zA-Z0-9_,\s.]+?)(?=\s+(?:WHERE|$))/i, (_, cols) => {
    returningCols = cols.replace(/DELETED\./gi, '').trim();
    return '';
  });

  if (returningCols) {
    q = q.trim().replace(/;$/, '') + ' RETURNING ' + returningCols;
  }
  return q;
}

let poolPromise = null;

async function getPool() {
  if (!USE_PG) {
    const sqlDriver = require('mssql');
    if (!poolPromise) {
      poolPromise = sqlDriver
        .connect({
          user: process.env.DB_USER || 'banya_user',
          password: process.env.DB_PASSWORD || 'Banya12345!',
          server: process.env.DB_SERVER || 'localhost',
          database: process.env.DB_NAME || 'BanyaSaunaDB',
          options: { encrypt: false, trustServerCertificate: true }
        })
        .catch((err) => {
          poolPromise = null;
          throw err;
        });
    }
    return poolPromise;
  }

  // Режим PostgreSQL (Render)
  if (!poolPromise) {
    const { Pool } = require('pg');
    const pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }
    });

    poolPromise = (async () => {
      const schemaSql = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.pg.sql'), 'utf8');
      const seedSql = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'seed.pg.sql'), 'utf8');
      await pgPool.query(schemaSql);
      await pgPool.query(seedSql);

      return {
        request() {
          const params = new Map();
          return {
            input(name, _type, value) {
              params.set(name, value);
              return this;
            },
            async query(rawSql) {
              let translated = translateSqlToPg(rawSql);
              const values = new Array();
              const indexMap = new Map();

              translated = translated.replace(/@([a-zA-Z0-9_]+)/g, (match, paramName) => {
                if (!params.has(paramName)) return match;
                if (!indexMap.has(paramName)) {
                  values.push(params.get(paramName));
                  indexMap.set(paramName, values.length);
                }
                return '$' + indexMap.get(paramName);
              });

              const res = await pgPool.query(translated, values);
              return { recordset: res.rows || new Array() };
            }
          };
        }
      };
    })().catch((err) => {
      poolPromise = null;
      throw err;
    });
  }

  return poolPromise;
}

module.exports = { sql: mssql, getPool };
