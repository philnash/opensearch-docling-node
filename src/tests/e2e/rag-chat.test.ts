/**
 * RAG Chat E2E Tests
 *
 * Tests for the RAG chat functionality including question answering,
 * conversation history, and source attribution
 */

import { describe, test, before, after } from "node:test";
import assert from "node:assert";
import request from "supertest";
import { app, initializeModels, closeServer } from "../../index.ts";
import { setupTestDatabase, cleanupTestDatabase } from "../setup.ts";

// Use unique index names for this test suite to avoid race conditions
const TEST_FILES_INDEX = "files_test_chat";
const TEST_CHUNKS_INDEX = "chunks_test_chat";
import {
  loadTestFile,
  uploadProcessAndStore,
  sendChatQuery,
  deleteFile,
} from "../helpers.ts";
import { TEST_QUERIES, SAMPLE_HISTORY, TIMEOUTS } from "../fixtures.ts";
import { File as FileModel } from "../../models/file.ts";
import { Chunk as ChunkModel } from "../../models/chunk.ts";

describe("RAG Chat E2E Tests", { timeout: TIMEOUTS.VERY_LONG }, () => {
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

    // Upload a test document for all chat tests
    const testFileBuffer = loadTestFile("test.pdf");
    const result = await uploadProcessAndStore(
      app,
      testFileBuffer,
      "test_chat.pdf",
      "application/pdf",
    );
    fileId = result.fileId;
  });

  after(async () => {
    // Cleanup
    if (fileId) {
      await deleteFile(app, fileId);
    }
    await cleanupTestDatabase(TEST_FILES_INDEX, TEST_CHUNKS_INDEX);
    FileModel.indexName = originalFileIndex;
    ChunkModel.indexName = originalChunkIndex;
    await closeServer();
  });

  describe("Happy Path - Question Answering", () => {
    test(
      "Should answer basic question based on document",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        assert.ok(response.answer, "Should return an answer");
        assert.ok(response.answer.length > 0, "Answer should not be empty");
        assert.ok(Array.isArray(response.chunks), "Should return chunks array");
        assert.ok(response.chunks.length > 0, "Should have at least one chunk");
      },
    );

    test(
      "Should maintain conversation context with history",
      { timeout: TIMEOUTS.LONG },
      async () => {
        // First question
        const firstResponse = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        // Follow-up question with history
        const history = [
          { role: "user", content: TEST_QUERIES.SIMPLE },
          { role: "assistant", content: firstResponse.answer },
        ];

        const secondResponse = await sendChatQuery(
          app,
          TEST_QUERIES.FOLLOW_UP,
          history,
        );

        assert.ok(secondResponse.answer, "Should return follow-up answer");
        assert.ok(
          secondResponse.answer.length > 0,
          "Follow-up answer should not be empty",
        );
      },
    );

    test(
      "Should handle specific questions",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SPECIFIC);

        assert.ok(response.answer, "Should return an answer");
        assert.ok(response.chunks.length > 0, "Should find relevant chunks");
      },
    );
  });

  describe("Relevance Scoring", () => {
    test(
      "Should order chunks by descending relevance score",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        assert.ok(response.chunks.length > 0, "Should have chunks");

        // Verify chunks are ordered by descending score
        for (let i = 0; i < response.chunks.length - 1; i++) {
          assert.ok(
            response.chunks[i].score >= response.chunks[i + 1].score,
            `Chunk ${i} score (${response.chunks[i].score}) should be >= chunk ${i + 1} score (${response.chunks[i + 1].score})`,
          );
        }
      },
    );

    test(
      "Should have valid relevance scores",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        for (const chunk of response.chunks) {
          assert.strictEqual(
            typeof chunk.score,
            "number",
            "Score should be a number",
          );
          assert.ok(chunk.score >= 0, "Score should be non-negative");
        }
      },
    );
  });

  describe("Source Attribution", () => {
    test(
      "Should include source filename in chunks",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        for (const chunk of response.chunks) {
          assert.ok(chunk.source, "Chunk should have source");
          assert.strictEqual(
            typeof chunk.source,
            "string",
            "Source should be a string",
          );
        }
      },
    );

    test(
      "Should include page numbers when available",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        // At least some chunks should have page numbers
        const chunksWithPages = response.chunks.filter(
          (chunk) => chunk.page_numbers && chunk.page_numbers.length > 0,
        );

        // Note: This might not always be true depending on the document
        // but for a PDF, we expect page numbers
        assert.ok(
          chunksWithPages.length > 0,
          "At least some chunks should have page numbers",
        );
      },
    );

    test(
      "Should have text content in all chunks",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        for (const chunk of response.chunks) {
          assert.ok(chunk.text, "Chunk should have text");
          assert.ok(chunk.text.length > 0, "Chunk text should not be empty");
        }
      },
    );
  });

  describe("Error Scenarios", () => {
    test("Should reject empty query", async () => {
      const response = await request(app)
        .post("/api/chat")
        .send({ query: "" })
        .expect(400);

      assert.ok(response.body.error, "Should return error message");
    });

    test("Should reject missing query", async () => {
      const response = await request(app)
        .post("/api/chat")
        .send({})
        .expect(400);

      assert.ok(response.body.error, "Should return error message");
    });

    test("Should handle query with no matching documents", async () => {
      // Delete the test file temporarily
      await deleteFile(app, fileId);

      const response = await request(app)
        .post("/api/chat")
        .send({ query: "What is quantum computing?" })
        .expect(200);

      // Should still return a response, but chunks might be empty
      assert.ok(response.body.answer, "Should return an answer");

      // Re-upload for other tests
      const testFileBuffer = loadTestFile("test.pdf");
      const result = await uploadProcessAndStore(
        app,
        testFileBuffer,
        "test_chat.pdf",
        "application/pdf",
      );
      fileId = result.fileId;
    });

    test(
      "Should handle conversation with invalid history format",
      { timeout: TIMEOUTS.LONG },
      async () => {
        // Send with invalid history (should still work, just ignore bad history)
        const response = await request(app)
          .post("/api/chat")
          .send({
            query: TEST_QUERIES.SIMPLE,
            history: "invalid",
          })
          .expect(200);

        assert.ok(response.body.answer, "Should still return an answer");
      },
    );
  });

  describe("Multi-turn Conversations", () => {
    test(
      "Should handle 3-turn conversation",
      { timeout: TIMEOUTS.VERY_LONG },
      async () => {
        // Turn 1
        const response1 = await sendChatQuery(app, TEST_QUERIES.SIMPLE);
        assert.ok(response1.answer, "Turn 1 should return answer");

        // Turn 2
        const history1 = [
          { role: "user", content: TEST_QUERIES.SIMPLE },
          { role: "assistant", content: response1.answer },
        ];
        const response2 = await sendChatQuery(
          app,
          TEST_QUERIES.FOLLOW_UP,
          history1,
        );
        assert.ok(response2.answer, "Turn 2 should return answer");

        // Turn 3
        const history2 = [
          ...history1,
          { role: "user", content: TEST_QUERIES.FOLLOW_UP },
          { role: "assistant", content: response2.answer },
        ];
        const response3 = await sendChatQuery(
          app,
          "Can you summarize?",
          history2,
        );
        assert.ok(response3.answer, "Turn 3 should return answer");
      },
    );

    test(
      "Should use provided history correctly",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(
          app,
          "What did we just discuss?",
          SAMPLE_HISTORY,
        );

        assert.ok(response.answer, "Should return an answer");
        // The answer might reference the history context
      },
    );
  });

  describe("Response Quality", () => {
    test(
      "Should return multiple relevant chunks",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SPECIFIC);

        // Should return multiple chunks for better context
        assert.ok(
          response.chunks.length >= 1,
          "Should return at least 1 chunk",
        );
        assert.ok(
          response.chunks.length <= 5,
          "Should not return more than 5 chunks (default limit)",
        );
      },
    );

    test(
      "Should have non-empty answer",
      { timeout: TIMEOUTS.LONG },
      async () => {
        const response = await sendChatQuery(app, TEST_QUERIES.SIMPLE);

        assert.ok(response.answer.length > 10, "Answer should be substantial");
      },
    );
  });
});

// Made with Bob
