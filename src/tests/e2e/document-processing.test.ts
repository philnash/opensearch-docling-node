/**
 * Document Processing E2E Tests
 *
 * Tests for document upload, parsing, and chunking workflows
 */

import { describe, test, before, after } from "node:test";
import assert from "node:assert";
import request from "supertest";
import { app, initializeModels, closeServer } from "../../index.ts";
import { setupTestDatabase, cleanupTestDatabase } from "../setup.ts";

// Use unique index names for this test suite to avoid race conditions
const TEST_FILES_INDEX = "files_test_doc_processing";
const TEST_CHUNKS_INDEX = "chunks_test_doc_processing";
import {
  loadTestFile,
  uploadAndWaitForFile,
  uploadProcessAndStore,
  parseToMarkdown,
  parseToChunks,
  deleteFile,
  waitForTaskCompletion,
} from "../helpers.ts";
import { TIMEOUTS } from "../fixtures.ts";
import { File as FileModel } from "../../models/file.ts";
import { Chunk as ChunkModel } from "../../models/chunk.ts";

describe(
  "Document Processing E2E Tests",
  { timeout: TIMEOUTS.VERY_LONG },
  () => {
    let originalFileIndex: string;
    let originalChunkIndex: string;

    before(async () => {
      originalFileIndex = FileModel.indexName;
      originalChunkIndex = ChunkModel.indexName;

      FileModel.indexName = TEST_FILES_INDEX;
      ChunkModel.indexName = TEST_CHUNKS_INDEX;

      await setupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);
      await initializeModels();
    });

    after(async () => {
      await cleanupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);
      FileModel.indexName = originalFileIndex;
      ChunkModel.indexName = originalChunkIndex;
      await closeServer();
    });

    describe("Happy Path - Complete Upload Flow", () => {
      test(
        "Should complete full upload and storage workflow",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          // Upload and process
          const result = await uploadProcessAndStore(
            app,
            testFileBuffer,
            "test_upload.pdf",
            "application/pdf",
          );

          assert.ok(result.fileId, "Should return file ID");
          assert.ok(result.chunkCount > 0, "Should generate chunks");
          assert.ok(result.taskId, "Should return task ID");

          // Cleanup
          await deleteFile(app, result.fileId);
        },
      );

      test(
        "Should handle file upload with task polling",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          // Upload file
          const uploadRes = await request(app)
            .post("/api/files")
            .attach("file", testFileBuffer, "test_polling.pdf")
            .expect(200);

          assert.ok(uploadRes.body.task_id, "Should return task ID");
          assert.strictEqual(
            uploadRes.body.filename,
            "test_polling.pdf",
            "Should return filename",
          );

          const taskId = uploadRes.body.task_id as string;

          // Poll for completion
          const status = await waitForTaskCompletion(app, taskId);
          assert.ok(status, "Should complete successfully");

          // Store chunks
          const storeRes = await request(app)
            .post(`/api/task/${taskId}/store`)
            .send({ filename: "test_polling.pdf", mimetype: "application/pdf" })
            .expect(200);

          const fileId = storeRes.body.fileId as string;
          assert.ok(fileId, "Should return file ID after storage");

          // Cleanup
          await deleteFile(app, fileId);
        },
      );
    });

    describe("Parse to Markdown", () => {
      test(
        "Should convert PDF to markdown",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          const result = await parseToMarkdown(
            app,
            testFileBuffer,
            "test_markdown.pdf",
          );

          assert.ok(result.markdown, "Should return markdown content");
          assert.ok(result.markdown.length > 0, "Markdown should not be empty");
          assert.ok(result.taskId, "Should return task ID");
        },
      );

      test(
        "Should handle markdown parsing with task result endpoint",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          // Upload for markdown parsing
          const uploadRes = await request(app)
            .post("/api/parse/markdown")
            .attach("file", testFileBuffer, "test_md_result.pdf")
            .expect(200);

          const taskId = uploadRes.body.task_id as string;

          // Wait for completion
          await waitForTaskCompletion(app, taskId);

          // Get result
          const resultRes = await request(app)
            .get(`/api/task/${taskId}/result`)
            .expect(200);

          assert.ok(resultRes.body.markdown, "Should have markdown in result");
          assert.ok(resultRes.body.document, "Should have document object");
          assert.strictEqual(
            resultRes.body.status,
            "success",
            "Status should be success",
          );
        },
      );
    });

    describe("Parse to Chunks", () => {
      test(
        "Should chunk with hybrid chunker",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          const result = await parseToChunks(
            app,
            testFileBuffer,
            "test_hybrid.pdf",
            "hybrid",
          );

          assert.ok(Array.isArray(result.chunks), "Should return chunks array");
          assert.ok(result.chunks.length > 0, "Should have at least one chunk");
          assert.ok(result.taskId, "Should return task ID");

          // Verify chunk structure
          const firstChunk = result.chunks[0];
          assert.ok(firstChunk.text, "Chunk should have text");
        },
      );

      test(
        "Should chunk with hierarchical chunker",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          const result = await parseToChunks(
            app,
            testFileBuffer,
            "test_hierarchical.pdf",
            "hierarchical",
          );

          assert.ok(Array.isArray(result.chunks), "Should return chunks array");
          assert.ok(result.chunks.length > 0, "Should have at least one chunk");

          // Verify chunk structure
          const firstChunk = result.chunks[0];
          assert.ok(firstChunk.text, "Chunk should have text");
        },
      );

      test(
        "Should return chunker type in response",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");

          const uploadRes = await request(app)
            .post("/api/parse/chunks")
            .attach("file", testFileBuffer, "test_chunker_type.pdf")
            .field("chunkingOptions", JSON.stringify({ chunker: "hybrid" }))
            .expect(200);

          assert.strictEqual(
            uploadRes.body.chunker_type,
            "hybrid",
            "Should return chunker type",
          );
        },
      );
    });

    describe("Error Scenarios", () => {
      test("Should reject request without file", async () => {
        const response = await request(app).post("/api/files").expect(400);

        assert.ok(response.body.error, "Should return error message");
        assert.ok(
          response.body.error.includes("No file uploaded"),
          "Error should mention missing file",
        );
      });

      test("Should handle missing filename in store request", async () => {
        const response = await request(app)
          .post("/api/task/fake-task-id/store")
          .send({ mimetype: "application/pdf" })
          .expect(400);

        assert.ok(response.body.error, "Should return error message");
      });

      test("Should handle invalid task ID in status check", async () => {
        const response = await request(app)
          .get("/api/task/invalid-task-id/status")
          .expect(500);

        assert.ok(response.body.error, "Should return error message");
      });

      test("Should handle invalid task ID in result retrieval", async () => {
        const response = await request(app)
          .get("/api/task/invalid-task-id/result")
          .expect(500);

        assert.ok(response.body.error, "Should return error message");
      });
    });

    describe("Edge Cases", () => {
      test(
        "Should handle special characters in filename",
        { timeout: TIMEOUTS.LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");
          const specialFilename = "test file (2024) [v1.0] #special.pdf";

          const result = await uploadProcessAndStore(
            app,
            testFileBuffer,
            specialFilename,
            "application/pdf",
          );

          assert.ok(result.fileId, "Should process file with special chars");

          // Cleanup
          await deleteFile(app, result.fileId);
        },
      );

      test(
        "Should handle multiple sequential uploads",
        { timeout: TIMEOUTS.VERY_LONG },
        async () => {
          const testFileBuffer = loadTestFile("test.pdf");
          const fileIds: string[] = [];

          try {
            // Upload 3 files sequentially
            for (let i = 0; i < 3; i++) {
              const result = await uploadProcessAndStore(
                app,
                testFileBuffer,
                `test_sequential_${i}.pdf`,
                "application/pdf",
              );
              fileIds.push(result.fileId);
              assert.ok(result.fileId, `File ${i} should be processed`);
            }

            assert.strictEqual(fileIds.length, 3, "Should process all 3 files");
          } finally {
            // Cleanup all files
            for (const fileId of fileIds) {
              await deleteFile(app, fileId);
            }
          }
        },
      );
    });
  },
);

// Made with Bob
