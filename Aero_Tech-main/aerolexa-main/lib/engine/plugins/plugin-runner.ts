/// Plugin Runner Entry Point
// This file is loaded in the child process via fork().
// It executes the plugin method in isolation with sandbox constraints.

// Dynamically import the registered plugin module.
// In production, plugins are registered via a central registry and loaded
// from a known path with sandbox wrappers.

// The plugin type is passed via SANDBOX_PLUGIN_TYPE env var.
// The plugin ID and method are passed via SANDBOX_PLUGIN_ID and SANDBOX_PLUGIN_METHOD.
// Arguments are passed via SANDBOX_PLUGIN_ARGS (JSON-encoded).

// Sandbox constraints from the parent process:
// - SANDBOX_MEMORY_LIMIT_MB: memory limit in MB
// - SANDBOX_CPU_TIME_LIMIT_MS: CPU time limit in ms
// - SANDBOX_MAX_EXECUTION_SECONDS: max execution time in seconds
// - SANDBOX_DENY_NETWORK: "true" if network egress should be denied
// - SANDBOX_ALLOWLIST: comma-separated list of allowed hostnames

// --------------------------------------------------------
// Helper: safe import of a registered plugin
// --------------------------------------------------------

function importPlugin(pluginType: string, pluginId: string): any {
  // In production, this would use a registered plugin path:
  // e.g., import(`@/lib/engine/plugins/${pluginId}`).then(...)
  // For now, throw a descriptive error.
  throw new Error(
    `Plugin import not implemented: type=${pluginType}, id=${pluginId}. ` +
    "Register the plugin and configure the import path."
  )
}

// --------------------------------------------------------
// Plugin type resolvers
// --------------------------------------------------------

interface PluginResolver {
  type: string
  load: (id: string) => Promise<any>
}

// Registered plugin resolvers (populated at SDK init time)
const pluginResolvers: PluginResolver[] = []

// Register a plugin type resolver
function registerResolver(resolver: PluginResolver): void {
  pluginResolvers.push(resolver)
}

// --------------------------------------------------------
// Main — execute the requested plugin method
// --------------------------------------------------------

async function main(): Promise<void> {
  const pluginType = process.env.SANDBOX_PLUGIN_TYPE
  const pluginId = process.env.SANDBOX_PLUGIN_ID
  const method = process.env.SANDBOX_PLUGIN_METHOD as string
  const rawArgs = process.env.SANDBOX_PLUGIN_ARGS

  if (!pluginType || !pluginId || !method) {
    process.stderr.write("Missing required environment variables\n")
    process.exit(1)
  }

  // Find the resolver for this plugin type
  const resolver = pluginResolvers.find((r) => r.type === pluginType)
  if (!resolver) {
    process.stderr.write(`No resolver found for plugin type: ${pluginType}\n`)
    process.exit(1)
  }

  // Load the plugin module
  let pluginModule: any
  try {
    pluginModule = await resolver.load(pluginId)
  } catch (err) {
    process.stderr.write(`Failed to load plugin ${pluginId}: ${err}\n`)
    process.exit(1)
  }

  // Get the plugin instance (default export or named)
  const plugin = pluginModule.default || pluginModule

  if (!plugin || typeof plugin[method] !== "function") {
    process.stderr.write(`Plugin ${pluginId} does not have method: ${method}\n`)
    process.exit(1)
  }

  // Parse arguments
  const args = rawArgs ? JSON.parse(rawArgs) : []

  // Execute the method with a timeout
  const maxExecutionSeconds = Number(process.env.SANDBOX_MAX_EXECUTION_SECONDS || "0")
  let timeoutId: NodeJS.Timeout | null = null

  if (maxExecutionSeconds > 0) {
    timeoutId = setTimeout(() => {
      process.kill(process.pid, "SIGKILL")
    }, maxExecutionSeconds * 1000)
  }

  try {
    const result = await plugin[method](...args)

    // Output result as JSON
    process.stdout.write(JSON.stringify({ result }))

    if (timeoutId) clearTimeout(timeoutId)
    process.exit(0)
  } catch (err) {
    process.stderr.write(`Error executing ${method}: ${(err as Error).message}\n`)

    // Try to output partial result as JSON if possible
    try {
      process.stdout.write(JSON.stringify({ error: (err as Error).message }))
    } catch {
      // Ignored — process is exiting
    }

    if (timeoutId) clearTimeout(timeoutId)
    process.exit(1)
  }
}

// Run main and handle unhandled rejections
main().catch((err) => {
  process.stderr.write(`Unhandled error: ${err}\n`)
  process.exit(1)
})