import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import request from "supertest";
import { Express } from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Helper function to create a File object from a buffer
 */
export function createFileFromBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
): File {
  const uint8Array = new Uint8Array(buffer);
  const blob = new Blob([uint8Array], { type: mimeType });
  return new File([blob], fileName, { type: mimeType });
}

/**
 * Load a test file from the data directory
 */
export function loadTestFile(filename: string): Buffer {
  const filePath = join(__dirname, "../../data", filename);
  return readFileSync(filePath);
}

/**
 * Poll task status until completion or timeout
 */
export async function waitForTaskCompletion(
  app: Express,
  taskId: string,
  maxAttempts = 30,
  delayMs = 2000,
): Promise<{ status: string; [key: string]: unknown }> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await request(app).get(`/api/task/${taskId}/status`);

    if (response.status !== 200) {
      throw new Error(
        `Task status check failed: ${response.status} ${response.text}`,
      );
    }

    const status = response.body.task_status as string;

    if (
      status === "SUCCESS" ||
      status === "success" ||
      status === "completed"
    ) {
      return response.body as { status: string; [key: string]: unknown };
    } else if (status === "FAILURE" || status === "failed") {
      throw new Error(`Task failed: ${JSON.stringify(response.body)}`);
    }

    // Wait before next poll
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  throw new Error(
    `Task did not complete within ${String(maxAttempts)} attempts (${String(maxAttempts * delayMs)}ms)`,
  );
}

/**
 * Upload a file and wait for processing to complete
 */
export async function uploadAndWaitForFile(
  app: Express,
  fileBuffer: Buffer,
  filename: string,
  endpoint = "/api/files",
): Promise<{ taskId: string; fileId?: string }> {
  // Upload file
  const uploadRes = await request(app)
    .post(endpoint)
    .attach("file", fileBuffer, filename)
    .expect(200);

  const taskId = uploadRes.body.task_id as string;

  // Wait for task completion
  await waitForTaskCompletion(app, taskId);

  return { taskId };
}

/**
 * Upload file, wait for completion, and store chunks
 */
export async function uploadProcessAndStore(
  app: Express,
  fileBuffer: Buffer,
  filename: string,
  mimetype = "application/pdf",
): Promise<{ taskId: string; fileId: string; chunkCount: number }> {
  // Upload and wait for processing
  const { taskId } = await uploadAndWaitForFile(app, fileBuffer, filename);

  // Store chunks
  const storeRes = await request(app)
    .post(`/api/task/${taskId}/store`)
    .send({ filename, mimetype })
    .expect(200);

  return {
    taskId,
    fileId: storeRes.body.fileId as string,
    chunkCount: storeRes.body.chunkCount as number,
  };
}

/**
 * Delete a file and verify deletion
 */
export async function deleteFile(
  app: Express,
  fileId: string,
): Promise<{ chunksDeleted: number }> {
  const response = await request(app)
    .delete(`/api/files/${fileId}`)
    .expect(200);

  return {
    chunksDeleted: response.body.chunksDeleted as number,
  };
}

/**
 * Get all files
 */
export async function getAllFiles(
  app: Express,
): Promise<Array<{ id: string; [key: string]: unknown }>> {
  const response = await request(app).get("/api/files").expect(200);

  return response.body.files as Array<{ id: string; [key: string]: unknown }>;
}

/**
 * Get chunks for a file with pagination
 */
export async function getFileChunks(
  app: Express,
  fileId: string,
  from = 0,
  size = 10,
): Promise<{
  chunks: Array<{ id: string; [key: string]: unknown }>;
  total: number;
}> {
  const response = await request(app)
    .get(`/api/files/${fileId}/chunks`)
    .query({ from, size })
    .expect(200);

  return {
    chunks: response.body.chunks as Array<{
      id: string;
      [key: string]: unknown;
    }>,
    total: response.body.total as number,
  };
}

/**
 * Send a chat query
 */
export async function sendChatQuery(
  app: Express,
  query: string,
  history?: Array<{ role: string; content: string }>,
): Promise<{
  answer: string;
  chunks: Array<{
    text: string;
    score: number;
    source: string;
    page_numbers?: number[];
  }>;
}> {
  const response = await request(app)
    .post("/api/chat")
    .send({ query, history })
    .expect(200);

  return {
    answer: response.body.answer as string,
    chunks: response.body.chunks as Array<{
      text: string;
      score: number;
      source: string;
      page_numbers?: number[];
    }>,
  };
}

/**
 * Parse file to markdown
 */
export async function parseToMarkdown(
  app: Express,
  fileBuffer: Buffer,
  filename: string,
): Promise<{ markdown: string; taskId: string }> {
  // Upload for markdown parsing
  const uploadRes = await request(app)
    .post("/api/parse/markdown")
    .attach("file", fileBuffer, filename)
    .expect(200);

  const taskId = uploadRes.body.task_id as string;

  // Wait for completion
  await waitForTaskCompletion(app, taskId);

  // Get result
  const resultRes = await request(app)
    .get(`/api/task/${taskId}/result`)
    .expect(200);

  return {
    markdown: resultRes.body.markdown as string,
    taskId,
  };
}

/**
 * Parse file to chunks
 */
export async function parseToChunks(
  app: Express,
  fileBuffer: Buffer,
  filename: string,
  chunkerType: "hybrid" | "hierarchical" = "hybrid",
): Promise<{
  chunks: Array<{ text: string; [key: string]: unknown }>;
  taskId: string;
}> {
  // Upload for chunking
  const uploadRes = await request(app)
    .post("/api/parse/chunks")
    .attach("file", fileBuffer, filename)
    .field("chunkingOptions", JSON.stringify({ chunker: chunkerType }))
    .expect(200);

  const taskId = uploadRes.body.task_id as string;

  // Wait for completion
  await waitForTaskCompletion(app, taskId);

  // Get result
  const resultRes = await request(app)
    .get(`/api/task/${taskId}/result`)
    .expect(200);

  return {
    chunks: resultRes.body.chunks as Array<{
      text: string;
      [key: string]: unknown;
    }>,
    taskId,
  };
}

/**
 * Wait for a condition to be true
 */
export async function waitForCondition(
  condition: () => Promise<boolean>,
  timeout = 10000,
  interval = 500,
): Promise<void> {
  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    if (await condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }

  throw new Error(`Condition not met within ${String(timeout)}ms`);
}

/**
 * Assert that a value is defined (not null or undefined)
 */
export function assertDefined<T>(
  value: T | null | undefined,
  message?: string,
): asserts value is T {
  if (value === null || value === undefined) {
    throw new Error(message ?? "Value is null or undefined");
  }
}

/**
 * Assert that an array is not empty
 */
export function assertNotEmpty<T>(
  array: T[],
  message?: string,
): asserts array is [T, ...T[]] {
  if (array.length === 0) {
    throw new Error(message ?? "Array is empty");
  }
}

// Made with Bob
