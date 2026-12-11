import { loadProjectConfig } from "@dvl/core";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createSpecServer } from "./server.js";

export { createSpecServer } from "./server.js";

export async function runStdioServer(cwd: string = process.cwd()): Promise<void> {
  const server = createSpecServer(loadProjectConfig(cwd).componentsDir);
  await server.connect(new StdioServerTransport());
}
