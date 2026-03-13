/**
 * Test fixtures and constants for E2E tests
 */

/**
 * Sample test queries for RAG chat testing
 */
export const TEST_QUERIES = {
  SIMPLE: "What is this document about?",
  SPECIFIC: "What are the main topics covered?",
  FOLLOW_UP: "Can you explain that in simpler terms?",
  EMPTY: "",
  COMPLEX: "What are the key differences between the concepts discussed?",
};

/**
 * Sample conversation history for multi-turn chat testing
 */
export const SAMPLE_HISTORY = [
  {
    role: "user",
    content: "What is machine learning?",
  },
  {
    role: "assistant",
    content:
      "Machine learning is a subset of artificial intelligence that enables systems to learn and improve from experience without being explicitly programmed.",
  },
];

/**
 * Test file metadata
 */
export const TEST_FILES = {
  SMALL_PDF: {
    filename: "test.pdf",
    mimetype: "application/pdf",
    path: "data/test.pdf",
  },
  INVALID_TXT: {
    filename: "test.txt",
    mimetype: "text/plain",
    content: "This is a plain text file that should not be accepted.",
  },
};

/**
 * Expected response structures for validation
 */
export const EXPECTED_RESPONSES = {
  UPLOAD: {
    hasTaskId: true,
    hasFilename: true,
  },
  TASK_STATUS: {
    hasStatus: true,
    validStatuses: ["SUCCESS", "success", "completed", "PENDING", "pending"],
  },
  STORE: {
    hasFileId: true,
    hasChunkCount: true,
    hasMessage: true,
  },
  FILES_LIST: {
    hasFiles: true,
    hasCount: true,
  },
  CHUNKS_LIST: {
    hasChunks: true,
    hasTotal: true,
    hasFrom: true,
    hasSize: true,
  },
  CHAT: {
    hasAnswer: true,
    hasChunks: true,
  },
  MARKDOWN: {
    hasMarkdown: true,
  },
  DELETE: {
    hasMessage: true,
    hasFileId: true,
    hasChunksDeleted: true,
  },
};

/**
 * Test chunking options
 */
export const CHUNKING_OPTIONS = {
  HYBRID: {
    chunker: "hybrid",
    max_tokens: 512,
  },
  HIERARCHICAL: {
    chunker: "hierarchical",
    max_tokens: 512,
  },
  SMALL_CHUNKS: {
    chunker: "hybrid",
    max_tokens: 256,
  },
  LARGE_CHUNKS: {
    chunker: "hybrid",
    max_tokens: 1024,
  },
};

/**
 * Test timeouts (in milliseconds)
 */
export const TIMEOUTS = {
  SHORT: 5000, // 5 seconds
  MEDIUM: 30000, // 30 seconds
  LONG: 60000, // 60 seconds
  VERY_LONG: 180000, // 3 minutes
};

/**
 * Mock chunk data for testing
 */
export function createMockChunk(
  text: string,
  source: string,
  pageNumbers?: number[],
) {
  return {
    text,
    source,
    mimetype: "application/pdf",
    page_numbers: pageNumbers ?? [1],
    vector: new Array(1024).fill(0.1), // Mock embedding vector
  };
}

/**
 * Mock file metadata for testing
 */
export function createMockFile(name: string, source: string) {
  return {
    name,
    source,
    mimetype: "application/pdf",
  };
}

/**
 * Generate a unique test filename
 */
export function generateTestFilename(prefix = "test"): string {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000);
  return `${prefix}_${timestamp}_${random}.pdf`;
}

/**
 * Validation helpers
 */
export function validateUploadResponse(response: {
  task_id?: string;
  filename?: string;
}): boolean {
  return Boolean(response.task_id && response.filename);
}

export function validateTaskStatusResponse(response: {
  task_status?: string;
}): boolean {
  return Boolean(
    response.task_status &&
    EXPECTED_RESPONSES.TASK_STATUS.validStatuses.includes(response.task_status),
  );
}

export function validateStoreResponse(response: {
  fileId?: string;
  chunkCount?: number;
  message?: string;
}): boolean {
  return Boolean(
    response.fileId &&
    typeof response.chunkCount === "number" &&
    response.chunkCount > 0 &&
    response.message,
  );
}

export function validateChatResponse(response: {
  answer?: string;
  chunks?: unknown[];
}): boolean {
  return Boolean(
    response.answer &&
    Array.isArray(response.chunks) &&
    response.chunks.length > 0,
  );
}

export function validateChunk(chunk: {
  text?: string;
  source?: string;
  score?: number;
}): boolean {
  return Boolean(
    chunk.text &&
    chunk.source &&
    typeof chunk.score === "number" &&
    chunk.score >= 0,
  );
}

/**
 * Error messages for common test failures
 */
export const ERROR_MESSAGES = {
  NO_FILE_UPLOADED: "No file uploaded",
  INVALID_FILE_ID: "Valid file ID is required",
  QUERY_REQUIRED: "Query is required and must be a string",
  TASK_TIMEOUT: "Task did not complete within expected time",
  TASK_FAILED: "Task processing failed",
  NO_CHUNKS_FOUND: "No chunks found for file",
  NO_FILES_FOUND: "No files found in database",
  VECTOR_SEARCH_FAILED: "Vector search failed",
  OLLAMA_TIMEOUT: "Ollama request timed out",
};

// Made with Bob
