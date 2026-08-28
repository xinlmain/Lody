import {
  getWorkspaceFlockDocId,
  getWorkspaceMcpEnabled,
  getWorkspaceMcpCatalog,
  readWorkspaceFlockRowsFromFlock,
  resolveSessionMcpServers,
  type McpServerId,
  type ResolveSessionMcpServersResult,
  type ResolveSessionMcpServersInput,
  type SessionId,
  type WorkspaceFlockReadableFlock,
  type WorkspaceId,
} from '@lody/shared';
import { formatErrorMessage } from '@/utils/format-error';

/**
 * Applies the agent's advertised capabilities to an already-loaded catalog.
 * Pure, so it can run at the exact point ACP startup needs the server list.
 */
export type SessionMcpCatalogSelector = (
  agentCapabilities: ResolveSessionMcpServersInput['agentCapabilities']
) => ResolveSessionMcpServersResult & { mcpEnabled: boolean };

export type LoadSessionMcpCatalogInput = {
  repo: {
    openFlockDoc(docId: string): Promise<{ flock: WorkspaceFlockReadableFlock }>;
  };
  syncFlockDoc?: (docId: string, options: { timeoutMs: number }) => Promise<void>;
  workspaceId: WorkspaceId;
  sessionId: SessionId;
  selectedIds: readonly McpServerId[];
  logger: { debug(message: string): void };
  env?: Readonly<Record<string, string | undefined>>;
};

const CATALOG_SYNC_TIMEOUT_MS = 5_000;

const EMPTY_ENABLED_SELECTION: SessionMcpCatalogSelector = () => ({
  mcpEnabled: true,
  servers: [],
  problems: [],
});
const DISABLED_SELECTION: SessionMcpCatalogSelector = () => ({
  mcpEnabled: false,
  servers: [],
  problems: [],
});

/**
 * Loads the workspace MCP catalog for an ACP session start.
 *
 * Deliberately split from selection: the only thing selection needs from the
 * agent is its advertised `http` capability, so this — a remote catalog sync
 * plus a document read — can overlap process spawn and the ACP handshake
 * instead of adding a round trip between `initialize` and `newSession`.
 *
 * Best effort. The workspace-wide gate is read from the same document before
 * ACP startup. When disabled, the selector suppresses both the built-in Lody
 * MCP and every catalog server.
 */
export const loadSessionMcpCatalog = async (
  input: LoadSessionMcpCatalogInput
): Promise<SessionMcpCatalogSelector> => {
  const { logger, selectedIds, sessionId } = input;
  const docId = getWorkspaceFlockDocId(input.workspaceId);
  if (input.syncFlockDoc) {
    try {
      await input.syncFlockDoc(docId, { timeoutMs: CATALOG_SYNC_TIMEOUT_MS });
    } catch (error) {
      logger.debug(
        `[${sessionId}] Workspace MCP catalog refresh failed; using local rows: ${formatErrorMessage(error)}`
      );
    }
  }

  try {
    const handle = await input.repo.openFlockDoc(docId);
    const rows = readWorkspaceFlockRowsFromFlock(handle.flock);
    if (!getWorkspaceMcpEnabled(rows)) {
      return DISABLED_SELECTION;
    }
    if (selectedIds.length === 0) {
      return EMPTY_ENABLED_SELECTION;
    }
    const catalog = getWorkspaceMcpCatalog(rows);
    const env = input.env ?? process.env;
    return (agentCapabilities) => ({
      mcpEnabled: true,
      ...resolveSessionMcpServers({ catalog, selectedIds, agentCapabilities, env }),
    });
  } catch (error) {
    const reason = formatErrorMessage(error);
    logger.debug(`[${sessionId}] Workspace MCP catalog read failed: ${reason}`);
    return () => ({
      mcpEnabled: true,
      servers: [],
      problems: [{ kind: 'catalog_unavailable', reason }],
    });
  }
};
