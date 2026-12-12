import mysql from 'mysql2/promise';
import {randomUUID} from 'node:crypto';

export async function connect(config) {
  if (!config.DB_NAME || !config.DB_USER || !config.DB_HOST || !config.DB_PASSWORD) {
    throw Error('Configuration MySQL incomplète');
  }
  const pool = mysql.createPool({
    host: config.DB_HOST, user: config.DB_USER, password: config.DB_PASSWORD,
    database: config.DB_NAME, port: Number(config.DB_PORT || 3306),
    charset:'utf8mb4', connectionLimit: 6, timezone: 'Z',
    ssl: config.DB_TLS === 'true' ? {rejectUnauthorized:true} : undefined
  });
  await pool.query(`CREATE TABLE IF NOT EXISTS dj_users (
    id VARBINARY(256) PRIMARY KEY, email VARCHAR(254) CHARACTER SET ascii UNIQUE NOT NULL,
    password_hash VARCHAR(200) NOT NULL, is_admin TINYINT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS dj_sessions (
    digest CHAR(64) PRIMARY KEY, user_id VARBINARY(256) NOT NULL, expires BIGINT NOT NULL,
    INDEX(expires), FOREIGN KEY(user_id) REFERENCES dj_users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS dj_records (
    object_key VARBINARY(1536) PRIMARY KEY, body LONGTEXT NOT NULL, revision CHAR(36) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  return pool;
}

// Preserve existing JSON keys and atomic revision checks during migration.
export function storage(db) {
  return {
    async head(key) {
      const [rows] = await db.execute('SELECT revision FROM dj_records WHERE object_key=?',[key]);
      return rows[0];
    },
    async get(key) {
      const [rows] = await db.execute('SELECT body,revision FROM dj_records WHERE object_key=?',[key]);
      const row = rows[0];
      return row && {etag:row.revision, json:async()=>JSON.parse(row.body)};
    },
    async put(key,body,{onlyIf}={}) {
      const revision = randomUUID();
      if (onlyIf?.etagMatches) {
        const [result] = await db.execute('UPDATE dj_records SET body=?, revision=? WHERE object_key=? AND revision=?',
          [body,revision,key,onlyIf.etagMatches]);
        if (!result.affectedRows) return null;
      } else {
        const update = onlyIf?.etagDoesNotMatch === '*' ? '' :
          ' ON DUPLICATE KEY UPDATE body=VALUES(body),revision=VALUES(revision)';
        try {
          await db.execute('INSERT INTO dj_records(object_key,body,revision) VALUES(?,?,?)'+update,[key,body,revision]);
        } catch (error) {
          if (error.code === 'ER_DUP_ENTRY') return null;
          throw error;
        }
      }
      return {etag:revision};
    },
    async list({prefix,limit,cursor}) {
      const after = cursor?.startsWith(prefix) ? cursor : prefix;
      const [rows] = await db.query(
        'SELECT object_key,body FROM dj_records WHERE object_key>? AND object_key<? ORDER BY object_key LIMIT ?',
        [after,prefix.slice(0,-1)+'0',limit+1]);
      const objects = rows.slice(0,limit).map(row=>({
        key:row.object_key.toString(), customMetadata:{product:Buffer.from(row.body).toString('base64')}
      }));
      return {objects,truncated:rows.length>limit,cursor:objects.at(-1)?.key};
    }
  };
}
