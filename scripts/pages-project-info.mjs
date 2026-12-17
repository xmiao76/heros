// Read-only Cloudflare Pages project inspection for G6 safeguard checks.
// Reads the wrangler OAuth token from its local config internally and
// prints ONLY non-secret project/deployment fields. Never prints or
// persists the token.
// Usage: node scripts/pages-project-info.mjs [project] [deploymentsN]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const project = process.argv[2] ?? 'heros-muse';
const count = Number(process.argv[3] ?? '5');
const cfgPath = path.join(os.homedir(), 'AppData', 'Roaming', 'xdg.config', '.wrangler', 'config', 'default.toml');
const cfg = fs.readFileSync(cfgPath, 'utf8');
const token = cfg.match(/oauth_token\s*=\s*"([^"]+)"/)?.[1];
if (!token) {
  console.error('no oauth_token in wrangler config');
  process.exit(2);
}
const accountId = 'a54824d70e220d541705c4aee789b08a';
const headers = { Authorization: `Bearer ${token}` };

const projRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${project}`, { headers });
const proj = await projRes.json();
if (!proj.success) {
  console.error('project fetch failed', JSON.stringify(proj.errors));
  process.exit(1);
}
const r = proj.result;
console.log(JSON.stringify({
  name: r.name,
  subdomain: r.subdomain,
  production_branch: r.production_branch,
  source_type: r.source ? r.source.type : null,
  canonical_deployment: r.canonical_deployment
    ? { id: r.canonical_deployment.id, url: r.canonical_deployment.url, environment: r.canonical_deployment.environment, branch: r.canonical_deployment.deployment_trigger?.metadata?.branch, created_on: r.canonical_deployment.created_on }
    : null,
  latest_deployment: r.latest_deployment
    ? { id: r.latest_deployment.id, url: r.latest_deployment.url, environment: r.latest_deployment.environment, branch: r.latest_deployment.deployment_trigger?.metadata?.branch, created_on: r.latest_deployment.created_on }
    : null,
}, null, 1));

const depRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${project}/deployments?per_page=${count}`, { headers });
const deps = await depRes.json();
if (deps.success) {
  for (const d of deps.result) {
    console.log(JSON.stringify({
      id: d.id, short_id: d.short_id, url: d.url, environment: d.environment,
      branch: d.deployment_trigger?.metadata?.branch, created_on: d.created_on, latest_stage: d.latest_stage?.status,
    }));
  }
}
