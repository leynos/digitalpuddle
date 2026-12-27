/** @file Project a worker-owned kubeconfig into the provider credential contract. */
import {z} from 'zod';
import type {Access} from '../engines/cluster.ts';
const connection = z.object({'certificate-authority-data': z.string()});
const identity = z.object({
  'client-certificate-data': z.string().optional(),
  'client-key-data': z.string().optional(),
  token: z.string().optional()
});
const config = z.object({
  clusters: z.array(z.object({cluster: connection})).min(1),
  users: z.array(z.object({user: identity})).min(1)
});
export function credentials(access: Access) {
  const parsed = config.parse(Bun.YAML.parse(access.kubeconfig));
  const user = parsed.users[0]?.user;
  return Response.json(
    {
      server: access.endpoint,
      certificate_authority_data: parsed.clusters[0]?.cluster['certificate-authority-data'],
      client_certificate_data: user?.['client-certificate-data'],
      client_key_data: user?.['client-key-data'],
      token: user?.token,
      expires_at: '2099-01-01T00:00:00Z'
    },
    {headers: {'Cache-Control': 'no-store'}}
  );
}
