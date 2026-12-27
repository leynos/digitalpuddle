/** @file Seed catalogue resources and handle paginated reads and SSH keys. */
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {allocate, timestamp, uuid, type State, type Key} from './store.ts';

export function seedCatalogue(state: State): void {
  const {account, regions, sizes, images} = state.catalogue;
  account.uuid = uuid(state);
  const slug = 's-2vcpu-2gb';
  for (const region of ['nyc1', 'ams3']) {
    regions.push({slug: region, name: region, available: true, features: ['ipv6'], sizes: [slug]});
  }
  sizes.push({
    slug,
    memory: 2048,
    vcpus: 2,
    disk: 60,
    transfer: 3,
    price_monthly: 18,
    price_hourly: 0.027,
    regions: ['nyc1', 'ams3'],
    available: true,
    description: 'Basic'
  });
  images.push({
    id: allocate(state),
    name: 'Ubuntu 24.04',
    distribution: 'Ubuntu',
    slug: 'ubuntu-24-04-x64',
    public: true,
    regions: ['nyc1', 'ams3'],
    type: 'base',
    status: 'available',
    created_at: timestamp(state),
    min_disk_size: 10,
    size_gigabytes: 2,
    tags: []
  });
}
export function problem(status: number, message: string) {
  const id =
    new Map([
      [400, 'bad_request'],
      [404, 'not_found'],
      [422, 'unprocessable_entity'],
      [429, 'too_many_requests'],
      [501, 'not_implemented']
    ]).get(status) ?? 'server_error';
  return Response.json({id, message}, {status});
}
export function page<T>(url: URL, key: string, items: T[]) {
  const number = Number(url.searchParams.get('page') ?? 1);
  const count = Number(url.searchParams.get('per_page') ?? 20);
  if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(count) || count < 1 || count > 200)
    return problem(400, 'Invalid pagination');
  const last = Math.ceil(items.length / count);
  const link = (target: number) => {
    const copy = new URL(url);
    copy.searchParams.set('page', String(target));
    return copy.href;
  };
  const pages = {
    first: number > 1 ? link(1) : undefined,
    prev: number > 1 ? link(number - 1) : undefined,
    next: number < last ? link(number + 1) : undefined,
    last: number < last ? link(last) : undefined
  };
  return Response.json({
    [key]: items.slice((number - 1) * count, number * count),
    meta: {total: items.length},
    links: {pages}
  });
}
const keyInput = z.object({name: z.string().trim().min(1), public_key: z.string()});
function fingerprint(text: string) {
  const [algorithm, encoded] = text.trim().split(/\s+/);
  if (!encoded || !algorithm || !['ssh-ed25519', 'ssh-rsa'].includes(algorithm)) return;
  const wire = Buffer.from(encoded, 'base64');
  if (wire.toString('base64') !== encoded || wire.length < 4) return;
  const end = 4 + wire.readUInt32BE();
  if (wire.toString('ascii', 4, end) !== algorithm || end + 4 > wire.length) return;
  const length = wire.readUInt32BE(end);
  if (algorithm === 'ssh-ed25519' && (length !== 32 || end + 36 !== wire.length)) return;
  if (algorithm === 'ssh-rsa') {
    const modulus = end + 4 + length;
    if (!length || modulus + 4 >= wire.length || modulus + 4 + wire.readUInt32BE(modulus) !== wire.length) return;
  }
  return createHash('md5').update(wire).digest('hex').match(/../g)?.join(':');
}
function createKey(state: State, body: string, keys: Key[]) {
  const input = keyInput.safeParse(JSON.parse(body));
  if (!input.success) return problem(422, 'Invalid SSH key');
  const digest = fingerprint(input.data.public_key);
  if (!digest || keys.some((key) => key.fingerprint === digest)) return problem(422, 'Invalid or duplicate SSH key');
  const key = {...input.data, id: allocate(state), fingerprint: digest};
  state.keys.set(key.id, key);
  return Response.json({ssh_key: key}, {status: 201});
}
export interface Call {
  method: string;
  operation: string;
  url: URL;
  body: string;
  params: Readonly<Record<string, string>>;
  correlationId: string;
}
export function catalogue(state: State, call: Call) {
  const {operation, url, params, body} = call;
  const {account, images, regions, sizes} = state.catalogue;
  switch (operation) {
    case 'account_get': {
      return Response.json({account: {...account, status_message: 'Active'}});
    }
    case 'regions_list': {
      return page(url, 'regions', regions);
    }
    case 'sizes_list': {
      return page(url, 'sizes', sizes);
    }
    case 'images_list': {
      return page(url, 'images', images);
    }
    case 'sshKeys_list': {
      return page(url, 'ssh_keys', [...state.keys.values()]);
    }
    case 'sshKeys_create': {
      return createKey(state, body, [...state.keys.values()]);
    }
    case 'sshKeys_get':
    case 'sshKeys_delete': {
      const identifier = params['ssh_key_identifier'];
      const key = [...state.keys.values()].find(
        (item) => String(item.id) === identifier || item.fingerprint === identifier
      );
      if (!key) return problem(404, 'SSH key not found');
      if (operation === 'sshKeys_get') return Response.json({ssh_key: key});
      state.keys.delete(key.id);
      state.tombstones.set(`key:${key.id}`, state.now + 60_000);
      return new Response(null, {status: 204});
    }
    default: {
      return problem(501, 'Operation is not implemented');
    }
  }
}
