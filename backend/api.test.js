// server.test.js - Alternative simpler version
const request = require('supertest');
const fs = require('fs');
const path = require('path');

// Create a test version of the server that doesn't use the production database
const createTestServer = () => {
  const express = require('express');
  const cors = require('cors');
  const Database = require('better-sqlite3');
  const { evaluateFlag, validateFlag } = require('./evaluator');

  const app = express();
  app.use(cors());
  app.use(express.json());

  // Use in-memory database for tests
  const db = new Database(':memory:');

  // Set up schema
  db.exec(`
    CREATE TABLE flags (
      key TEXT PRIMARY KEY,
      description TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      default_value TEXT NOT NULL,
      rules TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Define routes similar to server.js but using our test db
  app.get('/api/flags', (req, res) => {
    try {
      const stmt = db.prepare('SELECT * FROM flags ORDER BY key');
      const flags = stmt.all();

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

  app.put('/api/flags/:key', (req, res) => {
    try {
      const { key } = req.params;
      const { description, enabled, defaultValue, rules } = req.body;

      const validation = validateFlag({ key, enabled, defaultValue, rules });
      if (!validation.valid) {
        return res.status(400).json({
          error: 'Invalid flag definition',
          details: validation.errors
        });
      }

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

  app.post('/api/evaluate', (req, res) => {
    try {
      const { key, context } = req.body;

      if (!key) {
        return res.status(400).json({ error: 'Flag key is required' });
      }

      if (!context || typeof context !== 'object') {
        return res.status(400).json({ error: 'Context object is required' });
      }

      const stmt = db.prepare('SELECT * FROM flags WHERE key = ?');
      const flag = stmt.get(key);

      if (!flag) {
        return res.status(404).json({ error: 'Flag not found' });
      }

      const flagObj = {
        key: flag.key,
        enabled: Boolean(flag.enabled),
        default_value: flag.default_value,
        rules: flag.rules
      };

      const result = evaluateFlag(flagObj, context);

      res.json(result);
    } catch (error) {
      console.error('Error evaluating flag:', error);
      res.status(500).json({ error: 'Failed to evaluate flag' });
    }
  });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Return both app and db for cleanup
  return { app, db };
};

describe('Feature Flags API', () => {
  let app;
  let db;

  beforeEach(() => {
    const server = createTestServer();
    app = server.app;
    db = server.db;
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Health Check', () => {
    test('GET /health should return status ok', async () => {
      const response = await request(app).get('/health');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('GET /api/flags', () => {
    test('should return empty array when no flags exist', async () => {
      const response = await request(app).get('/api/flags');
      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    test('should return all flags with parsed rules', async () => {
      // Insert a test flag directly
      const stmt = db.prepare(`
        INSERT INTO flags (key, description, enabled, default_value, rules)
        VALUES (?, ?, ?, ?, ?)
      `);
      stmt.run('test-flag', 'Test flag', 1, 'default', JSON.stringify([{ id: 'r1', value: 'true' }]));

      const response = await request(app).get('/api/flags');
      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0]).toMatchObject({
        key: 'test-flag',
        description: 'Test flag',
        enabled: true,
        defaultValue: 'default',
        rules: [{ id: 'r1', value: 'true' }]
      });
    });
  });

  describe('GET /api/flags/:key', () => {
    test('should return 404 for non-existent flag', async () => {
      const response = await request(app).get('/api/flags/nonexistent');
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: 'Flag not found' });
    });

    test('should return flag details for existing flag', async () => {
      const stmt = db.prepare(`
        INSERT INTO flags (key, description, enabled, default_value, rules)
        VALUES (?, ?, ?, ?, ?)
      `);
      stmt.run('get-test-flag', 'Flag for GET test', 1, 'off',
        JSON.stringify([{ id: 'r1', value: 'on', conditions: [{ type: 'country_in', values: ['US'] }] }]));

      const response = await request(app).get('/api/flags/get-test-flag');
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        key: 'get-test-flag',
        description: 'Flag for GET test',
        enabled: true,
        defaultValue: 'off',
        rules: [{ id: 'r1', value: 'on', conditions: [{ type: 'country_in', values: ['US'] }] }]
      });
    });
  });

  // Add more tests following the same pattern...

  describe('POST /api/evaluate', () => {
    test('should evaluate a flag with matching context', async () => {
      const stmt = db.prepare(`
        INSERT INTO flags (key, description, enabled, default_value, rules)
        VALUES (?, ?, ?, ?, ?)
      `);
      stmt.run('evaluate-test', 'Flag for evaluation test', 1, 'false',
        JSON.stringify([
          {
            id: 'r1',
            value: 'true',
            conditions: [
              { type: 'country_in', values: ['US', 'CA'] },
              { type: 'email_domain_in', values: ['example.com'] }
            ]
          }
        ]));

      const evaluationRequest = {
        key: 'evaluate-test',
        context: {
          userId: 'user123',
          email: 'test@example.com',
          country: 'US'
        }
      };

      const response = await request(app)
        .post('/api/evaluate')
        .send(evaluationRequest);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        key: 'evaluate-test',
        value: 'true',
        matchedRuleId: 'r1',
        reason: 'rule_match'
      });
    });
  });
});