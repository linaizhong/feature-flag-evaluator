# Feature Flag Evaluator

A minimal feature flag evaluation system with a REST API backend and admin UI for managing and evaluating feature flags.

## Features

- **REST API** for flag management and evaluation
- **Admin UI** for editing flags and testing evaluations
- **Rule-based targeting** with multiple condition types
- **Percentage-based rollouts** with deterministic hashing
- **SQLite storage** for persistence
- **Comprehensive test coverage** with automated tests

## Quick Start

### Prerequisites

- Node.js 18+ and npm

### Installation & Running

1. **Install dependencies:**

```bash
# Backend
cd backend
npm install

# Frontend (in a separate terminal)
cd frontend
npm install
```

2. **Initialize the database:**

```bash
cd backend
npm run init-db
```

This creates `flags.db` and inserts a sample flag.

3. **Start the backend server:**

```bash
cd backend
npm start
```

The API will be available at `http://localhost:3000`

4. **Start the frontend dev server:**

```bash
cd frontend
npm run dev
```

The UI will be available at `http://localhost:5173`

## Running Tests

```bash
cd backend
npm test
```

This runs all automated tests including:
- Rule order evaluation
- All-conditions-must-match logic
- Disabled flag short-circuiting
- Rollout determinism
- API integration tests

## API Documentation

### Base URL

`http://localhost:3000/api`

### Endpoints

#### GET /api/flags

List all feature flags.

**Response:**
```json
[
  {
    "key": "new-homepage",
    "description": "New homepage rollout",
    "enabled": true,
    "defaultValue": "default",
    "rules": [...],
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
]
```

#### GET /api/flags/:key

Get a specific flag by key.

**Response:** Same as single flag object above, or 404 if not found.

#### PUT /api/flags/:key

Create or update a feature flag.

**Request Body:**
```json
{
  "description": "New homepage rollout",
  "enabled": true,
  "defaultValue": "default",
  "rules": [
    {
      "id": "r1",
      "value": "true",
      "conditions": [
        { "type": "country_in", "values": ["AU", "NZ"] },
        { "type": "email_domain_in", "values": ["example.com"] }
      ]
    }
  ]
}
```

**Validation:**
- `enabled` must be boolean
- `defaultValue` is required
- `rules` must be an array
- Each rule must have an `id` and `value`
- `rolloutPercentage` (if present) must be 0-100

**Response:** The created/updated flag object

#### DELETE /api/flags/:key

Delete a feature flag.

**Response:** `{"success": true}` or 404 if not found

#### POST /api/evaluate

Evaluate a flag for a given context.

**Request Body:**
```json
{
  "key": "new-homepage",
  "context": {
    "userId": "u123",
    "email": "user@example.com",
    "country": "AU"
  }
}
```

**Response:**
```json
{
  "key": "new-homepage",
  "value": "true",
  "reason": "rule_match",
  "matchedRuleId": "r1"
}
```

**Reason values:**
- `disabled` - Flag is disabled
- `default` - No rules matched
- `rule_match` - A rule matched (without rollout)
- `rollout` - A rule with rollout percentage matched

**Error Responses:**
- `400` - Invalid request (missing key, invalid context)
- `404` - Flag not found
- `500` - Server error

## Evaluation Logic

The evaluator follows this hierarchy:

1. **Flag Not Found** → Return 404
2. **Flag Disabled** → Return `defaultValue` (reason: "disabled")
3. **Rule Evaluation** → Evaluate rules in order:
   - All conditions in a rule must match
   - First matching rule wins (short-circuit)
   - Rollout percentage uses deterministic hashing
4. **No Match** → Return `defaultValue` (reason: "default")

### Condition Types

- **`country_in`**: Matches if `context.country` is in values array
- **`email_domain_in`**: Matches if email domain is in values array
- **`user_id_in`**: Matches if `context.userId` is in values array
- **`attribute_equals`**: Matches if context attribute equals value

### Rollout Behavior

- Uses SHA-256 hash of `flagKey:ruleId:userId`
- Same userId always gets same result (deterministic)
- If `userId` is missing, rollout is rejected (returns false)
- This prevents "flickering" where users see different values on refresh

## Data Model

Flags are stored in SQLite with the following schema:

```sql
CREATE TABLE flags (
  key TEXT PRIMARY KEY,
  description TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  default_value TEXT NOT NULL,
  rules TEXT NOT NULL,  -- JSON array
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
)
```

### Flag Structure

```json
{
  "key": "feature-name",
  "description": "Feature description",
  "enabled": true,
  "defaultValue": "default",
  "rules": [
    {
      "id": "r1",
      "value": "variant-a",
      "conditions": [
        { "type": "country_in", "values": ["AU", "NZ"] }
      ]
    },
    {
      "id": "r2",
      "value": "variant-b",
      "rolloutPercentage": 50,
      "conditions": []
    }
  ]
}
```

## UI Usage

### Flag Editor

1. **View existing flags** - Click on any flag in the list to load it
2. **Create new flag** - Enter a key and JSON definition, click "Save Flag"
3. **Edit flag** - Load an existing flag, modify the JSON, click "Save Flag"
4. **Delete flag** - Click "Delete" button next to any flag in the list
5. **Load example** - Click "Load Example" to see a sample flag structure

### Flag Evaluator

1. **Select flag** - Choose a flag from the dropdown
2. **Enter context** - Provide JSON context with user attributes
3. **Evaluate** - Click "Evaluate Flag" to see the result
4. **Load example** - Click "Load Example Context" for sample context

The result shows:
- The evaluated value
- The reason (disabled/default/rule_match/rollout)
- The matched rule ID (if applicable)

## Design Notes & Tradeoffs

### Architecture Decisions

**1. SQLite for Storage**
- **Pro:** Simple, no external dependencies, easy to set up
- **Con:** Single-threaded writes, not suitable for high-concurrency production
- **Production:** Would use PostgreSQL or similar with proper connection pooling

**2. JSON Storage for Rules**
- **Pro:** Flexible schema, easy to modify rule structure
- **Con:** No database-level validation, requires parsing on every read
- **Production:** Consider normalized tables for rules and conditions if complex queries needed

**3. Deterministic Rollout Hashing**
- **Pro:** Consistent user experience, no state needed
- **Con:** Cannot dynamically adjust without changing user assignments
- **Policy:** Rejects rollout if userId missing to prevent flickering
- **Production:** Could add "sticky bucketing" with stored assignments

**4. In-Order Rule Evaluation**
- **Pro:** Predictable, simple mental model
- **Con:** Rule order matters (could be footgun)
- **Production:** Add rule priority field or visualize rule flow in UI

**5. Single-Page UI**
- **Pro:** Simple, minimal dependencies
- **Con:** No routing, state management, or advanced features
- **Production:** Add Vue Router, Pinia for state, better error boundaries

### Error Handling & Resilience

**Missing Flags:** Returns 404 (client should handle gracefully)

**Malformed Rules:** Returns default value with error note

**Incomplete Context:** Conditions fail gracefully, rollouts reject if userId missing

**Database Errors:** Returns 500 with error message (logged server-side)

### Validation

**API Level:**
- Request body validation
- Flag structure validation
- Rollout percentage bounds (0-100)
- Database uniqueness on flag key

**UI Level:**
- JSON syntax validation
- Required field checks
- Loading/error states

### Security Considerations (Not Implemented)

For production, would add:
- Authentication/authorization
- Rate limiting
- Input sanitization
- CORS configuration
- SQL injection protection (using parameterized queries already)
- API key/token authentication

### Testing Strategy

**Unit Tests:** Core evaluation logic isolated
- Rule order
- Condition matching
- Rollout determinism
- Edge cases (empty rules, malformed JSON)

**Integration Tests:** Full API request/response cycle
- CRUD operations
- Evaluation endpoint
- Error scenarios

**Not Tested:** UI (would add Vitest + Testing Library for Vue components)


## Project Structure

```
feature-flags/
├── backend/
│   ├── server.js           # Express API server
│   ├── evaluator.js        # Core evaluation logic
│   ├── evaluator.test.js   # Unit tests
│   ├── api.test.js         # Integration tests
│   ├── init-db.js          # Database initialization
│   ├── package.json
│   └── flags.db            # SQLite database (created on init)
├── frontend/
│   ├── src/
│   │   ├── App.vue         # Main Vue component
│   │   ├── main.js         # Entry point
│   │   └── style.css       # Global styles
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── README.md
```

## License

Apache 2.0

## Author

Alan Lin.
