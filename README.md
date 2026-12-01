# WorkAgent GEO v7.5.0 (formerly GeoPulse Studio)

> **Brand Continuity Notice:** **GeoPulse Studio** is now unified under **WorkAgent GEO** (`https://geo.workagentpro.com`, part of [workagentpro.com](https://workagentpro.com)). All existing URLs, APIs, benchmark articles, and this MIT open-source repository remain permanently live at the exact same paths. [Read the official brand announcement →](https://geo.workagentpro.com/p/workagent-geo-formerly-geopulse-studio-brand-announcement-2026)

[![GEO Readiness 100/100 (S)](https://geo.workagentpro.com/api/badge?score=100&grade=S&label=GEO+Readiness)](https://geo.workagentpro.com/audit?url=https%3A%2F%2Fgeo.workagentpro.com&auto=1&lang=en&utm_source=github&utm_medium=badge)

WorkAgent GEO (formerly GeoPulse Studio) is an MIT-licensed bilingual (EN/ZH) workspace for website crawler-access audits with tailored remediation snippets, embeddable dynamic GEO SVG badges (`/api/badge`), a live reproducible 60-site multi-industry AI crawler benchmark study (`/benchmarks`), 6-industry auto-matched GEO article drafting (0-Token + Managed/BYOK LLM), live dogfooding telemetry & search visibility proof (`/proof`), Bing/ChatGPT IndexNow pings, Stripe billing, and configured official API publishing (including DEV.to, Bluesky, Telegram Bot API, GitHub Pages, WeChat Official Account, Cnblogs, Qiita, Telegraph, Ghost, Hashnode, and WordPress). It uses Next.js 15, React 19, TypeScript, and Node's embedded SQLite.

[2026 60-Site GEO Benchmark](https://geo.workagentpro.com/benchmarks?utm_source=github&utm_medium=readme&utm_campaign=repo) · [Free /llms.txt Checker](https://geo.workagentpro.com/tools/llms-txt-checker?utm_source=github&utm_medium=readme&utm_campaign=repo) · [AI Crawler Audit](https://geo.workagentpro.com/tools/ai-crawler-audit?utm_source=github&utm_medium=readme&utm_campaign=repo) · [Industry GEO Writer](https://geo.workagentpro.com/tools/free-geo-writer?utm_source=github&utm_medium=readme&utm_campaign=repo) · [Live GEO Proof](https://geo.workagentpro.com/proof?lang=en&utm_source=github&utm_medium=readme&utm_campaign=repo)

## Capabilities and limits

- **Website audit & remediation kit:** checks publicly accessible crawler rules, `/llms.txt`, readable HTML, and structured data, generates tailored observed-fact remediation snippets (`robots.txt`, `/llms.txt`, `Organization + WebSite` JSON-LD, `<head>` canonical/meta), tracks before/after snapshot deltas, and exports Markdown / print-ready client audit deliverables. Results are observations at request time; crawler access does not prove that an AI service crawled or indexed a page.
- **Content workspace & 3x zero-token trial:** bilingual content templates, five configurable engine weight profiles, eight scoring dimensions, 3 free no-login zero-token drafts, and 1-click X/Telegram share packs. Scores are heuristics; they do not predict rankings, recommendation likelihood, or citations.
- **Published hub & IndexNow:** server-rendered article pages, structured data, `/sitemap.xml`, `/llms.txt`, public live telemetry proof (`/proof`), and IndexNow notification support for Bing (ChatGPT Search), Yandex, and partner search engines.
- **Platform publishing:** adapters for DEV.to, Bluesky, Telegram Bot API, GitHub Pages, Qiita, Telegraph, Ghost, Hashnode, WordPress, and custom webhooks. Operators must supply authorized credentials and comply with each platform's rules and limits. A delivery success records the provider result; it does not establish a search ranking or citation benefit.
- **Agency tools:** configurable branding, signed shareable report links, browser print-to-PDF, plans, redemption codes, publishing credits, and delivery records.
- **Autopilot:** a topic queue with an explicit editorial gate, atomic worker claims, and honest partial-failure reporting. See the workflow below.

Configured publishing credentials and BYOK keys are encrypted at rest. Keep the deployment secret stable and back it up securely; rotating it without a migration can make existing encrypted values unreadable.

## Run locally

Use **Node 24** for the built-in `node:sqlite` runtime.

```bash
git clone https://github.com/sylvia-ccc/geopulse-studio.git
cd geopulse-studio
npm ci
cp .env.example .env
# Configure a strong SESSION_SECRET and NEXT_PUBLIC_APP_URL in .env.
npm test
npm run dev
```

Review authentication and account-bootstrap configuration before exposing a deployment publicly. Production credentials belong in runtime environment configuration, outside the repository. The historical demo account cannot access protected account or administration routes.

Create the owner with the bundled bootstrap CLI, supplying `ADMIN_EMAIL`, a `SESSION_SECRET` of at least 32 characters, a valid `APP_URL`, and the same database path used by the app. `--migrate-demo-workspace` transfers historical demo-owned workspace records to this owner. The CLI writes a private credentials file before provisioning and never prints its password. It refuses to overwrite an existing ledger file or reset an existing account.

For an operator-managed container, mount a separate private host directory as `/secure`, then run:

```bash
docker exec -it geopulse-studio node scripts/bootstrap-owner.cjs \
  --credentials-file /secure/geopulse-owner.md --migrate-demo-workspace
```

The directory must be writable by the container user, restricted to its owner, and outside `/app`. Credentials files must stay outside Git repositories and application data directories. Local source checkout invocation is `npm run owner:bootstrap -- --credentials-file /absolute/private/owner.md --migrate-demo-workspace`.

## Docker

```bash
docker build -t geopulse-studio:5.5.0 .
mkdir -p data
# Ensure the mounted data directory is writable by container UID 1000.
docker run -d --name geopulse-studio --restart unless-stopped \
  --memory=768m -p 127.0.0.1:3000:3000 --env-file .env \
  -v "$(pwd)/data:/app/data" geopulse-studio:5.5.0
```

The build context excludes local environment files, database files, backups, Git history, and dependency directories. Runtime data persists in `/app/data`; back up that volume before upgrades. The health endpoint is `/api/health` and reports application version `5.5.0`, database connectivity, and process uptime. It does not certify delivery integrations or business outcomes.

For a release rollback, retain the previous image tag and database backup, then recreate the container with that tag and the same runtime settings. For example, after stopping and removing the new container:

```bash
docker run -d --name geopulse-studio --restart unless-stopped \
  --memory=768m -p 127.0.0.1:3000:3000 --env-file .env \
  -v "$(pwd)/data:/app/data" geopulse-studio:previous
```

## Autopilot editorial workflow

`POST /api/cron/autopilot` attempts one queue item. Authenticated administrators manage topics; an automation caller uses the configured `CRON_SECRET` bearer credential. Configure scheduling separately. A daily slot is an attempt to advance the queue, not a guarantee of a published article.

1. A queued topic is atomically claimed as `processing`. Six source-backed English tutorial families can pass the automatic content gate: crawler permissions, llms.txt, Organization JSON-LD, report evidence, canonical syndication, and citation measurement. Each uses a fixed, distinct title and documented scope. The per-owner template ledger allows each tutorial version to be published once; similar queued topics reuse it without another external push.
2. Unsupported briefs, including unverified competitor prices, acquisition claims, and research questions, become editorial **drafts** with `review_pending`. An editor supplies original observations and verifies sources, then removes `<!-- autopilot-review-required -->` and publishes through the editor. A GEO score alone never establishes factual accuracy.
3. A source-backed tutorial is published and distributed in the same attempt. A later attempt can distribute a manually reviewed and published article. Enabled automatic channels are selected unless the topic has an explicit target list. `skipExternalBlast` records the local article only.
4. The topic becomes `published` only after all selected delivery results succeed. Any failed, missing, or unavailable channel yields `failed`; confirmed URLs and the article reference remain available for reconciliation. API acceptance does not independently verify public availability or indexing.

Failed topics are not retried automatically. Inspect their delivery orders and confirmed URLs before any manual recovery so that successful channels are not sent duplicate content. A worker interrupted while `processing` also requires operator inspection before recovery; there is no automatic claim expiry or blind retry.

The seed pack supplies research topics, not researched articles, competitive benchmarks, or promised outcomes. Review or remove previously queued promotional topics and previously published content separately during upgrades.

## Payment webhooks & Stripe Checkout

`POST /api/webhooks/payment` supports three isolated authentication paths (an invalid provider signature never falls back to another verifier):

1. **Native Stripe (`stripe-signature`)**: verifies official Stripe `t=...,v1=...` timestamps (≤ 300 s tolerance) and HMAC-SHA256 signatures (including secret rotation) against `STRIPE_WEBHOOK_SECRET` (env or encrypted admin config). Fulfills settled `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and recurring `invoice.paid` events using canonical monetary keys (`stripe_invoice_<id>` / `stripe_pi_<id>` / `stripe_cs_<id>`) so initial subscription checkouts and initial invoices never double-fulfill. Subscription renewals extend active `plan_expires_at` by 30 days. Requires explicit SKU mapping (`metadata.sku`, `STRIPE_PRICE_SKUS`, or `STRIPE_PAYMENT_LINK_SKUS`) and rejects test-mode webhooks unless `STRIPE_ALLOW_TEST_MODE=true`. Refund/dispute reversals remain operator-reconciled.
2. **Native LemonSqueezy (`x-signature`)**: verifies raw-body HMAC-SHA256 against `PAYMENT_WEBHOOK_SECRET` and accepts only live, paid, non-refunded `order_created` receipts mapped via `PAYMENT_LEMONSQUEEZY_VARIANT_SKUS`. Overlapping subscription events are ignored.
3. **Trusted Generic Bridge (`x-geopulse-webhook-secret`)**: verifies shared secret against `PAYMENT_WEBHOOK_SECRET` and requires an explicitly verified, live, paid, single-quantity normalized payload with a stable `paymentId` and canonical SKU (`pro_monthly`, `enterprise_monthly`, `credits_100`, `credits_300`, `credits_1000`).

`POST /api/billing/stripe/checkout` creates native Stripe Checkout Sessions when `STRIPE_SECRET_KEY` and explicit Price IDs are configured (binding `client_reference_id` and `customer_email` for logged-in users), or safely appends `prefilled_email` / `client_reference_id` to configured `buy.stripe.com` Payment Links.

Within the payment fulfillment library, the receipt insert and credit/plan/code updates execute in one SQLite `SAVEPOINT` transaction. Replays of the same canonical receipt are no-ops, conflicting receipt data is rejected, and failed fulfillment rolls back cleanly.

The optional growth research pack creates five private tutorial drafts with primary-reference links and editorial prompts. It neither publishes them nor overwrites historical published content; review existing content separately during upgrades.

## Commercial use

MIT permits commercial use subject to its terms. Agencies can evaluate the workspace under their own brand and domain. Subscription settings, checkout links, and integrations require operator configuration and acceptance testing. No revenue, valuation, customer acquisition, ranking, indexing, or citation outcome is promised.

For licensing or implementation discussions, see [commercial information](./COMMERCIAL_AND_ACQUISITION.md).

## 中文说明

GeoPulse Studio 提供网站 AI 爬虫可访问性检查、双语内容编辑与启发式评分、公开文章页面、白标报告及已配置平台 API 分发。可访问性检查与内容评分不代表实际收录、排名或 AI 引用。

Autopilot 对六类有来源的英文技术教程自动执行内容检查、按教程版本去重并发布分发；不会靠改标题重复铺稿。超出此范围的研究选题保留为待核验草稿，补充事实和来源后再发布。每日运行只是队列处理尝试，不保证每日发文。分发部分失败会保留已成功链接并标记失败，不自动重试。邮件始终需要保存收件许可、审核当前草稿版本，再由站点管理员提交发送；服务商接受不等于实际送达。

## License

MIT © 2026 GeoPulse Studio Contributors
