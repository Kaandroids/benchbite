import { assertEquals } from '@std/assert';

import { resourceUrl } from './resource.ts';

Deno.test('goes by its short address when one is set, else by the address called', () => {
  assertEquals(
    resourceUrl(() => 'https://mcp.benchbite.com/'),
    'https://mcp.benchbite.com',
  );
  assertEquals(
    resourceUrl(() => ' https://mcp.benchbite.com '),
    'https://mcp.benchbite.com',
  );
  assertEquals(
    resourceUrl(() => ''),
    undefined,
  );
  assertEquals(
    resourceUrl(() => undefined),
    undefined,
  );
});
