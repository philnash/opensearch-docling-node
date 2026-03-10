import { describe, test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { docling } from "../docling.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Helper function to create a File object from a buffer
function createFileFromBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
): File {
  // Convert Buffer to Uint8Array for Blob compatibility
  const uint8Array = new Uint8Array(buffer);
  const blob = new Blob([uint8Array], { type: mimeType });
  return new File([blob], fileName, { type: mimeType });
}

// Helper function to wait for async task completion
async function waitForTaskCompletion(
  taskId: string,
  maxAttempts = 30,
  delayMs = 1000,
): Promise<unknown> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const status = (await docling.pollTaskStatus(taskId, 0)) as {
      task_status?: string;
    };

    if (
      status.task_status === "success" ||
      status.task_status === "completed"
    ) {
      return status;
    } else if (status.task_status === "failed") {
      throw new Error(`Task failed: ${JSON.stringify(status)}`);
    }

    // Wait before next poll
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  throw new Error(
    `Task did not complete within ${String(maxAttempts)} attempts`,
  );
}

// Helper to check if error is 403 Forbidden
function is403Error(error: unknown): boolean {
  return error instanceof Error && error.message.includes("403 Forbidden");
}

// Load test PDF file once for all tests
const pdfPath = join(__dirname, "../../data/test.pdf");
const fileBuffer = readFileSync(pdfPath);
const testFile = createFileFromBuffer(
  fileBuffer,
  "test.pdf",
  "application/pdf",
);

describe("Docling API Endpoints", () => {
  describe("Basic Endpoints", () => {
    test("health check should return status", async () => {
      const health = await docling.health();
      assert.ok(health, "Health check should return a response");
      assert.strictEqual(
        typeof health,
        "object",
        "Health response should be an object",
      );
    });

    test("version info should return version details", async () => {
      const version = await docling.version();
      assert.ok(version, "Version info should return a response");
      assert.strictEqual(
        typeof version,
        "object",
        "Version response should be an object",
      );
    });
  });

  describe("File Conversion", () => {
    test("synchronous file conversion should return document", async () => {
      const convertResult = (await docling.convertFile(testFile, {
        to_formats: ["md"],
      })) as { document?: unknown; status?: string };

      assert.ok(convertResult, "Conversion should return a result");
      assert.ok(convertResult.document, "Result should contain document");
      assert.strictEqual(
        typeof convertResult.document,
        "object",
        "Document should be an object",
      );
      assert.strictEqual(
        convertResult.status,
        "success",
        "Status should be success",
      );
    });

    test("asynchronous file conversion should complete successfully", async () => {
      const asyncConvertResult = (await docling.convertFileAsync(testFile, {
        to_formats: ["md"],
      })) as { task_id?: string };

      assert.ok(asyncConvertResult, "Async conversion should return a result");
      assert.ok(asyncConvertResult.task_id, "Result should contain task_id");
      assert.strictEqual(
        typeof asyncConvertResult.task_id,
        "string",
        "Task ID should be a string",
      );

      // Wait for task completion
      await waitForTaskCompletion(asyncConvertResult.task_id);

      // Get the result
      const taskResult = (await docling.getTaskResult(
        asyncConvertResult.task_id,
      )) as { document?: unknown; status?: string };

      assert.ok(taskResult, "Task result should be returned");
      assert.ok(taskResult.document, "Task result should contain document");
      assert.strictEqual(
        typeof taskResult.document,
        "object",
        "Document should be an object",
      );
      assert.strictEqual(
        taskResult.status,
        "success",
        "Status should be success",
      );
    });
  });

  describe("Hybrid Chunking", () => {
    test("synchronous hybrid chunking should return chunks", async () => {
      const chunkResult = (await docling.chunkHybridFile(
        testFile,
        { to_formats: ["md"] },
        { max_tokens: 512 },
      )) as { chunks?: { text?: string }[] };

      assert.ok(chunkResult, "Chunking should return a result");
      assert.ok(chunkResult.chunks, "Result should contain chunks");
      assert.ok(Array.isArray(chunkResult.chunks), "Chunks should be an array");
      assert.ok(
        chunkResult.chunks.length > 0,
        "Should have at least one chunk",
      );

      const firstChunk = chunkResult.chunks[0];
      assert.ok(firstChunk.text, "Chunk should have text content");
      assert.strictEqual(
        typeof firstChunk.text,
        "string",
        "Chunk text should be a string",
      );
      assert.ok(firstChunk.text.length > 0, "Chunk text should not be empty");
    });

    test("asynchronous hybrid chunking should complete successfully", async () => {
      const asyncChunkResult = (await docling.chunkHybridFileAsync(
        testFile,
        { to_formats: ["md"] },
        { max_tokens: 512 },
      )) as { task_id?: string };

      assert.ok(asyncChunkResult, "Async chunking should return a result");
      assert.ok(asyncChunkResult.task_id, "Result should contain task_id");
      assert.strictEqual(
        typeof asyncChunkResult.task_id,
        "string",
        "Task ID should be a string",
      );

      // Wait for task completion
      await waitForTaskCompletion(asyncChunkResult.task_id);

      // Get the result
      const taskResult = (await docling.getTaskResult(
        asyncChunkResult.task_id,
      )) as { chunks?: unknown[] };

      assert.ok(taskResult, "Task result should be returned");
      assert.ok(taskResult.chunks, "Task result should contain chunks");
      assert.ok(Array.isArray(taskResult.chunks), "Chunks should be an array");
      assert.ok(taskResult.chunks.length > 0, "Should have at least one chunk");
    });
  });

  describe("Hierarchical Chunking", () => {
    test("synchronous hierarchical chunking should return chunks", async () => {
      const chunkResult = (await docling.chunkHierarchicalFile(
        testFile,
        { to_formats: ["md"] },
        { max_tokens: 512 },
      )) as { chunks?: { text?: string }[] };

      assert.ok(chunkResult, "Chunking should return a result");
      assert.ok(chunkResult.chunks, "Result should contain chunks");
      assert.ok(Array.isArray(chunkResult.chunks), "Chunks should be an array");
      assert.ok(
        chunkResult.chunks.length > 0,
        "Should have at least one chunk",
      );

      const firstChunk = chunkResult.chunks[0];
      assert.ok(firstChunk.text, "Chunk should have text content");
      assert.strictEqual(
        typeof firstChunk.text,
        "string",
        "Chunk text should be a string",
      );
      assert.ok(firstChunk.text.length > 0, "Chunk text should not be empty");
    });

    test("asynchronous hierarchical chunking should complete successfully", async () => {
      const asyncChunkResult = (await docling.chunkHierarchicalFileAsync(
        testFile,
        { to_formats: ["md"] },
        { max_tokens: 512 },
      )) as { task_id?: string };

      assert.ok(asyncChunkResult, "Async chunking should return a result");
      assert.ok(asyncChunkResult.task_id, "Result should contain task_id");
      assert.strictEqual(
        typeof asyncChunkResult.task_id,
        "string",
        "Task ID should be a string",
      );

      // Wait for task completion
      await waitForTaskCompletion(asyncChunkResult.task_id);

      // Get the result
      const taskResult = (await docling.getTaskResult(
        asyncChunkResult.task_id,
      )) as { chunks?: unknown[] };

      assert.ok(taskResult, "Task result should be returned");
      assert.ok(taskResult.chunks, "Task result should contain chunks");
      assert.ok(Array.isArray(taskResult.chunks), "Chunks should be an array");
      assert.ok(taskResult.chunks.length > 0, "Should have at least one chunk");
    });
  });

  describe("Memory Management", () => {
    test("memory stats should return stats or be forbidden", async () => {
      try {
        const memStats = await docling.memoryStats();
        assert.ok(memStats, "Memory stats should return a response");
        assert.strictEqual(
          typeof memStats,
          "object",
          "Memory stats should be an object",
        );
      } catch (error) {
        // 403 Forbidden is acceptable for restricted endpoints
        if (is403Error(error)) {
          assert.ok(
            true,
            "Memory stats endpoint requires special permissions (403 expected)",
          );
        } else {
          throw error;
        }
      }
    });

    test("memory counts should return counts or be forbidden", async () => {
      try {
        const memCounts = await docling.memoryCounts();
        assert.ok(memCounts, "Memory counts should return a response");
        assert.strictEqual(
          typeof memCounts,
          "object",
          "Memory counts should be an object",
        );
      } catch (error) {
        // 403 Forbidden is acceptable for restricted endpoints
        if (is403Error(error)) {
          assert.ok(
            true,
            "Memory counts endpoint requires special permissions (403 expected)",
          );
        } else {
          throw error;
        }
      }
    });
  });

  describe("Cleanup Operations", () => {
    test("clear results should complete successfully", async () => {
      const clearResult = await docling.clearResults(1);
      assert.ok(clearResult, "Clear results should return a response");
      assert.strictEqual(
        typeof clearResult,
        "object",
        "Clear results response should be an object",
      );
    });

    test("clear converters should complete successfully", async () => {
      const clearResult = await docling.clearConverters();
      assert.ok(clearResult, "Clear converters should return a response");
      assert.strictEqual(
        typeof clearResult,
        "object",
        "Clear converters response should be an object",
      );
    });
  });

  describe("Task Management", () => {
    test("task status polling should work for completed tasks", async () => {
      // First create a task
      const asyncConvertResult = (await docling.convertFileAsync(testFile, {
        to_formats: ["md"],
      })) as { task_id?: string };

      assert.ok(asyncConvertResult.task_id, "Should have task_id");

      // Poll for status
      const status = await waitForTaskCompletion(asyncConvertResult.task_id);
      assert.ok(status, "Task status should be returned");
    });

    test("task result retrieval should return results", async () => {
      // First create a task
      const asyncConvertResult = (await docling.convertFileAsync(testFile, {
        to_formats: ["md"],
      })) as { task_id?: string };

      assert.ok(asyncConvertResult.task_id, "Should have task_id");

      // Wait for completion
      await waitForTaskCompletion(asyncConvertResult.task_id);

      // Get result
      const taskResult = await docling.getTaskResult(
        asyncConvertResult.task_id,
      );
      assert.ok(taskResult, "Task result should be returned");
      assert.strictEqual(
        typeof taskResult,
        "object",
        "Task result should be an object",
      );
    });
  });
});

// Made with Bob
