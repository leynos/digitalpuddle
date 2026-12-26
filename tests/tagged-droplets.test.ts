/** @file Verify the isolated discovery scenario without changing the default capability matrix. */
import {expect, test} from 'bun:test';
import {scenario, taggedDroplets} from '../src/tagged-droplets.ts';

const address = {type: 'public' as const, ip_address: '192.0.2.1'};
const vault = {id: 1, name: 'vault', tags: ['vault:dev'], networks: {v4: [address]}};
const other = {...vault, id: 2, tags: ['other']};
const list = taggedDroplets({droplets: [vault, other]});
const base = 'http://localhost/v2/droplets';

test.each([
  {query: '?tag_name=vault%3Adev&per_page=200', expected: [vault]},
  {query: '?tag_name=missing', expected: []},
  {query: '', expected: [vault, other]}
])('filters before computing totals for $query', async ({query, expected}) => {
  expect(await list(new Request(base + query)).json()).toEqual({
    droplets: expected,
    links: {},
    meta: {total: expected.length}
  });
});

test('rejects writes and unknown operations', () => {
  expect(list(new Request(base, {method: 'POST'})).status).toBe(405);
  expect(list(new Request(`${base}/1`)).status).toBe(404);
});

test('rejects malformed addresses before listening', () => {
  const invalid = {...vault, networks: {v4: [{...address, ip_address: 'invalid'}]}};
  expect(() => scenario.parse({droplets: [invalid]})).toThrow();
});
