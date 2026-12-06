import { describe, expect, it, vi } from 'vitest';
import { aclCopy, filteredAclPermissions, permissionLabel, type BoAclPermission } from './presentation';
import { boNavigation } from './navigation';

vi.mock('../../i18n/generated-translations', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../i18n/generated-translations')>();
  return { ...original, generatedTranslation: (language: string | null, key: string) =>
    key === 'bo.mails.permissions.list' ? (language === 'fr' ? 'Consulter les e-mails' : 'View emails') : original.generatedTranslation(language, key) };
});

describe('BO ACLs', () => {
  it('localizes module-owned defaults without replacing administrator overrides', () => {
    const row: BoAclPermission = { code: 'mails.list', resource: 'mails', action: 'list',
      label: 'bo.mails.permissions.list', default_label: 'bo.mails.permissions.list', technical: false };
    expect(permissionLabel('fr', row)).toBe('Consulter les e-mails');
    expect(permissionLabel('en', row)).toBe('View emails');
    expect(permissionLabel('de', row)).toBe('View emails');
    expect(filteredAclPermissions([row], 'consulter', 'fr')).toEqual([row]);
    expect(permissionLabel('fr', { ...row, label: 'Personal label' })).toBe('Personal label');
    expect(permissionLabel('fr', { ...row, label: 'Legacy', default_label: 'Legacy' })).toBe('Legacy');
  });
  it('advertises the ACL-protected catalog for global navigation', () => {
    expect(boNavigation.path).toBe('/acls');
    expect(boNavigation.probe).toBe('/apibo/acls');
  });
  it('has bilingual labels and filters only declared permissions', () => {
    expect(aclCopy('fr').title).toBe('ACL');
    expect(aclCopy('en').title).toBe('ACLs');
    expect(aclCopy('es-ES').title).toBe('ACLs');
    expect(aclCopy('de-DE').title).toBe('ACLs');
    const rows: BoAclPermission[] = [
      { code: 'admins.list', resource: 'admins', action: 'list', label: 'Liste administrateurs', default_label: 'Liste administrateurs', technical: false },
      { code: 'roles.assign:ROLE_ADMIN', resource: 'roles', action: 'assign:ROLE_ADMIN', label: 'Attribution', default_label: 'Attribution', technical: true }
    ];
    expect(filteredAclPermissions(rows, 'administrateurs')).toHaveLength(1);
    expect(filteredAclPermissions(rows, 'ROLE_ADMIN')).toHaveLength(1);
    expect(filteredAclPermissions(rows, '')).toHaveLength(2);
  });
});
