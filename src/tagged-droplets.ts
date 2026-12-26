/** @file Read-only tagged Droplet scenario for discovery clients, isolated from the v1 router. */
import {z} from 'zod';

const network = z.object({type: z.enum(['public', 'private']), ip_address: z.ipv4()});
const dropletSchema = z.object({
  id: z.int().positive(),
  name: z.string().min(1),
  tags: z.array(z.string()),
  networks: z.object({v4: z.array(network)})
});
/** Validate a JSON discovery seed before binding the listener. */
export const scenario = z.object({droplets: z.array(dropletSchema)});

/** Serve a single page of Droplets selected by tag. */
export function taggedDroplets(seed: z.infer<typeof scenario>): (request: Request) => Response {
  const {droplets} = seed;
  return (request) => {
    const url = new URL(request.url);
    if (url.pathname !== '/v2/droplets') return Response.json({message: 'Not Found'}, {status: 404});
    if (request.method !== 'GET') return new Response(null, {status: 405, headers: {Allow: 'GET'}});
    const tag = url.searchParams.get('tag_name');
    const matches = tag === null ? droplets : droplets.filter((droplet) => droplet.tags.includes(tag));
    return Response.json({droplets: matches, links: {}, meta: {total: matches.length}});
  };
}

if (import.meta.main) {
  const path = Bun.argv[2];
  if (!path) throw new Error('Expected a Droplet seed file');
  const seed = scenario.parse(await Bun.file(path).json());
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: taggedDroplets(seed)
  });
  console.log(JSON.stringify({event: 'listening', port: server.port}));
}
