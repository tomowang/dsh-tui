/**
 * Plain, Cordis-agnostic display row for one managed MCP server from
 * `ctx.mcpManager.list()` in the `/mcp` overlay.
 * @module @tomowang/dsh-tui/tui/mcp/types
 */

export type McpServerRowState =
  | 'connected'
  | 'connecting'
  | 'reconnecting'
  | 'waiting-credentials'
  | 'waiting-authorization'
  | 'disabled'
  | 'closed'
  | 'failed'

export interface McpServerRow {
  readonly name: string
  readonly configured: boolean
  readonly state: McpServerRowState
  readonly toolCount: number | undefined
  readonly detail: string | undefined
}
