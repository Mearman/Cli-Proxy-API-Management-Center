import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const workflow = (name: string) =>
  readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');

describe('the fork release stays latest', () => {
  test('the guard follows the workflow that upstream tags run, by its name', () => {
    const name = workflow('release.yml').match(/^name: (.+)$/m)?.[1];
    expect(name).toBeDefined();
    expect(workflow('keep-fork-release-latest.yml')).toContain(`workflows: [${name}]`);
  });
});
