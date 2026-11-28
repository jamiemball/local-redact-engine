// Minimal axe-core runner. The script is evaluated through the test driver, so the page's strict CSP stays in force.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
const src = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
export default class AxeBuilder {
  private tags: string[] = []; private page: Page;
  constructor(page: Page) { this.page = page; }
  withTags(tags: string[]) { this.tags = tags; return this; }
  async analyze(): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> {
    await this.page.evaluate(src);
    return this.page.evaluate(tags => (window as any).axe.run(document, { runOnly: { type: 'tag', values: tags } }), this.tags);
  }
}
