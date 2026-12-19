import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const RULES_TEXT = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
const BLUEPRINT = JSON.parse(
  fs.readFileSync(new URL('./firebase-blueprint.json', import.meta.url), 'utf8'),
) as {
  entities: Record<string, { properties: Record<string, { maxLength?: number }> }>;
  firestore: Record<string, unknown>;
};

test('firestore.rules covers all collections in firebase-blueprint.json with default-deny and verified auth', () => {
  assert.ok(RULES_TEXT.includes("rules_version = '2';"));
  assert.ok(RULES_TEXT.includes('match /{document=**} {\n      allow read, write: if false;'));
  assert.ok(RULES_TEXT.includes('request.auth.token.email_verified == true'));
  assert.ok(RULES_TEXT.includes('match /config/{configId}'));
  assert.ok(RULES_TEXT.includes('match /subjects/{subjectId}'));
  assert.ok(RULES_TEXT.includes('match /students/{studentId}'));
  assert.ok(RULES_TEXT.includes('match /portals/{portalCode}'));
  assert.ok(RULES_TEXT.includes('match /entries/{entryKey}'));
  assert.equal(Object.keys(BLUEPRINT.firestore).length, 5);
});

test('firestore.rules enforces strict schema, immutability, timestamps, and Dirty Dozen rejections', () => {
  // Pillar 2 & 4: hasAll/hasOnly and action-based affectedKeys
  assert.ok(RULES_TEXT.includes("incoming().diff(existing()).affectedKeys().hasOnly(["));
  assert.ok(RULES_TEXT.includes("data.keys().hasAll(["));
  assert.ok(RULES_TEXT.includes("data.keys().hasOnly(["));
  // Pillar 3: ID hardening
  assert.ok(RULES_TEXT.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));
  // Pillar 5: bounded grades array + element guard
  assert.ok(RULES_TEXT.includes('data.grades.size() <= 200'));
  assert.ok(RULES_TEXT.includes('isValidGradeEntry(data.grades[0])'));
  // Pillar 8: list queries evaluate existing().ownerId
  assert.ok(RULES_TEXT.includes('existing().ownerId == request.auth.uid'));
  // Pillar 12 & 13: immutable ownerId/createdAt + request.time
  assert.ok(RULES_TEXT.includes('incoming().createdAt == request.time'));
  assert.ok(RULES_TEXT.includes('incoming().updatedAt == request.time'));
  assert.ok(RULES_TEXT.includes('incoming().createdAt == existing().createdAt'));
  assert.ok(RULES_TEXT.includes('incoming().ownerId == existing().ownerId'));
});

test('portal entries block public listing, enforce SHA-256 hex ID, gate reads on isOpen, and omit rank/status', () => {
  assert.ok(RULES_TEXT.includes("key.size() == 64 && key.matches('^[a-f0-9]+$')"));
  assert.ok(RULES_TEXT.includes('.data.isOpen == true'));
  const portalEntryProps = Object.keys(BLUEPRINT.entities.PortalEntry.properties);
  assert.equal(portalEntryProps.includes('status'), false);
  assert.equal(portalEntryProps.includes('academicRank'), false);
  assert.equal(portalEntryProps.includes('activeRank'), false);
  assert.equal(portalEntryProps.includes('withdrawn'), false);
});

test('blueprint maxLength bounds stay synchronized with firestore.rules', () => {
  const schoolMax = BLUEPRINT.entities.SchoolSettings.properties.schoolName.maxLength;
  const studentNameMax = BLUEPRINT.entities.Student.properties.name.maxLength;
  const subjNameMax = BLUEPRINT.entities.Subject.properties.name.maxLength;
  const noteMax = BLUEPRINT.entities.PortalMeta.properties.note.maxLength;
  assert.ok(RULES_TEXT.includes(`data.schoolName.size() <= ${schoolMax}`));
  assert.ok(RULES_TEXT.includes(`data.name.size() <= ${studentNameMax}`));
  assert.ok(RULES_TEXT.includes(`data.name.size() <= ${subjNameMax}`));
  assert.ok(RULES_TEXT.includes(`data.note.size() <= ${noteMax}`));
});
