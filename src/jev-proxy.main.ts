import { jevRoute, JEV_UPSTREAM } from './combat/infrastructure/jev/jev-proxy.js';
import { createEgressProxy, type EgressRoute } from './platform/egress/egress-proxy.js';

const env = process.env;
const routes: EgressRoute[] = [];
if (env.JEV_API_KEY?.trim()) routes.push(jevRoute({ apiKey: env.JEV_API_KEY, upstream: env.JEV_UPSTREAM || JEV_UPSTREAM }));

const port = Number(env.PORT || 8081);
createEgressProxy(routes).listen(port, '0.0.0.0', () => console.log(`proxy de salida escuchando en :${port}: ${routes.map((route) => route.upstream).join(', ')}`));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
