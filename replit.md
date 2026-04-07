# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Artifacts

### Hermes Voice Chat (`artifacts/hermes-voice`)
- **Purpose**: Real-time full-duplex voice chat interface for locally running Hermes Agents
- **Frontend**: React + Vite, dark violet theme, WebSocket-based voice streaming
- **Key files**:
  - `src/pages/VoiceChat.tsx` — main UI: connection management, audio recording, message display
  - `src/hooks/useVoiceChat.ts` — WebSocket + MediaRecorder + Web Audio API hook
- **Architecture**: Browser → WebSocket proxy (`/ws/voice`) → local Hermes Agent WebSocket

### API Server WebSocket Proxy (`artifacts/api-server`)
- **WebSocket path**: `/ws/voice?hermesUrl=<encoded-url>`
- **Implementation**: `src/lib/voice-ws.ts` — full-duplex binary+text proxy between browser and local Hermes Agent
- **Protocol**: Browser sends audio chunks (binary) and text JSON; Hermes replies with audio (binary) or JSON messages

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
