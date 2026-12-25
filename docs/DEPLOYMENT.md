# Production deployment

**Status: BLOCKED.** No public Vercel project, always-on VM, DNS hostname or managed production credentials were supplied. Domains ending in `.invalid` are placeholders.

## Provision the services

Use a paid Linux VM with Docker Engine and Compose, a reserved public IP and no idle suspension. Start with two CPU cores and 4 GB RAM. Enable Docker at boot. Allow inbound 80 and 443 and restrict administration access. Point the public API hostname's DNS A record to the VM. Publish an AAAA record only if IPv6 reaches the same host. The API port 4000 stays private on the Compose network.

Use MongoDB Atlas with a replica-set deployment and a database user scoped to the app database. Allow only the backend egress addresses or private network access. Use an authenticated, certificate-verified TLS URI. Provision a dedicated authenticated TLS Redis instance with durable storage and `noeviction` for BullMQ. Isolate evaluation from development and apply provider spending limits.

Create a Vercel project from the repository with the repository root as its root directory and Node.js 24. Reserve the final frontend domain first. The root `vercel.json` installs from the lockfile, builds the client workspace, publishes `client/dist`, and handles direct React route visits. Vercel serves the static client. The persistent VM runs the API, WebSocket hub, simulator and AI worker.

## Configure and run the backend

Check out the intended evaluation commit on the VM. Create and populate the private environment file.

```sh
umask 077
cp deploy/backend.env.example server/.env.production
chmod 600 server/.env.production
export API_HOST='api.your-domain.example'
export BACKEND_ENV_FILE='./server/.env.production'
docker compose -f docker-compose.production.yml config --quiet
docker compose -f docker-compose.production.yml up -d --build --wait
docker compose -f docker-compose.production.yml ps
```

Set `CLIENT_URL` to the final frontend HTTPS origin without a trailing slash. Set `MONGODB_URI`, `REDIS_URL`, and a fresh `JWT_SECRET`, for example generated with `openssl rand -hex 32` and written to the secret manager. Configure the OpenRouter key and all three developer-selected model IDs. Phase 9 observed invalid responses from the then-configured live models. Verify both opt-in smoke scripts before evaluation.

```sh
docker compose -f docker-compose.production.yml run --rm --no-deps \
  -e RUN_OPENROUTER_SMOKE=1 api npm run check:ai -w @krikbuzz/server
docker compose -f docker-compose.production.yml run --rm --no-deps \
  -e RUN_OPENROUTER_SMOKE=1 api npm run check:moderation -w @krikbuzz/server
```

The API trusts one proxy hop. Keep it reachable only through Caddy and the private container network. Reassess trust if adding a CDN or load balancer. Caddy provisions certificates and forwards native upgrades. Preserve its named volumes across restarts. The worker consumes BullMQ jobs in its own process and the API disables the embedded worker. The simulator remains a separate process and joins Redis leadership. The API container checks MongoDB and Redis readiness. Monitor last simulator commit and queue depth separately.

Export `ADMIN_NAME` and `ADMIN_EMAIL` privately. Seed a separate admin account as a one-shot operation and keep its password out of the shared service configuration.

```sh
read -rsp 'Admin password: ' ADMIN_PASSWORD
printf '\n'
export ADMIN_PASSWORD
docker compose -f docker-compose.production.yml run --rm --no-deps \
  -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD api node server/scripts/seed-admin.js
unset ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD
```

The seed refuses to promote a fan account. Test a controlled rolling restart during a maintenance window and reconnect from the last sequence.

## Deploy and verify the frontend

Set Vercel Production variables `VITE_API_URL=https://<api-host>/api` and `VITE_WS_URL=wss://<api-host>/ws`. Use only public URLs as `VITE_*` variables. Deploy the same commit as the VM and visit `/matches/demo` directly. For previews, use a separate backend with a deliberately configured origin.

See the [Vite deployment guide](https://vercel.com/docs/frameworks/frontend/vite), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https), and [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

```sh
export PUBLIC_FRONTEND_URL='https://<frontend-host>'
export PUBLIC_API_URL='https://<api-host>/api'
curl --fail "$PUBLIC_API_URL/health"
curl --fail "$PUBLIC_API_URL/ready"
npm run verify:remote
```

Run from a separate machine with a synchronized clock. The read-only remote runner opens 50 WSS connections, measures ten committed balls per client, then disconnects and replays a subset. The script measures one public endpoint, and multi-instance load balancing needs its own check. Record measured results and the commit. Use throwaway accounts for the interactive checks in [Submission](SUBMISSION.md). Confirm AI artifacts show generated status when verifying real commentary. PWA shell caching and browser push are separate. The production profile excludes experimental push delivery.

## Operations and rollback

Keep the VM running throughout evaluation. Monitor readiness, latest sequence, MongoDB primary status, Redis memory and evictions, outbox lag, AI failures, provider spend and certificate expiry. Roll back by checking out the prior commit and rebuilding the containers while preserving data and Caddy volumes. Review stored schema and queued work compatibility before a rollback.
