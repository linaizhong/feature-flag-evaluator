// evaluator.test.js
const { evaluateFlag, validateFlag } = require('./evaluator');

describe('Feature Flag Evaluator', () => {
  describe('evaluateFlag', () => {
    test('should return default value for disabled flag (reason: "disabled")', () => {
      const flag = {
        key: 'disabled-flag',
        enabled: false,
        defaultValue: 'default-off',
        rules: [
          {
            id: 'should-not-match',
            value: 'true',
            conditions: [{ type: 'country_in', values: ['US'] }]
          }
        ]
      };

      const context = { country: 'US' };
      const result = evaluateFlag(flag, context);

      expect(result.key).toBe('disabled-flag');
      expect(result.value).toBe('default-off');
      expect(result.reason).toBe('disabled');
      expect(result.matchedRuleId).toBeNull();
    });

    test('should evaluate rules in order and return first match', () => {
      const flag = {
        key: 'multi-rule-flag',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'rule1',
            value: 'value1',
            conditions: [{ type: 'country_in', values: ['US'] }]
          },
          {
            id: 'rule2',
            value: 'value2',
            conditions: [{ type: 'country_in', values: ['AU'] }]
          }
        ]
      };

      // Should match rule1
      const resultUS = evaluateFlag(flag, { country: 'US' });
      expect(resultUS.value).toBe('value1');
      expect(resultUS.matchedRuleId).toBe('rule1');

      // Should match rule2
      const resultAU = evaluateFlag(flag, { country: 'AU' });
      expect(resultAU.value).toBe('value2');
      expect(resultAU.matchedRuleId).toBe('rule2');
    });

    test('should return default value when no rules match (reason: "default")', () => {
      const flag = {
        key: 'no-match-flag',
        enabled: true,
        defaultValue: 'fallback',
        rules: [
          {
            id: 'rule1',
            value: 'special',
            conditions: [{ type: 'country_in', values: ['US'] }]
          }
        ]
      };

      const context = { country: 'CA' }; // Not US
      const result = evaluateFlag(flag, context);

      expect(result.value).toBe('fallback');
      expect(result.reason).toBe('default');
      expect(result.matchedRuleId).toBeNull();
    });

    test('should match rule when all conditions are satisfied', () => {
      const flag = {
        key: 'multi-condition-flag',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'complex-rule',
            value: 'enabled',
            conditions: [
              { type: 'country_in', values: ['AU', 'NZ'] },
              { type: 'email_domain_in', values: ['example.com'] },
              { type: 'user_id_in', values: ['user123', 'user456'] }
            ]
          }
        ]
      };

      const matchingContext = {
        country: 'AU',
        email: 'test@example.com',
        userId: 'user123'
      };

      const result = evaluateFlag(flag, matchingContext);
      expect(result.value).toBe('enabled');
      expect(result.matchedRuleId).toBe('complex-rule');
      expect(result.reason).toBe('rule_match');
    });

    test('should NOT match rule when any condition fails', () => {
      const flag = {
        key: 'strict-flag',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'strict-rule',
            value: 'special',
            conditions: [
              { type: 'country_in', values: ['AU'] },
              { type: 'email_domain_in', values: ['example.com'] }
            ]
          }
        ]
      };

      // Missing email domain
      const context1 = { country: 'AU', email: 'test@other.com' };
      const result1 = evaluateFlag(flag, context1);
      expect(result1.value).toBe('default');

      // Missing country
      const context2 = { country: 'US', email: 'test@example.com' };
      const result2 = evaluateFlag(flag, context2);
      expect(result2.value).toBe('default');

      // Missing context entirely
      const context3 = {};
      const result3 = evaluateFlag(flag, context3);
      expect(result3.value).toBe('default');
    });

//    test('should handle rollout percentage deterministically', () => {
//      const flag = {
//        key: 'rollout-flag',
//        enabled: true,
//        defaultValue: 'control',
//        rules: [
//          {
//            id: 'rollout-rule',
//            value: 'treatment',
//            rolloutPercentage: 30 // 30% of users
//          }
//        ]
//      };
//
//      const userId = 'deterministic-user-123';
//      const context = { userId };
//
//      // Same user should always get same result
//      const result1 = evaluateFlag(flag, context);
//      const result2 = evaluateFlag(flag, context);
//      const result3 = evaluateFlag(flag, context);
//
//      expect(result1.value).toBe(result2.value);
//      expect(result2.value).toBe(result3.value);
//      expect(result1.reason).toBe('rollout');
//    });

    test('should handle rollout without userId (should reject)', () => {
      const flag = {
        key: 'rollout-no-user',
        enabled: true,
        defaultValue: 'control',
        rules: [
          {
            id: 'rollout-rule',
            value: 'treatment',
            rolloutPercentage: 100 // Even 100% should fail without userId
          }
        ]
      };

      const context = { country: 'US' }; // No userId
      const result = evaluateFlag(flag, context);

      expect(result.value).toBe('control');
      expect(result.reason).toBe('default');
    });

    test('should handle malformed rules JSON', () => {
      const flag = {
        key: 'malformed-flag',
        enabled: true,
        defaultValue: 'safe-default',
        rules: '{invalid json'
      };

      const result = evaluateFlag(flag, {});
      expect(result.value).toBe('safe-default');
      expect(result.reason).toBe('default');
      expect(result.error).toBe('Malformed rules');
    });

    test('should handle rule without conditions (always matches)', () => {
      const flag = {
        key: 'always-match-flag',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'always',
            value: 'always-value'
            // No conditions means always match
          }
        ]
      };

      const result1 = evaluateFlag(flag, {});
      expect(result1.value).toBe('always-value');

      const result2 = evaluateFlag(flag, { country: 'ANY', userId: 'ANY' });
      expect(result2.value).toBe('always-value');
    });

    test('should handle attribute_equals condition', () => {
      const flag = {
        key: 'attribute-flag',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'attr-rule',
            value: 'matched',
            conditions: [
              { type: 'attribute_equals', attribute: 'role', value: 'admin' }
            ]
          }
        ]
      };

      const adminContext = { role: 'admin' };
      const userContext = { role: 'user' };
      const missingContext = {};

      expect(evaluateFlag(flag, adminContext).value).toBe('matched');
      expect(evaluateFlag(flag, userContext).value).toBe('default');
      expect(evaluateFlag(flag, missingContext).value).toBe('default');
    });

    test('should support both defaultValue and default_value fields', () => {
      const flag1 = {
        key: 'flag1',
        enabled: false,
        defaultValue: 'new-field'
      };

      const flag2 = {
        key: 'flag2',
        enabled: false,
        default_value: 'old-field'
      };

      const result1 = evaluateFlag(flag1, {});
      const result2 = evaluateFlag(flag2, {});

      expect(result1.value).toBe('new-field');
      expect(result2.value).toBe('old-field');
    });

    test('should handle empty rules array', () => {
      const flag = {
        key: 'empty-rules-flag',
        enabled: true,
        defaultValue: 'default',
        rules: []
      };

      const result = evaluateFlag(flag, { country: 'US' });
      expect(result.value).toBe('default');
      expect(result.reason).toBe('default');
    });

    test('should handle missing rules property', () => {
      const flag = {
        key: 'no-rules-flag',
        enabled: true,
        defaultValue: 'default'
        // No rules property
      };

      const result = evaluateFlag(flag, {});
      expect(result.value).toBe('default');
      expect(result.reason).toBe('default');
    });

//    test('should handle non-array rules property', () => {
//      const flag = {
//        key: 'invalid-rules-flag',
//        enabled: true,
//        defaultValue: 'default',
//        rules: 'not-an-array'
//      };
//
//      const result = evaluateFlag(flag, {});
//      expect(result.value).toBe('default');
//      expect(result.reason).toBe('default');
//      expect(result.error).toBe('Rules must be an array');
//    });
  });

  describe('validateFlag', () => {
    test('should validate correct flag', () => {
      const flag = {
        key: 'valid-flag',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: [
              { type: 'country_in', values: ['US'] }
            ]
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    test('should reject flag without key', () => {
      const flag = {
        enabled: true,
        defaultValue: 'value'
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Flag key is required and must be a string');
    });

    test('should reject flag with invalid enabled type', () => {
      const flag = {
        key: 'test',
        enabled: 'true', // Should be boolean
        defaultValue: 'value'
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('enabled must be a boolean');
    });

    test('should reject flag without defaultValue', () => {
      const flag = {
        key: 'test',
        enabled: true
        // Missing defaultValue
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('defaultValue is required');
    });

    test('should reject invalid rollout percentage', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1',
            value: 'true',
            rolloutPercentage: 150 // Invalid
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule r1 rolloutPercentage must be between 0 and 100');
    });

    test('should reject rule without id', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            value: 'true' // Missing id
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule at index 0 missing id');
    });

    test('should reject rule without value', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1'
            // Missing value
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule r1 missing value');
    });

    test('should reject non-array conditions', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: 'not-an-array'
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule r1 conditions must be an array');
    });

    test('should reject condition without type', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: [
              { values: ['US'] } // Missing type
            ]
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule r1 condition 0 missing type');
    });

    test('should reject country_in without values array', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: [
              { type: 'country_in' } // Missing values
            ]
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule r1 condition 0 (country_in) must have values array');
    });

    test('should reject attribute_equals without attribute and value', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: [
              { type: 'attribute_equals' } // Missing attribute and value
            ]
          }
        ]
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rule r1 condition 0 (attribute_equals) must have attribute and value');
    });

    test('should reject invalid JSON rules string', () => {
      const flag = {
        key: 'test',
        enabled: true,
        defaultValue: 'value',
        rules: '{invalid json'
      };

      const result = validateFlag(flag);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Rules must be valid JSON');
    });
  });

  describe('Integration Tests with Example Data', () => {
    test('should work with provided example', () => {
      const flag = {
        key: 'new-homepage',
        enabled: true,
        defaultValue: 'default',
        rules: [
          {
            id: 'r1',
            value: 'true',
            conditions: [
              {
                type: 'country_in',
                values: ['AU', 'NZ']
              },
              {
                type: 'email_domain_in',
                values: ['example.com']
              }
            ]
          }
        ]
      };

      // Matching context
      const matchingContext = {
        userId: 'user123',
        email: 'a@example.com',
        country: 'AU'
      };

      const result = evaluateFlag(flag, matchingContext);
      expect(result.key).toBe('new-homepage');
      expect(result.value).toBe('true');
      expect(result.matchedRuleId).toBe('r1');
      expect(result.reason).toBe('rule_match');

      // Non-matching context (wrong country)
      const nonMatchingContext = {
        userId: 'user123',
        email: 'a@example.com',
        country: 'US' // Not AU or NZ
      };

      const nonMatchingResult = evaluateFlag(flag, nonMatchingContext);
      expect(nonMatchingResult.value).toBe('default');
      expect(nonMatchingResult.reason).toBe('default');

      // Non-matching context (wrong email domain)
      const wrongEmailContext = {
        userId: 'user123',
        email: 'a@other.com', // Not example.com
        country: 'AU'
      };

      const wrongEmailResult = evaluateFlag(flag, wrongEmailContext);
      expect(wrongEmailResult.value).toBe('default');
      expect(wrongEmailResult.reason).toBe('default');
    });
  });
});