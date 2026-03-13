/**
 * File Management E2E Tests
 *
 * Tests for file listing, viewing chunks, and deletion operations
 */

import { describe, test, before, after } from "node:test";
import assert from "node:assert";
import request from "supertest";
import { app, initializeModels, closeServer } from "../../index.ts";
import { setupTestDatabase, cleanupTestDatabase } from "../setup.ts";

// Use unique index names for this test suite to avoid race conditions
const TEST_FILES_INDEX = "files_test_file_mgmt";
const TEST_CHUNKS_INDEX = "chunks_test_file_mgmt";
import {
  loadTestFile,
  uploadProcessAndStore,
  getAllFiles,
  getFileChunks,
  deleteFile,
} from "../helpers.ts";
import { TIMEOUTS } from "../fixtures.ts";
import { File as FileModel } from "../../models/file.ts";
import { Chunk as ChunkModel } from "../../models/chunk.ts";

describe("File Management E2E Tests", { timeout: TIMEOUTS.VERY_LONG }, () => {
  let fileId: string;
  let originalFileIndex: string;
  let originalChunkIndex: string;

  before(async () => {
    originalFileIndex = FileModel.indexName;
    originalChunkIndex = ChunkModel.indexName;

    FileModel.indexName = TEST_FILES_INDEX;
    ChunkModel.indexName = TEST_CHUNKS_INDEX;

    await setupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);
    await initializeModels();

    // Upload a test document for file management tests
    const testFileBuffer = loadTestFile("test.pdf");
    const result = await uploadProcessAndStore(
      app,
      testFileBuffer,
      "test_management.pdf",
      "application/pdf",
    );
    fileId = result.fileId;
  });

  after(async () => {
    // Cleanup
    if (fileId) {
      try {
        await deleteFile(app, fileId);
      } catch {
        // File might already be deleted in tests
      }
    }
    await cleanupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);
    FileModel.indexName = originalFileIndex;
    ChunkModel.indexName = originalChunkIndex;
    await closeServer();
  });

  describe("List Operations", () => {
    test("Should list all uploaded files", async () => {
      const files = await getAllFiles(app);

      assert.ok(Array.isArray(files), "Should return files array");
      assert.ok(files.length > 0, "Should have at least one file");

      // Find our test file
      const testFile = files.find((f) => f.id === fileId);
      assert.ok(testFile, "Should find uploaded test file");
      assert.strictEqual(
        testFile.name,
        "test_management.pdf",
        "File name should match",
      );
    });

    test("Should return file count", async () => {
      const response = await request(app).get("/api/files").expect(200);

      assert.ok(response.body.files, "Should have files property");
      assert.ok(
        response.body.count !== undefined,
        "Should have count property",
      );
      assert.strictEqual(
        typeof response.body.count,
        "number",
        "Count should be a number",
      );
      assert.ok(response.body.count > 0, "Count should be greater than 0");
    });

    test("Should include file metadata", async () => {
      const files = await getAllFiles(app);
      const testFile = files.find((f) => f.id === fileId);

      assert.ok(testFile, "Should find test file");
      assert.ok(testFile.name, "Should have name");
      assert.ok(testFile.source, "Should have source");
      assert.ok(testFile.mimetype, "Should have mimetype");
      assert.strictEqual(
        testFile.mimetype,
        "application/pdf",
        "Mimetype should be correct",
      );
    });
  });

  describe("Get File Chunks", () => {
    test("Should get chunks for a file", async () => {
      const result = await getFileChunks(app, fileId);

      assert.ok(Array.isArray(result.chunks), "Should return chunks array");
      assert.ok(result.chunks.length > 0, "Should have at least one chunk");
      assert.ok(result.total > 0, "Should have total count");
    });

    test("Should paginate chunks correctly", async () => {
      // Get first page
      const page1 = await getFileChunks(app, fileId, 0, 2);

      assert.ok(
        page1.chunks.length <= 2,
        "Page 1 should have at most 2 chunks",
      );

      // Get second page
      const page2 = await getFileChunks(app, fileId, 2, 2);

      // Verify no overlap
      const page1Ids = page1.chunks.map((c) => c.id);
      const page2Ids = page2.chunks.map((c) => c.id);
      const overlap = page1Ids.filter((id) => page2Ids.includes(id));

      assert.strictEqual(overlap.length, 0, "Pages should not overlap");
    });

    test("Should return pagination metadata", async () => {
      const response = await request(app)
        .get(`/api/files/${fileId}/chunks`)
        .query({ from: 0, size: 5 })
        .expect(200);

      assert.strictEqual(response.body.from, 0, "Should return from value");
      assert.strictEqual(response.body.size, 5, "Should return size value");
      assert.ok(response.body.total !== undefined, "Should return total");
      assert.ok(response.body.count !== undefined, "Should return count");
    });

    test("Should handle default pagination", async () => {
      const response = await request(app)
        .get(`/api/files/${fileId}/chunks`)
        .expect(200);

      // Default should be from=0, size=10
      assert.strictEqual(response.body.from, 0, "Default from should be 0");
      assert.strictEqual(response.body.size, 10, "Default size should be 10");
    });

    test("Should include chunk metadata", async () => {
      const result = await getFileChunks(app, fileId);
      const firstChunk = result.chunks[0];

      assert.ok(firstChunk, "Should have at least one chunk");
      assert.ok(firstChunk.text, "Chunk should have text");
      assert.ok(firstChunk.source, "Chunk should have source");
      assert.ok(firstChunk.mimetype, "Chunk should have mimetype");
      assert.ok(firstChunk.file, "Chunk should have file reference");
    });

    test("Should handle large from value gracefully", async () => {
      const response = await request(app)
        .get(`/api/files/${fileId}/chunks`)
        .query({ from: 10000, size: 10 })
        .expect(200);

      assert.ok(
        Array.isArray(response.body.chunks),
        "Should return chunks array",
      );
      // Chunks might be empty if from is beyond total
    });
  });

  describe("Delete Operations", () => {
    test(
      "Should delete file with cascade",
      { timeout: TIMEOUTS.LONG },
      async () => {
        // Upload a new file for deletion test
        const testFileBuffer = loadTestFile("test.pdf");
        const result = await uploadProcessAndStore(
          app,
          testFileBuffer,
          "test_delete.pdf",
          "application/pdf",
        );

        const deleteFileId = result.fileId;
        const originalChunkCount = result.chunkCount;

        // Delete the file
        const deleteResult = await deleteFile(app, deleteFileId);

        assert.ok(deleteResult.chunksDeleted > 0, "Should have deleted chunks");
        assert.strictEqual(
          deleteResult.chunksDeleted,
          originalChunkCount,
          "Should delete all chunks",
        );

        // Verify file is gone
        const files = await getAllFiles(app);
        const deletedFile = files.find((f) => f.id === deleteFileId);
        assert.strictEqual(
          deletedFile,
          undefined,
          "File should not exist after deletion",
        );

        // Verify chunks are gone
        const response = await request(app)
          .get(`/api/files/${deleteFileId}/chunks`)
          .expect(200);

        assert.strictEqual(
          response.body.chunks.length,
          0,
          "Should have no chunks after deletion",
        );
      },
    );

    test("Should return deletion confirmation", async () => {
      // Upload a new file for deletion test
      const testFileBuffer = loadTestFile("test.pdf");
      const result = await uploadProcessAndStore(
        app,
        testFileBuffer,
        "test_delete_confirm.pdf",
        "application/pdf",
      );

      const response = await request(app)
        .delete(`/api/files/${result.fileId}`)
        .expect(200);

      assert.ok(response.body.message, "Should have message");
      assert.ok(response.body.fileId, "Should have fileId");
      assert.ok(
        response.body.chunksDeleted !== undefined,
        "Should have chunksDeleted",
      );
    });

    test("Should handle delete of non-existent file", async () => {
      const response = await request(app)
        .delete("/api/files/non-existent-id")
        .expect(500);

      assert.ok(response.body.error, "Should return error message");
    });
  });

  describe("Error Scenarios", () => {
    test("Should handle invalid file ID for chunks", async () => {
      const response = await request(app)
        .get("/api/files/invalid-id/chunks")
        .expect(200);

      // Should return empty chunks for non-existent file
      assert.strictEqual(
        response.body.chunks.length,
        0,
        "Should return empty chunks array",
      );
    });

    test("Should handle missing file ID parameter", async () => {
      const response = await request(app).delete("/api/files/").expect(404);

      // Express will return 404 for missing parameter
      assert.ok(true, "Should handle missing parameter");
    });

    test("Should validate pagination parameters", async () => {
      // Negative from should be handled
      const response = await request(app)
        .get(`/api/files/${fileId}/chunks`)
        .query({ from: -1, size: 10 })
        .expect(200);

      // Should default to 0 or handle gracefully
      assert.ok(response.body.chunks, "Should still return chunks");
    });
  });

  describe("Multiple Files", () => {
    test(
      "Should handle multiple files correctly",
      { timeout: TIMEOUTS.VERY_LONG },
      async () => {
        const testFileBuffer = loadTestFile("test.pdf");
        const fileIds: string[] = [];

        try {
          // Upload 3 files
          for (let i = 0; i < 3; i++) {
            const result = await uploadProcessAndStore(
              app,
              testFileBuffer,
              `test_multi_${i}.pdf`,
              "application/pdf",
            );
            fileIds.push(result.fileId);
          }

          // List all files
          const files = await getAllFiles(app);
          assert.ok(
            files.length >= 4,
            "Should have at least 4 files (original + 3 new)",
          );

          // Verify each file has chunks
          for (const id of fileIds) {
            const chunks = await getFileChunks(app, id);
            assert.ok(
              chunks.chunks.length > 0,
              `File ${id} should have chunks`,
            );
          }
        } finally {
          // Cleanup
          for (const id of fileIds) {
            await deleteFile(app, id);
          }
        }
      },
    );

    test(
      "Should delete files independently",
      { timeout: TIMEOUTS.VERY_LONG },
      async () => {
        const testFileBuffer = loadTestFile("test.pdf");

        // Upload 2 files
        const result1 = await uploadProcessAndStore(
          app,
          testFileBuffer,
          "test_independent_1.pdf",
          "application/pdf",
        );
        const result2 = await uploadProcessAndStore(
          app,
          testFileBuffer,
          "test_independent_2.pdf",
          "application/pdf",
        );

        // Delete first file
        await deleteFile(app, result1.fileId);

        // Verify second file still exists
        const files = await getAllFiles(app);
        const file2 = files.find((f) => f.id === result2.fileId);
        assert.ok(file2, "Second file should still exist");

        // Cleanup
        await deleteFile(app, result2.fileId);
      },
    );
  });
});

// Made with Bob
