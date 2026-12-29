import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aclCopy } from './presentation';

describe('acls BO design system', () => {
  it('uses the native composition classes and does not declare a separate palette', () => {
    const source = readFileSync(new URL('./routes/acls/+page.svelte', import.meta.url), 'utf8');
    expect(source).toContain('bo-panel');
    expect(source).toContain('bo-stack');
    expect(source).toContain('bo-cluster');
    const styles = source.split('<style>')[1];
    expect(styles).toBeDefined();
    expect(styles).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(source).toContain('bo-form');
    expect(source).toContain('bo-label');
    expect(source).toMatch(/<input\s+class="bo-control"\s+id="acl-label"/);
    expect(styles).not.toContain('var(--bo-control-height)');
    expect(styles).not.toContain('var(--bo-focus)');
  });
});

describe('acls BO copy', () => {
  it('keeps nonempty FR and EN copy with EN fallback', () => {
    const fr = aclCopy('fr');
    const en = aclCopy('en');
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    expect(Object.values(fr).every(value => typeof value === 'string' && value.trim().length > 0)).toBe(true);
    expect(Object.values(en).every(value => typeof value === 'string' && value.trim().length > 0)).toBe(true);
    expect(aclCopy('zz')).toEqual(en);
  });
});
