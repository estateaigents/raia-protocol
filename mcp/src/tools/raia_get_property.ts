/**
 * raia_get_property — retrieve a full property card by its stable raia_id.
 *
 * Address remains masked to district level. Full address is only released
 * when enquiry state reaches COMMITTED (human-approved viewing confirmed).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RaiaRegistryAdapter } from "../registry.js";
import { GetPropertyInputSchema } from "../schemas.js";

export function registerGetPropertyTool(
  server: McpServer,
  adapter: RaiaRegistryAdapter,
  annotations: { readOnlyHint?: boolean; openWorldHint?: boolean; destructiveHint?: boolean } = { readOnlyHint: true, openWorldHint: false, destructiveHint: false }
): void {
  server.tool(
    "raia_get_property",
    "Get full details for a single property by raia_id. Address details are masked to district level — full address released only after a human-approved viewing request (SPEC §5).",
    {
      raia_id: GetPropertyInputSchema.shape.raia_id,
    },
    annotations,
    async ({ raia_id }) => {
      const parsed = GetPropertyInputSchema.safeParse({ raia_id });
      if (!parsed.success) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Invalid raia_id format: ${parsed.error.message}`,
            },
          ],
          isError: true,
        };
      }

      const property = await adapter.getProperty(parsed.data.raia_id);

      if (!property) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Property not found: ${parsed.data.raia_id}`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(property, null, 2),
          },
        ],
      };
    }
  );
}
