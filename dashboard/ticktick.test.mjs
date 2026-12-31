import test from 'node:test';
import assert from 'node:assert/strict';
import { selectedProjects } from './worker/index.js';

test('list IDs follow renames and keep display order even when another list takes the old name', () => {
  const projects = [{ id: 'a', name: 'Misc' }, { id: 'b', name: 'Condo' }];
  const names = () => selectedProjects(projects, 'id:b,id:a').map(p => p.name);
  assert.deepEqual(names(), ['Condo', 'Misc']);
  projects[0].name = 'Random, etc.';
  projects.unshift({ id: 'c', name: 'Misc' });
  assert.deepEqual(names(), ['Condo', 'Random, etc.']);
});

test('missing IDs never match names and repeated selectors do not duplicate lists', () => {
  const projects = [{ id: 'a', name: 'id:missing' }, { id: 'b', name: 'Condo' }];
  assert.deepEqual(selectedProjects(projects, 'id:missing'), []);
  assert.deepEqual(selectedProjects(projects, ''), []);
  assert.deepEqual(selectedProjects(projects, ' condo ,id:b,id:b'), [projects[1]]);
});
