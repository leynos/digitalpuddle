/** @file Transactional control-plane state and deterministic event ordering. */
import {z} from 'zod';

export const settings = z.object({
  seed: z.int().min(0).max(1_000_000).default(1),
  limit: z.int().positive().default(5000),
  delay: z.int().nonnegative().default(1000)
});
export type Settings = z.infer<typeof settings>;
export type Phase = 'provisioning' | 'running' | 'deleting' | 'error';
export interface Cluster {
  id: string;
  name: string;
  region: string;
  version: string;
  tags: string[];
  phase: Phase;
  surge: boolean;
  endpoint: string;
  created: string;
  updated: string;
  pools: Pool[];
}
export interface Pool {
  id: string;
  name: string;
  size: string;
  count: number;
  auto_scale: boolean;
  min_nodes: number;
  max_nodes: number;
  tags: string[];
}
export interface Key {
  id: number;
  name: string;
  public_key: string;
  fingerprint: string;
}
export interface Action {
  id: number;
  type: 'create' | 'delete';
  status: 'in-progress' | 'completed' | 'errored';
  resource_id: string;
  started_at: string;
  completed_at?: string;
}
export interface Job {
  action: number;
  due: number;
  order: number;
}
export interface EventData {
  kind: 'request' | 'response' | 'transition' | 'engine-call' | 'fault';
  correlationId: string;
  resourceId?: string;
  actionId?: number;
  path?: string;
  method?: string;
  status?: number;
  detail?: string;
  operationId?: string;
}
export interface Entry extends EventData {
  sequence: number;
  virtualTimeMs: number;
  wallTime: string;
}
export interface Catalogue {
  account: {
    uuid: string;
    email: string;
    status: string;
    droplet_limit: number;
    floating_ip_limit: number;
    email_verified: boolean;
  };
  regions: {slug: string; name: string; available: boolean; features: string[]; sizes: string[]}[];
  sizes: {
    slug: string;
    memory: number;
    vcpus: number;
    disk: number;
    transfer: number;
    price_monthly: number;
    price_hourly: number;
    regions: string[];
    available: boolean;
    description: string;
  }[];
  images: {
    id: number;
    name: string;
    distribution: string;
    slug: string;
    public: boolean;
    regions: string[];
    type: string;
    status: string;
    created_at: string;
    min_disk_size: number;
    size_gigabytes: number;
    tags: string[];
  }[];
}
export interface State {
  hits: Map<number, number>;
  config: Settings;
  now: number;
  next: number;
  requests: number;
  catalogue: Catalogue;
  keys: Map<number, Key>;
  projects: Map<string, string>;
  clusters: Map<string, Cluster>;
  actions: Map<number, Action>;
  tombstones: Map<string, number>;
  engines: Set<string>;
  queue: Job[];
  journal: Entry[];
  remaining: number;
  resetAt: number;
}
export function timestamp(state: State): string {
  return new Date(Date.UTC(2025, 0, 1) + state.now).toISOString();
}
export function allocate(state: State): number {
  return state.next++;
}
export function uuid(state: State): string {
  const suffix = allocate(state).toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${suffix}`;
}
export function record(state: State, event: EventData): void {
  state.journal.push({
    ...event,
    sequence: state.journal.length + 1,
    virtualTimeMs: state.now,
    wallTime: timestamp(state)
  });
}
export function jsonLines(entries: readonly Entry[]): string {
  return entries.map((entry) => `${JSON.stringify(entry)}\n`).join('');
}
export function initialise(config: Settings): State {
  return {
    config,
    hits: new Map(),
    now: 0,
    next: config.seed * 1000 + 1,
    requests: 0,
    catalogue: {
      account: {
        uuid: '',
        email: 'test@example.invalid',
        status: 'active',
        droplet_limit: 10,
        floating_ip_limit: 3,
        email_verified: true
      },
      regions: [],
      sizes: [],
      images: []
    },
    keys: new Map(),
    projects: new Map(),
    clusters: new Map(),
    actions: new Map(),
    tombstones: new Map(),
    engines: new Set(),
    queue: [],
    journal: [],
    remaining: config.limit,
    resetAt: 3_600_000
  };
}

/** A failed synchronous mutation never publishes its working copy. */
export class Store {
  #state: State;
  constructor(initial: State) {
    this.#state = structuredClone(initial);
  }
  snapshot(): State {
    return structuredClone(this.#state);
  }
  update<T>(change: (draft: State) => T): T {
    const draft = this.snapshot();
    const result = change(draft);
    if (result instanceof Promise) throw new Error('Asynchronous transaction');
    this.#state = structuredClone(draft);
    return result;
  }
}
