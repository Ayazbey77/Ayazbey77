import { readFileSync } from 'node:fs';
import { createRuleSet } from '../../app/assets/js/core/rules.js';
export const baseRules = JSON.parse(readFileSync(new URL('../../app/rules/rules-tr.json', import.meta.url), 'utf8'));
export const rules = (o = {}) => createRuleSet(baseRules, o);
export const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
