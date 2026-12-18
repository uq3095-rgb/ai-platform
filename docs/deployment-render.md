# Deploy Omnimind on Render (without Vercel)

1. Push the repository to GitHub.
2. In Render, choose **New > Blueprint**, connect `uq3095-rgb/ai-platform`, and select the branch containing `render.yaml`.
3. Review the web service and PostgreSQL database resources, then apply the Blueprint.
4. Add at least one provider key (OpenRouter is the broadest starting point). Add Replicate, PostHog, Stripe, and S3-compatible storage keys only when those features are enabled.
5. Wait for the first deploy and verify `https://omnimind-ai-platform.onrender.com/api/health`.
6. Set the actual public origin in `APP_BASE_URL` if the Render service name changes. Configure Replicate and Stripe webhook endpoints against that public URL.

## Operational notes

- The Blueprint disables application-level monthly usage quotas (`USAGE_QUOTAS_ENABLED=false`) but retains metering. Provider rate limits, provider billing, infrastructure limits, HTTP rate limiting, and security controls remain in force.
- The PostgreSQL database is provisioned as a separate Render resource. `AUTO_MIGRATE=1` runs schema migrations before the HTTP server starts.
- Secrets are marked `sync: false`; enter them in the Render dashboard. No credentials belong in Git.
- The Blueprint is a deployment definition, not a completed deployment. A Render account must authorize the GitHub repository and create the resources before a public service exists.
- The starter web service and database are paid Render resources; check current pricing in Render before applying.
