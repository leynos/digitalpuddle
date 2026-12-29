/** @file Validate real responses against the checked-in DigitalOcean schema fragments. */
import {expect, test} from 'bun:test';
import Ajv from 'ajv';
import {publicApi} from '../src/control/api.ts';
import {seedCatalogue} from '../src/control/catalogue.ts';
import {finishAction, startAction} from '../src/control/actions.ts';
import {initialise, settings, Store} from '../src/control/store.ts';
import pin from '../src/openapi/digitalocean.openapi.json';

function validate(name: string, value: Parameters<Ajv['validate']>[1]) {
  const validator = new Ajv({strict: false, validateFormats: false});
  const check = validator.compile({components: pin.components, $ref: `#/components/schemas/${name}`});
  expect(check(value)).toBe(true);
}
function setup(limit = 100) {
  const config = settings.parse({limit});
  const store = new Store(initialise(config));
  store.update(seedCatalogue);
  const api = publicApi(store);
  const send = (path: string, method = 'GET', body?: string) =>
    api(new Request(`http://localhost/v2/${path}`, body === undefined ? {method} : {method, body}));
  return {store, send};
}
test('catalogue pages, empty list, validation and quota', async () => {
  const {send} = setup(6);
  const first = await send('regions?per_page=1');
  const result = await first.json();
  expect(result.meta.total).toBe(2);
  expect(result.links.pages.next).toContain('page=2');
  validate('region', result.regions[0]);
  const empty = await send('regions?page=3&per_page=1');
  expect(await empty.json()).toMatchObject({regions: []});
  for (const [path, schema] of [
    ['account', 'account'],
    ['sizes', 'size'],
    ['images', 'image']
  ] as const) {
    const response = await send(path);
    const payload = await response.json();
    validate(schema, path === 'account' ? payload.account : payload[path][0]);
  }
  const invalid = await send('sizes?per_page=0');
  expect(invalid.status).toBe(400);
  validate('error', await invalid.json());
  const limited = await send('regions');
  expect(limited.status).toBe(429);
  expect(limited.headers.get('ratelimit-remaining')).toBe('0');
});
test('SSH keys have validated wire format, two lookup forms and tombstones', async () => {
  const {send, store} = setup();
  const invalid = await send('account/keys', 'POST', '{}');
  expect(invalid.status).toBe(422);
  const wire = Buffer.concat([Buffer.from('0000000b7373682d6564323535313900000020', 'hex'), Buffer.alloc(32, 1)]);
  const body = JSON.stringify({name: 'test', public_key: `ssh-ed25519 ${wire.toString('base64')}`});
  const created = await send('account/keys', 'POST', body);
  expect(created.status).toBe(201);
  const {ssh_key: key} = await created.json();
  validate('sshKeys', key);
  const found = await send(`account/keys/${key.fingerprint}`);
  expect(found.status).toBe(200);
  const path = `account/keys/${key.id}`;
  const deleted = await send(path, 'DELETE');
  expect(deleted.status).toBe(204);
  const missing = await send(path);
  expect(missing.status).toBe(404);
  expect(store.snapshot().tombstones.size).toBe(1);
});
test('action polling exposes terminal states', async () => {
  const {send, store} = setup();
  const action = store.update((state) => startAction(state, 'create', 'node'));
  store.update((state) => finishAction(state, action.id, false));
  const response = await send(`actions/${action.id}`);
  const {action: result} = await response.json();
  validate('action', result);
  expect(result.status).toBe('errored');
});
