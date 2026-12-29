/** @file Worker port and local kind or k3d process adapters. */
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {z} from 'zod';
import type {KubernetesEngine} from './index.ts';

export interface Access {
  endpoint: string;
  kubeconfig: string;
}
export interface ClusterEngine extends KubernetesEngine {
  create(id: string): Promise<Access>;
  destroy(id: string): Promise<void>;
}
const connection = z.object({server: z.url()});
const named = z.object({cluster: connection});
const configSchema = z.object({clusters: z.array(named).min(1)});
export type Driver = 'kind' | 'k3d';

async function command(args: string[], env: NodeJS.ProcessEnv) {
  const proc = Bun.spawn(args, {env, stdout: 'pipe', stderr: 'pipe', stdin: 'ignore', timeout: 300_000});
  const [status, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text()
  ]);
  if (status !== 0) throw new Error(`Cluster command failed (${status}): ${stderr.slice(-1500)}`);
  return stdout;
}
const image = 'docker.io/kindest/node@sha256:3489c7674813ba5d8b1a9977baea8a6e553784dab7b84759d1014dbd78f7ebd5';
const kindConfig = 'kind: Cluster\napiVersion: kind.x-k8s.io/v1alpha4\nnodes:\n- role: control-plane\n';

/** Never use the caller's kubeconfig or derive command arguments from resource names. */
export function processEngine(driver: Driver, run: string): ClusterEngine {
  if (!/^[a-z][a-z0-9-]{1,22}$/.test(run)) throw new Error('Invalid run name');
  const owned = new Set<string>();
  async function execute(id: string, create: boolean) {
    const name = `dp-${run}-${id.slice(-12)}`;
    const dir = await mkdtemp(path.join(tmpdir(), 'digitalpuddle-'));
    try {
      const kube = path.join(dir, 'config');
      const env = {...process.env, KUBECONFIG: kube};
      if (driver === 'kind') {
        const file = path.join(dir, 'kind.yaml');
        await Bun.write(file, kindConfig);
        const log = path.join(dir, 'containers.conf');
        await Bun.write(log, '[containers]\nlog_driver="k8s-file"\n');
        const podman = {...env, KIND_EXPERIMENTAL_PROVIDER: 'podman', CONTAINERS_CONF_OVERRIDE: log};
        if (!create) return await command(['kind', 'delete', 'cluster', '--name', name], podman);
        const existing = await command(['kind', 'get', 'clusters'], podman);
        if (existing.trim().split(/\s+/).includes(name)) throw new Error('Cluster already exists');
        owned.add(id);
        await command(
          [
            'systemd-run',
            '--scope',
            '--user',
            '-p',
            'Delegate=yes',
            'kind',
            'create',
            'cluster',
            '--name',
            name,
            '--config',
            file,
            '--kubeconfig',
            kube,
            '--image',
            image,
            '--wait',
            '180s'
          ],
          podman
        );
        return await Bun.file(kube).text();
      }
      if (!create) return await command(['k3d', 'cluster', 'delete', name], env);
      const names = await command(['k3d', 'cluster', 'list', '--no-headers'], env);
      if (names.split('\n').some((line) => line.split(/\s+/)[0] === name)) throw new Error('Cluster already exists');
      owned.add(id);
      await command(
        [
          'k3d',
          'cluster',
          'create',
          name,
          '--wait',
          '--kubeconfig-update-default=false',
          '--kubeconfig-switch-context=false'
        ],
        env
      );
      return await command(['k3d', 'kubeconfig', 'get', name], env);
    } finally {
      await rm(dir, {recursive: true, force: true});
    }
  }
  return {
    descriptor: {capability: 'kubernetes', name: driver},
    async create(id) {
      const kubeconfig = await execute(id, true);
      const parsed = configSchema.parse(Bun.YAML.parse(kubeconfig));
      const endpoint = parsed.clusters[0]?.cluster.server;
      if (!endpoint) throw new Error('Cluster endpoint missing');
      return {endpoint, kubeconfig};
    },
    async destroy(id) {
      if (!owned.has(id)) return;
      await execute(id, false);
      owned.delete(id);
    }
  };
}
