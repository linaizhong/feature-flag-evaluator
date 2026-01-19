const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'flags.db');
const db = new Database(dbPath);

// Create flags table
db.exec(`
  CREATE TABLE IF NOT EXISTS flags (
    key TEXT PRIMARY KEY,
    description TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    default_value TEXT NOT NULL,
    rules TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

console.log('Database initialized successfully at', dbPath);

// Insert a sample flag for testing
const sampleFlag = {
  key: 'new-homepage',
  description: 'New homepage rollout',
  enabled: 1,
  default_value: 'default',
  rules: JSON.stringify([
    {
      id: 'r1',
      value: 'true',
      conditions: [
        { type: 'country_in', values: ['AU', 'NZ'] },
        { type: 'email_domain_in', values: ['example.com'] }
      ]
    }
  ])
};

const insert = db.prepare(`
  INSERT OR REPLACE INTO flags (key, description, enabled, default_value, rules)
  VALUES (@key, @description, @enabled, @default_value, @rules)
`);

insert.run(sampleFlag);
console.log('Sample flag inserted');

db.close();