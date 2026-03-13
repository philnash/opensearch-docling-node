import { Client } from "@opensearch-project/opensearch";
import { openSearch } from "../config.ts";
import { File as FileModel } from "../models/file.ts";
import { Chunk as ChunkModel } from "../models/chunk.ts";

// Test-specific OpenSearch client
export const testClient = new Client({
  node: openSearch.node,
  ssl: {
    rejectUnauthorized: false,
  },
});

// Test index names
export const TEST_FILES_INDEX = "files_test";
export const TEST_CHUNKS_INDEX = "chunks_test";

/**
 * Initialize test database indices
 * Note: We temporarily override the static indexName properties for testing
 */
export async function setupTestDatabase(
  filesIndex: string = TEST_FILES_INDEX,
  chunksIndex: string = TEST_CHUNKS_INDEX,
): Promise<{
  fileModel: FileModel;
  chunkModel: ChunkModel;
}> {
  // Force clean up any existing test indices
  await cleanupTestDatabase(filesIndex, chunksIndex);

  // Wait for indices to be fully deleted
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Temporarily override index names for testing
  const originalFileIndex = FileModel.indexName;
  const originalChunkIndex = ChunkModel.indexName;

  FileModel.indexName = filesIndex;
  ChunkModel.indexName = chunksIndex;

  try {
    // Initialize models (they will use the overridden index names)
    // The init() method checks if index exists before creating
    const fileModel = await FileModel.init();
    const chunkModel = await ChunkModel.init();

    // Restore original index names
    FileModel.indexName = originalFileIndex;
    ChunkModel.indexName = originalChunkIndex;

    return { fileModel, chunkModel };
  } catch (error) {
    // If we get resource_already_exists_exception, the indices weren't fully deleted
    // This is a known race condition - just use the existing indices
    if (
      error instanceof Error &&
      error.message.includes("resource_already_exists_exception")
    ) {
      console.warn(
        "Test indices already exist (race condition), continuing with existing indices",
      );
      // Restore original index names
      FileModel.indexName = originalFileIndex;
      ChunkModel.indexName = originalChunkIndex;
      // Return new instances anyway
      return { fileModel: new FileModel(), chunkModel: new ChunkModel() };
    }

    // Restore original index names even on error
    FileModel.indexName = originalFileIndex;
    ChunkModel.indexName = originalChunkIndex;
    throw error;
  }
}

/**
 * Clean up test database indices
 */
export async function cleanupTestDatabase(
  filesIndex: string = TEST_FILES_INDEX,
  chunksIndex: string = TEST_CHUNKS_INDEX,
): Promise<void> {
  try {
    // Delete test indices if they exist
    const fileExists = await testClient.indices.exists({
      index: filesIndex,
    });
    if (fileExists.body) {
      await testClient.indices.delete({
        index: filesIndex,
        timeout: "30s",
      });
    }

    const chunkExists = await testClient.indices.exists({
      index: chunksIndex,
    });
    if (chunkExists.body) {
      await testClient.indices.delete({
        index: chunksIndex,
        timeout: "30s",
      });
    }
  } catch (error) {
    // Ignore errors during cleanup
    console.error("Error during test database cleanup:", error);
  }
}

/**
 * Wait for a specific condition to be true
 */
export async function waitFor(
  condition: () => Promise<boolean>,
  timeout = 30000,
  interval = 1000,
): Promise<void> {
  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    if (await condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }

  throw new Error(`Timeout waiting for condition after ${String(timeout)}ms`);
}

/**
 * Delete all documents from a test index
 */
export async function clearTestIndex(indexName: string): Promise<void> {
  try {
    await testClient.deleteByQuery({
      index: indexName,
      body: {
        query: {
          match_all: {},
        },
      },
      refresh: true,
    });
  } catch (error) {
    // Ignore errors if index doesn't exist
    console.error(`Error clearing test index ${indexName}:`, error);
  }
}

/**
 * Get document count from an index
 */
export async function getDocumentCount(indexName: string): Promise<number> {
  try {
    const response = await testClient.count({
      index: indexName,
    });
    return response.body.count;
  } catch {
    return 0;
  }
}

/**
 * Refresh an index to make recent changes visible
 */
export async function refreshIndex(indexName: string): Promise<void> {
  try {
    await testClient.indices.refresh({ index: indexName });
  } catch (error) {
    console.error(`Error refreshing index ${indexName}:`, error);
  }
}

// Made with Bob
