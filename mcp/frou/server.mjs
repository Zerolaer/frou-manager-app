#!/usr/bin/env node
// Local (stdio) MCP server for Frou Manager: Tasks, Finance, Notes, Canvas and Work Links.
// Runs as the user signed in via `npm run mcp:login`; Supabase RLS scopes every query to that user.
// Tools live in supabase/functions/_shared/frou-mcp/ (shared with the remote server).
// NOTE: stdout is the MCP channel — log only to stderr.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { createFrouClient, requireUser } from './session.mjs'
import { registerFrouTools, SERVER_INFO, SERVER_INSTRUCTIONS } from '../../supabase/functions/_shared/frou-mcp/tools.mjs'

const supabase = createFrouClient()
const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS })
registerFrouTools(server, { supabase, getUser: () => requireUser(supabase), z })

await server.connect(new StdioServerTransport())
console.error('[frou-mcp] ready')
