<template>
  <div id="app">
    <header>
      <h1>⚙️ Feature Flags Admin</h1>
      <p class="subtitle">Manage and evaluate feature flags</p>
    </header>

    <div class="two-column">
      <!-- Left Column: Flag Editor -->
      <div>
        <div class="container">
          <h2>Flag Editor</h2>

          <!-- Flag List -->
          <div class="form-group">
            <label>Existing Flags</label>
            <ul class="flag-list" v-if="flags.length > 0">
              <li 
                v-for="flag in flags" 
                :key="flag.key"
                class="flag-item"
                :class="{ active: selectedFlagKey === flag.key }"
                @click="loadFlag(flag.key)"
              >
                <div>
                  <span class="flag-status" :class="flag.enabled ? 'enabled' : 'disabled'"></span>
                  <strong>{{ flag.key }}</strong>
                  <span v-if="flag.description"> - {{ flag.description }}</span>
                </div>
                <div>
                  <span class="badge" :class="flag.enabled ? 'badge-success' : 'badge-danger'">
                    {{ flag.enabled ? 'Enabled' : 'Disabled' }}
                  </span>
                  <button class="btn btn-danger" @click.stop="deleteFlag(flag.key)" style="padding: 4px 8px; font-size: 12px; margin-left: 8px;">Delete</button>
                </div>
              </li>
            </ul>
            <p v-else style="color: #7f8c8d; font-style: italic;">No flags yet. Create one below!</p>
          </div>

          <hr style="margin: 24px 0; border: none; border-top: 1px solid #ddd;">

          <!-- Flag Key Input -->
          <div class="form-group">
            <label for="flagKey">Flag Key *</label>
            <input 
              type="text" 
              id="flagKey" 
              v-model="flagKey" 
              placeholder="e.g., new-homepage"
              @input="clearMessages"
            />
          </div>

          <!-- Flag JSON Editor -->
          <div class="form-group">
            <label for="flagJson">Flag JSON *</label>
            <textarea 
              id="flagJson" 
              v-model="flagJson" 
              placeholder='{"description": "...", "enabled": true, "defaultValue": "...", "rules": [...]}'
              @input="clearMessages"
            ></textarea>
            <small style="color: #7f8c8d; display: block; margin-top: 4px;">
              Enter complete flag definition with description, enabled, defaultValue, and rules
            </small>
          </div>

          <!-- Action Buttons -->
          <div>
            <button class="btn btn-primary" @click="saveFlag" :disabled="loading">
              <span v-if="loading" class="loading"></span>
              {{ loading ? 'Saving...' : 'Save Flag' }}
            </button>
            <button class="btn btn-secondary" @click="clearEditor" :disabled="loading">
              Clear
            </button>
            <button class="btn btn-secondary" @click="loadExample" :disabled="loading">
              Load Example
            </button>
          </div>

          <!-- Messages -->
          <div v-if="editorMessage" class="alert" :class="editorMessageType">
            {{ editorMessage }}
          </div>
        </div>
      </div>

      <!-- Right Column: Evaluator -->
      <div>
        <div class="container">
          <h2>Flag Evaluator</h2>

          <!-- Flag Key Selection -->
          <div class="form-group">
            <label for="evalFlagKey">Flag Key *</label>
            <select id="evalFlagKey" v-model="evalFlagKey" @change="clearEvalMessages">
              <option value="">-- Select a flag --</option>
              <option v-for="flag in flags" :key="flag.key" :value="flag.key">
                {{ flag.key }}
              </option>
            </select>
          </div>

          <!-- Context JSON Editor -->
          <div class="form-group">
            <label for="contextJson">Context JSON *</label>
            <textarea 
              id="contextJson" 
              v-model="contextJson" 
              placeholder='{"userId": "u123", "email": "user@example.com", "country": "AU"}'
              @input="clearEvalMessages"
              style="min-height: 150px;"
            ></textarea>
            <small style="color: #7f8c8d; display: block; margin-top: 4px;">
              Provide context attributes like userId, email, country, etc.
            </small>
          </div>

          <!-- Evaluate Button -->
          <div>
            <button class="btn btn-success" @click="evaluateFlag" :disabled="evaluating">
              <span v-if="evaluating" class="loading"></span>
              {{ evaluating ? 'Evaluating...' : 'Evaluate Flag' }}
            </button>
            <button class="btn btn-secondary" @click="loadExampleContext" :disabled="evaluating">
              Load Example Context
            </button>
          </div>

          <!-- Evaluation Messages -->
          <div v-if="evalMessage" class="alert" :class="evalMessageType">
            {{ evalMessage }}
          </div>

          <!-- Evaluation Result -->
          <div v-if="evalResult" class="result-box">
            <h3>Evaluation Result</h3>
            <pre>{{ JSON.stringify(evalResult, null, 2) }}</pre>
            <div style="margin-top: 12px;">
              <span class="badge" :class="getReasonBadgeClass(evalResult.reason)">
                {{ evalResult.reason.toUpperCase() }}
              </span>
              <span v-if="evalResult.matchedRuleId" class="badge badge-info">
                Rule: {{ evalResult.matchedRuleId }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'App',
  data() {
    return {
      // Flag Editor
      flags: [],
      flagKey: '',
      flagJson: '',
      loading: false,
      editorMessage: '',
      editorMessageType: '',
      selectedFlagKey: '',

      // Evaluator
      evalFlagKey: '',
      contextJson: '',
      evaluating: false,
      evalMessage: '',
      evalMessageType: '',
      evalResult: null
    }
  },
  mounted() {
    this.loadFlags();
  },
  methods: {
    async loadFlags() {
      try {
        const response = await fetch('/api/flags');
        if (!response.ok) throw new Error('Failed to load flags');
        this.flags = await response.json();
      } catch (error) {
        console.error('Error loading flags:', error);
      }
    },

    async loadFlag(key) {
      try {
        const response = await fetch(`/api/flags/${key}`);
        if (!response.ok) throw new Error('Failed to load flag');
        
        const flag = await response.json();
        this.selectedFlagKey = key;
        this.flagKey = flag.key;
        
        // Create clean JSON for editing
        const flagForEdit = {
          description: flag.description,
          enabled: flag.enabled,
          defaultValue: flag.defaultValue,
          rules: flag.rules
        };
        
        this.flagJson = JSON.stringify(flagForEdit, null, 2);
        this.clearMessages();
      } catch (error) {
        this.showEditorMessage('Failed to load flag', 'alert-error');
      }
    },

    async saveFlag() {
      if (!this.flagKey.trim()) {
        this.showEditorMessage('Flag key is required', 'alert-error');
        return;
      }

      let flagData;
      try {
        flagData = JSON.parse(this.flagJson);
      } catch (error) {
        this.showEditorMessage('Invalid JSON: ' + error.message, 'alert-error');
        return;
      }

      this.loading = true;
      this.clearMessages();

      try {
        const response = await fetch(`/api/flags/${this.flagKey}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(flagData)
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Failed to save flag');
        }

        this.showEditorMessage('Flag saved successfully!', 'alert-success');
        this.selectedFlagKey = this.flagKey;
        await this.loadFlags();
      } catch (error) {
        this.showEditorMessage('Error: ' + error.message, 'alert-error');
      } finally {
        this.loading = false;
      }
    },

    async deleteFlag(key) {
      if (!confirm(`Are you sure you want to delete flag "${key}"?`)) {
        return;
      }

      try {
        const response = await fetch(`/api/flags/${key}`, {
          method: 'DELETE'
        });

        if (!response.ok) throw new Error('Failed to delete flag');

        this.showEditorMessage('Flag deleted successfully!', 'alert-success');
        
        // Clear editor if deleted flag was selected
        if (this.selectedFlagKey === key) {
          this.clearEditor();
        }
        
        await this.loadFlags();
      } catch (error) {
        this.showEditorMessage('Error: ' + error.message, 'alert-error');
      }
    },

    clearEditor() {
      this.flagKey = '';
      this.flagJson = '';
      this.selectedFlagKey = '';
      this.clearMessages();
    },

    loadExample() {
      this.flagKey = 'new-homepage';
      this.flagJson = JSON.stringify({
        description: 'New homepage rollout',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: [
              { type: 'country_in', values: ['AU', 'NZ'] },
              { type: 'email_domain_in', values: ['example.com'] }
            ]
          },
          {
            id: 'r2',
            value: 'beta',
            rolloutPercentage: 50,
            conditions: [
              { type: 'country_in', values: ['US'] }
            ]
          }
        ]
      }, null, 2);
      this.clearMessages();
    },

    async evaluateFlag() {
      if (!this.evalFlagKey) {
        this.showEvalMessage('Please select a flag', 'alert-error');
        return;
      }

      let context;
      try {
        context = JSON.parse(this.contextJson);
      } catch (error) {
        this.showEvalMessage('Invalid JSON: ' + error.message, 'alert-error');
        return;
      }

      this.evaluating = true;
      this.clearEvalMessages();
      this.evalResult = null;

      try {
        const response = await fetch('/api/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: this.evalFlagKey,
            context: context
          })
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Failed to evaluate flag');
        }

        this.evalResult = result;
        this.showEvalMessage('Flag evaluated successfully!', 'alert-success');
      } catch (error) {
        this.showEvalMessage('Error: ' + error.message, 'alert-error');
      } finally {
        this.evaluating = false;
      }
    },

    loadExampleContext() {
      this.contextJson = JSON.stringify({
        userId: 'user123',
        email: 'alice@example.com',
        country: 'AU'
      }, null, 2);
      this.clearEvalMessages();
    },

    showEditorMessage(message, type) {
      this.editorMessage = message;
      this.editorMessageType = type;
    },

    showEvalMessage(message, type) {
      this.evalMessage = message;
      this.evalMessageType = type;
    },

    clearMessages() {
      this.editorMessage = '';
      this.editorMessageType = '';
    },

    clearEvalMessages() {
      this.evalMessage = '';
      this.evalMessageType = '';
      this.evalResult = null;
    },

    getReasonBadgeClass(reason) {
      const map = {
        'disabled': 'badge-danger',
        'default': 'badge-warning',
        'rule_match': 'badge-success',
        'rollout': 'badge-info'
      };
      return map[reason] || 'badge-info';
    }
  }
}
</script>

<style scoped>
header {
  margin-bottom: 32px;
}

hr {
  margin: 24px 0;
  border: none;
  border-top: 1px solid #ddd;
}
</style>
