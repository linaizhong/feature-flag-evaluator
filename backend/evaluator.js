const crypto = require('crypto');

/**
 * Evaluates a feature flag based on the provided context
 * @param {Object} flag - The flag object from database
 * @param {Object} context - The evaluation context (userId, email, country, etc.)
 * @returns {Object} - Evaluation result with value, reason, and matchedRuleId
 */
function evaluateFlag(flag, context) {
  // If flag is disabled, return default value immediately
  if (!flag.enabled) {
    return {
      key: flag.key,
      value: flag.defaultValue || flag.default_value,
      reason: 'disabled',
      matchedRuleId: null
    };
  }

  // Check if rules are provided
  if (!flag.rules) {
    return {
      key: flag.key,
      value: flag.defaultValue || flag.default_value,
      reason: 'default',
      matchedRuleId: null
    };
  }

  // Parse rules from JSON (if stored as string)
  let rules;
  try {
    rules = typeof flag.rules === 'string' ? JSON.parse(flag.rules) : flag.rules;
  } catch (e) {
    // Malformed rules - return default
    return {
      key: flag.key,
      value: flag.defaultValue || flag.default_value,
      reason: 'default',
      matchedRuleId: null,
      error: 'Malformed rules'
    };
  }

  // If rules is not an array, return default
  if (!Array.isArray(rules)) {
    return {
      key: flag.key,
      value: flag.defaultValue || flag.default_value,
      reason: 'default',
      matchedRuleId: null,
      error: 'Rules must be an array'
    };
  }

  // Evaluate rules in order
  for (const rule of rules) {
    if (evaluateRule(rule, context, flag.key)) {
      return {
        key: flag.key,
        value: rule.value,
        reason: rule.rolloutPercentage !== undefined ? 'rollout' : 'rule_match',
        matchedRuleId: rule.id
      };
    }
  }

  // No rules matched, return default
  return {
    key: flag.key,
    value: flag.defaultValue || flag.default_value,
    reason: 'default',
    matchedRuleId: null
  };
}

/**
 * Evaluates a single rule against the context
 * @param {Object} rule - The rule to evaluate
 * @param {Object} context - The evaluation context
 * @param {string} flagKey - The flag key (for rollout hash)
 * @returns {boolean} - True if rule matches
 */
function evaluateRule(rule, context, flagKey) {
  // Check if rule has conditions
  if (!rule.conditions || rule.conditions.length === 0) {
    // No conditions means rule always matches (subject to rollout)
    return evaluateRollout(rule, context, flagKey);
  }

  // All conditions must match (AND logic)
  for (const condition of rule.conditions) {
    if (!evaluateCondition(condition, context)) {
      return false;
    }
  }

  // All conditions matched, check rollout
  return evaluateRollout(rule, context, flagKey);
}

/**
 * Evaluates a single condition against the context
 * @param {Object} condition - The condition to evaluate
 * @param {Object} context - The evaluation context
 * @returns {boolean} - True if condition matches
 */
function evaluateCondition(condition, context) {
  // Handle missing context gracefully
  if (!context) return false;

  switch (condition.type) {
    case 'country_in':
      // If country is not in context, condition doesn't match
      if (!context.country) return false;
      // If values array is not provided, condition doesn't match
      if (!condition.values || !Array.isArray(condition.values)) return false;
      return condition.values.includes(context.country);

    case 'email_domain_in':
      if (!context.email) return false;
      if (!condition.values || !Array.isArray(condition.values)) return false;
      const emailParts = context.email.split('@');
      if (emailParts.length !== 2) return false;
      const domain = emailParts[1];
      return condition.values.includes(domain);

    case 'user_id_in':
      if (!context.userId) return false;
      if (!condition.values || !Array.isArray(condition.values)) return false;
      return condition.values.includes(context.userId);

    case 'attribute_equals':
      // For attribute_equals, we allow any attribute in context
      if (condition.attribute === undefined || condition.value === undefined) return false;
      return context[condition.attribute] === condition.value;

    default:
      // Unknown condition type - fail safely
      return false;
  }
}

/**
 * Evaluates rollout percentage for a rule
 * @param {Object} rule - The rule with potential rolloutPercentage
 * @param {Object} context - The evaluation context
 * @param {string} flagKey - The flag key
 * @returns {boolean} - True if user is in rollout
 */
function evaluateRollout(rule, context, flagKey) {
  // If no rollout percentage, rule matches
  if (rule.rolloutPercentage === undefined) {
    return true;
  }

  // If no userId, reject rollout (ensures deterministic behavior)
  if (!context.userId) {
    return false;
  }

  // Deterministic hash-based rollout
  // Same userId + flagKey + ruleId always produces same result
  const hashInput = `${flagKey}:${rule.id}:${context.userId}`;
  const hash = crypto.createHash('sha256').update(hashInput).digest('hex');

  // Convert first 8 chars of hash to number between 0-99
  const bucket = parseInt(hash.substring(0, 8), 16) % 100;

  return bucket < rule.rolloutPercentage;
}

/**
 * Validates a flag definition
 * @param {Object} flag - The flag to validate
 * @returns {Object} - { valid: boolean, errors: string[] }
 */
function validateFlag(flag) {
  const errors = [];

  if (!flag || typeof flag !== 'object') {
    errors.push('Flag must be an object');
    return { valid: false, errors };
  }

  if (!flag.key || typeof flag.key !== 'string') {
    errors.push('Flag key is required and must be a string');
  }

  if (flag.enabled !== undefined && typeof flag.enabled !== 'boolean') {
    errors.push('enabled must be a boolean');
  }

  if (flag.defaultValue === undefined && flag.default_value === undefined) {
    errors.push('defaultValue is required');
  }

  // Validate rules structure
  if (flag.rules !== undefined) {
    let rules;

    // Try to parse if rules is a string
    try {
      rules = typeof flag.rules === 'string' ? JSON.parse(flag.rules) : flag.rules;
    } catch (e) {
      errors.push('Rules must be valid JSON');
      return { valid: errors.length === 0, errors };
    }

    if (!Array.isArray(rules)) {
      errors.push('rules must be an array');
    } else {
      rules.forEach((rule, index) => {
        if (!rule.id) {
          errors.push(`Rule at index ${index} missing id`);
        }

        if (rule.value === undefined) {
          errors.push(`Rule ${rule.id || index} missing value`);
        }

        if (rule.rolloutPercentage !== undefined) {
          if (typeof rule.rolloutPercentage !== 'number' ||
              rule.rolloutPercentage < 0 ||
              rule.rolloutPercentage > 100) {
            errors.push(`Rule ${rule.id || index} rolloutPercentage must be between 0 and 100`);
          }
        }

        if (rule.conditions !== undefined && !Array.isArray(rule.conditions)) {
          errors.push(`Rule ${rule.id || index} conditions must be an array`);
        }

        // Validate individual conditions if present
        if (rule.conditions && Array.isArray(rule.conditions)) {
          rule.conditions.forEach((condition, condIndex) => {
            if (!condition.type) {
              errors.push(`Rule ${rule.id || index} condition ${condIndex} missing type`);
            }
            if (condition.type === 'country_in' ||
                condition.type === 'email_domain_in' ||
                condition.type === 'user_id_in') {
              if (!condition.values || !Array.isArray(condition.values)) {
                errors.push(`Rule ${rule.id || index} condition ${condIndex} (${condition.type}) must have values array`);
              }
            } else if (condition.type === 'attribute_equals') {
              if (condition.attribute === undefined || condition.value === undefined) {
                errors.push(`Rule ${rule.id || index} condition ${condIndex} (attribute_equals) must have attribute and value`);
              }
            }
          });
        }
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

module.exports = {
  evaluateFlag,
  validateFlag
};