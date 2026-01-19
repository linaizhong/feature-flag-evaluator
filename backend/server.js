const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');
const { evaluateFlag, validateFlag } = require('./evaluator');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database
const dbPath = path.join(__dirname, 'flags.db');
const db = new Database(dbPath);

// Ensure table exists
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

// GET /api/flags - List all flags
app.get('/api/flags', (req, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM flags ORDER BY key');
    const flags = stmt.all();
    
    // Parse rules JSON for response
    const parsedFlags = flags.map(flag => ({
      key: flag.key,
      description: flag.description,
      enabled: Boolean(flag.enabled),
      defaultValue: flag.default_value,
      rules: JSON.parse(flag.rules),
      createdAt: flag.created_at,
      updatedAt: flag.updated_at
    }));
    
    res.json(parsedFlags);
  } catch (error) {
    console.error('Error fetching flags:', error);
    res.status(500).json({ error: 'Failed to fetch flags' });
  }
});

// GET /api/flags/:key - Get a specific flag
app.get('/api/flags/:key', (req, res) => {
  try {
    const stmt = db.prepare('SELECT * FROM flags WHERE key = ?');
    const flag = stmt.get(req.params.key);
    
    if (!flag) {
      return res.status(404).json({ error: 'Flag not found' });
    }
    
    res.json({
      key: flag.key,
      description: flag.description,
      enabled: Boolean(flag.enabled),
      defaultValue: flag.default_value,
      rules: JSON.parse(flag.rules),
      createdAt: flag.created_at,
      updatedAt: flag.updated_at
    });
  } catch (error) {
    console.error('Error fetching flag:', error);
    res.status(500).json({ error: 'Failed to fetch flag' });
  }
});

// PUT /api/flags/:key - Create or update a flag
app.put('/api/flags/:key', (req, res) => {
  try {
    const { key } = req.params;
    const { description, enabled, defaultValue, rules } = req.body;
    
    // Validate flag structure
    const validation = validateFlag({ key, enabled, defaultValue, rules });
    if (!validation.valid) {
      return res.status(400).json({ 
        error: 'Invalid flag definition',
        details: validation.errors 
      });
    }
    
    // Ensure rules is an array
    if (!Array.isArray(rules)) {
      return res.status(400).json({ 
        error: 'rules must be an array' 
      });
    }
    
    const stmt = db.prepare(`
      INSERT INTO flags (key, description, enabled, default_value, rules, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        description = excluded.description,
        enabled = excluded.enabled,
        default_value = excluded.default_value,
        rules = excluded.rules,
        updated_at = CURRENT_TIMESTAMP
    `);
    
    stmt.run(
      key,
      description || '',
      enabled ? 1 : 0,
      defaultValue,
      JSON.stringify(rules)
    );
    
    // Return the created/updated flag
    const selectStmt = db.prepare('SELECT * FROM flags WHERE key = ?');
    const flag = selectStmt.get(key);
    
    res.json({
      key: flag.key,
      description: flag.description,
      enabled: Boolean(flag.enabled),
      defaultValue: flag.default_value,
      rules: JSON.parse(flag.rules),
      createdAt: flag.created_at,
      updatedAt: flag.updated_at
    });
  } catch (error) {
    console.error('Error upserting flag:', error);
    res.status(500).json({ error: 'Failed to upsert flag' });
  }
});

// DELETE /api/flags/:key - Delete a flag
app.delete('/api/flags/:key', (req, res) => {
  try {
    const stmt = db.prepare('DELETE FROM flags WHERE key = ?');
    const result = stmt.run(req.params.key);
    
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Flag not found' });
    }
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting flag:', error);
    res.status(500).json({ error: 'Failed to delete flag' });
  }
});

// POST /api/evaluate - Evaluate a flag for a given context
app.post('/api/evaluate', (req, res) => {
  try {
    const { key, context } = req.body;
    
    // Validate request
    if (!key) {
      return res.status(400).json({ error: 'Flag key is required' });
    }
    
    if (!context || typeof context !== 'object') {
      return res.status(400).json({ error: 'Context object is required' });
    }
    
    // Fetch flag from database
    const stmt = db.prepare('SELECT * FROM flags WHERE key = ?');
    const flag = stmt.get(key);
    
    if (!flag) {
      return res.status(404).json({ error: 'Flag not found' });
    }
    
    // Prepare flag object for evaluator
    const flagObj = {
      key: flag.key,
      enabled: Boolean(flag.enabled),
      default_value: flag.default_value,
      rules: flag.rules
    };
    
    // Evaluate flag
    const result = evaluateFlag(flagObj, context);
    
    res.json(result);
  } catch (error) {
    console.error('Error evaluating flag:', error);
    res.status(500).json({ error: 'Failed to evaluate flag' });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Start server
const server = app.listen(PORT, () => {
  console.log(`Feature flags API server running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, closing server...');
  server.close(() => {
    db.close();
    console.log('Server closed');
  });
});

module.exports = { app, db };
