/**
 * Full Workflow E2E Test
 *
 * This test covers the complete RAG pipeline:
 * 1. Upload a document
 * 2. Wait for processing completion
 * 3. Store chunks in OpenSearch
 * 4. Ask a question related to the document
 * 5. Verify answer contains relevant context
 * 6. Clean up (delete file)
 */

import { describe, test, before, after } from "node:test";
import assert from "node:assert";
import { app, initializeModels, closeServer } from "../../index.ts";
import { setupTestDatabase, cleanupTestDatabase } from "../setup.ts";

// Use unique index names for this test suite to avoid race conditions
const TEST_FILES_INDEX = "files_test_workflow";
const TEST_CHUNKS_INDEX = "chunks_test_workflow";
import {
  loadTestFile,
  uploadProcessAndStore,
  sendChatQuery,
  deleteFile,
  getAllFiles,
} from "../helpers.ts";
import { TEST_QUERIES, TIMEOUTS } from "../fixtures.ts";
import { File as FileModel } from "../../models/file.ts";
import { Chunk as ChunkModel } from "../../models/chunk.ts";

describe("Full RAG Workflow E2E Test", { timeout: TIMEOUTS.VERY_LONG }, () => {
  let fileId: string;
  let originalFileIndex: string;
  let originalChunkIndex: string;

  before(async () => {
    // Store original index names
    originalFileIndex = FileModel.indexName;
    originalChunkIndex = ChunkModel.indexName;

    // Override with test indices
    FileModel.indexName = TEST_FILES_INDEX;
    ChunkModel.indexName = TEST_CHUNKS_INDEX;

    // Setup test database
    await setupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);

    // Initialize models for the app
    await initializeModels();
  });

  after(async () => {
    // Cleanup test database
    await cleanupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);

    // Restore original index names
    FileModel.indexName = originalFileIndex;
    ChunkModel.indexName = originalChunkIndex;

    // Close server to allow tests to exit
    await closeServer();
  });

  test(
    "Complete RAG workflow: upload → process → store → query → delete",
    { timeout: TIMEOUTS.VERY_LONG },
    async () => {
      // Step 1: Upload and process document
      console.log("Step 1: Uploading test document...");
      const testFileBuffer = loadTestFile("test.pdf");
      const uploadResult = await uploadProcessAndStore(
        app,
        testFileBuffer,
        "test.pdf",
        "application/pdf",
      );

      fileId = uploadResult.fileId;

      console.log(
        `✓ Document uploaded and processed. File ID: ${fileId}, Chunks: ${uploadResult.chunkCount}`,
      );

      // Verify file was stored
      assert.ok(fileId, "File ID should be returned");
      assert.ok(
        uploadResult.chunkCount > 0,
        "Should have generated at least one chunk",
      );

      // Step 2: Verify file appears in file list
      console.log("Step 2: Verifying file in database...");
      const files = await getAllFiles(app);
      const uploadedFile = files.find((f) => f.id === fileId);

      assert.ok(uploadedFile, "Uploaded file should appear in file list");
      assert.strictEqual(
        uploadedFile.name,
        "test.pdf",
        "File name should match",
      );

      console.log("✓ File verified in database");

      // Step 3: Ask a question about the document
      console.log("Step 3: Querying RAG system...");
      const chatResponse = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

      console.log(
        `✓ Received answer: "${chatResponse.answer.substring(0, 100)}..."`,
      );

      // Verify chat response
      assert.ok(chatResponse.answer, "Should receive an answer");
      assert.ok(chatResponse.answer.length > 0, "Answer should not be empty");
      assert.ok(
        Array.isArray(chatResponse.chunks),
        "Should receive chunks array",
      );
      assert.ok(
        chatResponse.chunks.length > 0,
        "Should have at least one relevant chunk",
      );

      // Step 4: Verify chunk relevance
      console.log("Step 4: Verifying chunk relevance...");
      const firstChunk = chatResponse.chunks[0];

      assert.ok(firstChunk.text, "Chunk should have text");
      assert.ok(firstChunk.source, "Chunk should have source");
      assert.strictEqual(
        typeof firstChunk.score,
        "number",
        "Chunk should have numeric score",
      );
      assert.ok(firstChunk.score >= 0, "Score should be non-negative");

      console.log(
        `✓ Found ${chatResponse.chunks.length} relevant chunks with scores`,
      );

      // Step 5: Test follow-up question with history
      console.log("Step 5: Testing conversation history...");
      const history = [
        { role: "user", content: TEST_QUERIES.SIMPLE },
        { role: "assistant", content: chatResponse.answer },
      ];

      const followUpResponse = await sendChatQuery(
        app,
        TEST_QUERIES.FOLLOW_UP,
        history,
      );

      assert.ok(followUpResponse.answer, "Should receive follow-up answer");
      assert.ok(
        followUpResponse.answer.length > 0,
        "Follow-up answer should not be empty",
      );

      console.log("✓ Conversation history maintained successfully");

      // Step 6: Clean up - delete file
      console.log("Step 6: Cleaning up...");
      const deleteResult = await deleteFile(app, fileId);

      assert.ok(deleteResult.chunksDeleted > 0, "Should have deleted chunks");
      assert.strictEqual(
        deleteResult.chunksDeleted,
        uploadResult.chunkCount,
        "Should delete all chunks",
      );

      console.log(
        `✓ Cleanup complete. Deleted file and ${deleteResult.chunksDeleted} chunks`,
      );

      // Verify file is gone
      const filesAfterDelete = await getAllFiles(app);
      const deletedFile = filesAfterDelete.find((f) => f.id === fileId);

      assert.strictEqual(
        deletedFile,
        undefined,
        "File should not appear in list after deletion",
      );

      console.log("✅ Full RAG workflow test completed successfully!");
    },
  );

  test(
    "RAG workflow with specific question",
    { timeout: TIMEOUTS.VERY_LONG },
    async () => {
      // Upload and process document
      const testFileBuffer = loadTestFile("test.pdf");
      const uploadResult = await uploadProcessAndStore(
        app,
        testFileBuffer,
        "test_specific.pdf",
        "application/pdf",
      );

      fileId = uploadResult.fileId;

      try {
        // Ask a more specific question
        const chatResponse = await sendChatQuery(app, TEST_QUERIES.SPECIFIC);

        // Verify response quality
        assert.ok(chatResponse.answer, "Should receive an answer");
        assert.ok(
          chatResponse.chunks.length > 0,
          "Should find relevant chunks",
        );

        // Verify chunks are ordered by relevance (descending score)
        for (let i = 0; i < chatResponse.chunks.length - 1; i++) {
          assert.ok(
            chatResponse.chunks[i].score >= chatResponse.chunks[i + 1].score,
            "Chunks should be ordered by descending relevance score",
          );
        }

        console.log("✅ Specific question test completed successfully!");
      } finally {
        // Cleanup
        await deleteFile(app, fileId);
      }
    },
  );
});

// Made with Bob
