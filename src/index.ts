import express, { Request, Response } from "express";
import cors from "cors";
import multer from "multer";
import ollama from "ollama";
import pino from "pino";
import { pinoHttp } from "pino-http";
import { port } from "./config.ts";
import { docling } from "./docling.ts";
import { embed } from "./ollama.ts";
import { File as FileModel } from "./models/file.ts";
import { Chunk as ChunkModel } from "./models/chunk.ts";
import {
  createFileFromBuffer,
  handleError,
  validateFileUpload,
  validateStringParam,
  extractMarkdownContent,
  parseOptions,
  parseChunkingOptions,
} from "./helpers.ts";

// Initialize Express app
const app = express();

// Detect test environment
const isTestEnv =
  process.env.NODE_ENV === "test" ||
  process.argv.some((arg) => arg.includes("node:test"));

// Configure pino logger
const logger = pino({
  level: isTestEnv ? "silent" : (process.env.LOG_LEVEL ?? "info"),
});

// Configure pino-http middleware
const httpLogger = pinoHttp({
  logger,
});

// Configure middleware
app.use(cors());
app.use(express.json());
app.use(express.static("public"));
app.use(httpLogger);

// Configure multer for file uploads (store in memory as buffers)
const upload = multer({ storage: multer.memoryStorage() });

// Initialize models on startup
let fileModel: FileModel;
let chunkModel: ChunkModel;

async function initializeModels() {
  try {
    fileModel = await FileModel.init();
    chunkModel = await ChunkModel.init();
    logger.info("Models initialized successfully");
  } catch (error) {
    logger.error({ err: error }, "Failed to initialize models");
    throw error;
  }
}

// API Routes

/**
 * GET /api/health - Health check endpoint
 */
app.get("/api/health", (req: Request, res: Response) => {
  try {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch (error) {
    req.log.error({ err: error }, "Health check error");
    res.status(500).json({ error: "Health check failed" });
  }
});

/**
 * POST /api/parse/markdown - Upload PDF, parse with docling, return markdown
 */
app.post(
  "/api/parse/markdown",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      if (!validateFileUpload(req, res)) return;

      req.log.info(
        { filename: req.file.originalname, mimetype: req.file.mimetype },
        "Starting markdown parsing",
      );

      const file = createFileFromBuffer(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype,
      );

      // Parse options from request body
      const options = parseOptions(req);

      // Merge with required output format
      const convertOptions = {
        ...options,
        to: "markdown",
      };

      req.log.info(
        { filename: req.file.originalname, options: convertOptions },
        "Converting file with options",
      );

      // Start async conversion and return task_id immediately
      const taskResponse = await docling.convertFileAsync(file, convertOptions);

      req.log.info(
        { filename: req.file.originalname, taskId: taskResponse.task_id },
        "Conversion task started",
      );

      res.json({
        task_id: taskResponse.task_id,
        filename: req.file.originalname,
      });
    } catch (error) {
      handleError(req, res, error, "Failed to parse file");
    }
  },
);

/**
 * GET /api/task/:taskId/status - Poll task status
 */
app.get("/api/task/:taskId/status", async (req, res) => {
  try {
    const { taskId } = req.params;
    const status = await docling.pollTaskStatus(taskId, 30); // Long poll for 30 seconds

    res.json(status);
  } catch (error) {
    handleError(req, res, error, "Failed to get task status");
  }
});

/**
 * GET /api/task/:taskId/result - Get task result
 */
app.get("/api/task/:taskId/result", async (req, res) => {
  try {
    const { taskId } = req.params;
    const result = await docling.getTaskResult(taskId);

    // Type guard to check if it's a ConversionResponse
    if ("document" in result) {
      // Check if conversion failed
      if (result.status === "failure") {
        const errorMessages =
          result.errors?.map((e) => e.error_message).join("; ") ??
          "Unknown error";
        return res.status(500).json({
          error: `Conversion failed: ${errorMessages}`,
          status: result.status,
          errors: result.errors,
          processing_time: result.processing_time,
        });
      }

      // Partial success or success
      const markdownContent = extractMarkdownContent(result.document);

      res.json({
        markdown: markdownContent,
        document: result.document,
        status: result.status,
        errors: result.errors,
        processing_time: result.processing_time,
      });
    } else {
      // It's a ChunkingResponse - return chunks
      res.json({
        chunks: result.chunks,
        count: result.chunks.length,
        documents: result.documents,
        processing_time: result.processing_time,
      });
    }
  } catch (error) {
    handleError(req, res, error, "Failed to get task result");
  }
});

/**
 * POST /api/task/:taskId/store - Store chunks from completed task in OpenSearch
 */
app.post("/api/task/:taskId/store", async (req, res) => {
  try {
    const { taskId } = req.params;
    const { filename, mimetype } = req.body;

    if (!filename || !mimetype) {
      return res.status(400).json({
        error: "Missing required fields: filename and mimetype",
      });
    }

    req.log.info({ taskId, filename }, "Storing chunks from completed task");

    // Get the task result (chunks)
    const result = await docling.getTaskResult(taskId);

    // Verify it's a ChunkingResponse
    if (!("chunks" in result)) {
      return res.status(400).json({
        error: "Task result does not contain chunks",
      });
    }

    req.log.info(
      {
        filename,
        chunkCount: result.chunks.length,
      },
      "Chunks retrieved, storing in OpenSearch",
    );

    // Store file metadata in OpenSearch
    const fileDoc = await fileModel.add({
      name: filename,
      source: filename,
      mimetype,
    });

    const fileId = fileDoc.body._id;

    req.log.info({ fileId, filename }, "File metadata stored");

    // Process each chunk: generate embedding and store
    interface ChunkData {
      text?: string;
      page_numbers?: number[];
      [key: string]: unknown;
    }

    const chunkPromises = result.chunks.map(async (chunk: unknown) => {
      const chunkData = chunk as ChunkData;
      const chunkText =
        typeof chunk === "string" ? chunk : (chunkData.text ?? "");
      const vector = await embed(chunkText);

      return await chunkModel.add({
        text: chunkText,
        source: filename,
        mimetype,
        file: fileId,
        page_numbers: chunkData.page_numbers,
        vector,
      });
    });

    await Promise.all(chunkPromises);

    req.log.info(
      {
        fileId,
        chunkCount: result.chunks.length,
        filename,
      },
      "File processed and stored successfully",
    );

    res.json({
      fileId,
      chunkCount: result.chunks.length,
      filename,
      message: "File processed and stored successfully",
    });
  } catch (error) {
    handleError(req, res, error, "Failed to store chunks");
  }
});

/**
 * POST /api/parse/chunks - Upload PDF, parse with docling, return chunks
 */
app.post(
  "/api/parse/chunks",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      if (!validateFileUpload(req, res)) return;

      req.log.info(
        { filename: req.file.originalname, mimetype: req.file.mimetype },
        "Starting file chunking",
      );

      const file = createFileFromBuffer(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype,
      );

      // Parse options from request body
      const options = parseOptions(req);
      const chunkingOptions = parseChunkingOptions(req);

      // Merge with required output format
      const convertOptions = {
        ...options,
        to: "markdown",
      };

      // Determine which chunking method to use
      const chunkerType = chunkingOptions.chunker || "hybrid";

      req.log.info(
        {
          filename: req.file.originalname,
          chunkerType,
          convertOptions,
          chunkingOptions,
        },
        "Chunking file with options",
      );

      // Start async chunking and return task_id immediately
      const taskResponse =
        chunkerType === "hierarchical"
          ? await docling.chunkHierarchicalFileAsync(
              file,
              convertOptions,
              chunkingOptions,
            )
          : await docling.chunkHybridFileAsync(
              file,
              convertOptions,
              chunkingOptions,
            );

      req.log.info(
        {
          filename: req.file.originalname,
          taskId: taskResponse.task_id,
          chunkerType,
        },
        "Chunking task started",
      );

      res.json({
        task_id: taskResponse.task_id,
        filename: req.file.originalname,
        chunker_type: chunkerType,
      });
    } catch (error) {
      handleError(req, res, error, "Failed to chunk file");
    }
  },
);

/**
 * POST /api/files - Upload PDF, parse, chunk, embed, and store in OpenSearch
 */
app.post(
  "/api/files",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      if (!validateFileUpload(req, res)) return;

      req.log.info(
        {
          filename: req.file.originalname,
          mimetype: req.file.mimetype,
        },
        "Starting file processing and storage",
      );

      const file = createFileFromBuffer(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype,
      );

      // Parse options from request body
      const options = parseOptions(req);
      const chunkingOptions = parseChunkingOptions(req);

      // Merge with required output format
      const convertOptions = {
        ...options,
        to: "markdown",
      };

      // Determine which chunking method to use
      const chunkerType = chunkingOptions.chunker || "hybrid";

      req.log.info(
        {
          filename: req.file.originalname,
          chunkerType,
          convertOptions,
          chunkingOptions,
        },
        "Processing file with options",
      );

      // Submit async chunking task
      const taskResponse =
        chunkerType === "hierarchical"
          ? await docling.chunkHierarchicalFileAsync(
              file,
              convertOptions,
              chunkingOptions,
            )
          : await docling.chunkHybridFileAsync(
              file,
              convertOptions,
              chunkingOptions,
            );

      req.log.info(
        {
          filename: req.file.originalname,
          taskId: taskResponse.task_id,
          chunkerType,
        },
        "File storage task submitted",
      );

      // Return task_id immediately for client-side polling
      res.json({
        task_id: taskResponse.task_id,
        filename: req.file.originalname,
        chunker_type: chunkerType,
      });
    } catch (error) {
      handleError(req, res, error, "Failed to process and store file");
    }
  },
);

/**
 * GET /api/files - List all files from OpenSearch
 */
app.get("/api/files", async (req: Request, res: Response) => {
  try {
    req.log.info("Fetching file list");
    const result = await fileModel.find("*", "*", 0, 1000);

    interface OpenSearchHit {
      _id: string;
      _source: Record<string, unknown>;
    }

    const formattedFiles = result.hits.map((hit: unknown) => {
      const searchHit = hit as OpenSearchHit;
      return {
        id: searchHit._id,
        ...searchHit._source,
      };
    });

    req.log.info(
      { count: formattedFiles.length },
      "File list retrieved successfully",
    );

    res.json({
      files: formattedFiles,
      count: formattedFiles.length,
    });
  } catch (error) {
    handleError(req, res, error, "Failed to list files");
  }
});
/**
 * DELETE /api/files/ - Handle missing file ID (catch-all for trailing slash)
 */
app.delete("/api/files/", async (req: Request, res: Response) => {
  req.log.warn("DELETE request to /api/files/ without file ID");
  res.status(404).json({
    error: "File ID is required",
    message: "Please provide a valid file ID in the URL",
  });
});

/**
 * DELETE /api/files/:id - Delete file and all its chunks
 */
app.delete("/api/files/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Check if ID parameter is missing or empty
    if (
      !id ||
      (typeof id === "string" && id.trim() === "") ||
      Array.isArray(id)
    ) {
      req.log.warn("Missing or invalid file ID parameter for deletion");
      res.status(404).json({
        error: "File ID is required",
        message: "Please provide a valid file ID",
      });
      return;
    }

    if (!validateStringParam(req, res, "file ID", id)) return;

    req.log.info({ fileId: id }, "Starting file deletion");

    interface OpenSearchHit {
      _id: string;
    }

    // Delete all chunks associated with this file
    const result = await chunkModel.find("file", id, 0, 10000);
    const deleteChunkPromises = result.hits.map((chunk: unknown) => {
      const searchHit = chunk as OpenSearchHit;
      return chunkModel.delete(searchHit._id);
    });
    await Promise.all(deleteChunkPromises);

    req.log.info(
      { fileId: id, chunksDeleted: result.hits.length },
      "Chunks deleted",
    );

    // Delete the file
    await fileModel.delete(id);

    req.log.info(
      { fileId: id, chunksDeleted: result.hits.length },
      "File and chunks deleted successfully",
    );

    res.json({
      message: "File and associated chunks deleted successfully",
      fileId: id,
      chunksDeleted: result.hits.length,
    });
  } catch (error) {
    handleError(req, res, error, "Failed to delete file");
  }
});

/**
 * GET /api/files/:id/chunks - Get all chunks for a specific file with pagination
 * Query params: from (default: 0), size (default: 10)
 */
app.get("/api/files/:id/chunks", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    let from = parseInt(req.query.from as string) || 0;
    let size = parseInt(req.query.size as string) || 10;

    if (!id || Array.isArray(id)) {
      req.log.warn({ id }, "Invalid file ID provided for chunks retrieval");
      res.status(400).json({ error: "Valid file ID is required" });
      return;
    }

    // Validate and normalize pagination parameters
    // Coerce negative from to 0, reject invalid size
    if (from < 0) {
      req.log.warn({ from }, "Negative from parameter, coercing to 0");
      from = 0;
    }
    if (size <= 0) {
      req.log.warn({ size }, "Invalid size parameter");
      res.status(400).json({
        error: "Invalid pagination parameters",
        message: "size must be > 0",
      });
      return;
    }

    req.log.info({ fileId: id, from, size }, "Fetching chunks for file");

    interface OpenSearchHit {
      _id: string;
      _source: Record<string, unknown>;
    }

    // Get chunks associated with this file with pagination
    // Wrap in try-catch to handle OpenSearch pagination errors gracefully
    let response;
    try {
      response = await chunkModel.find("file", id, from, size);
    } catch (opensearchError) {
      // Handle OpenSearch errors for out-of-range pagination
      req.log.warn(
        { fileId: id, from, size, error: opensearchError },
        "OpenSearch pagination error, returning empty results",
      );

      // Return empty results for out-of-range queries
      res.json({
        chunks: [],
        count: 0,
        total: 0,
        from,
        size,
      });
      return;
    }

    const formattedChunks = response.hits.map((hit: unknown) => {
      const searchHit = hit as OpenSearchHit;
      return {
        id: searchHit._id,
        ...searchHit._source,
      };
    });

    req.log.info(
      { fileId: id, chunkCount: formattedChunks.length, total: response.total },
      "Chunks retrieved successfully",
    );

    res.json({
      chunks: formattedChunks,
      count: formattedChunks.length,
      total: response.total,
      from,
      size,
    });
  } catch (error) {
    req.log.error({ err: error }, "Chunks retrieval error");
    res.status(500).json({
      error: "Failed to retrieve chunks",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

/**
 * POST /api/chat - RAG chat endpoint
 */
app.post("/api/chat", async (req: Request, res: Response) => {
  try {
    req.log.info("Starting chat request");

    interface ChatMessage {
      role: string;
      content: string;
    }

    interface ChatRequest {
      query: string;
      history?: ChatMessage[];
    }

    const body = req.body as ChatRequest;
    let { query, history = [] } = body;

    req.log.info({ query }, "Query received");

    if (!query || typeof query !== "string") {
      req.log.warn("Invalid query - missing or not a string");
      res.status(400).json({ error: "Query is required and must be a string" });
      return;
    }

    // Validate history is an array, default to empty array if invalid
    if (!Array.isArray(history)) {
      req.log.warn(
        { history },
        "Invalid history format - must be an array, defaulting to empty array",
      );
      history = [];
    }

    // Use vector search to find semantically similar chunks (top 5)
    req.log.info("Starting vector search");
    let searchResults;
    try {
      searchResults = await chunkModel.vectorSearch(query, {
        size: 5,
      });
      req.log.info("Vector search completed successfully");
    } catch (searchError) {
      req.log.error({ err: searchError }, "Vector search failed");
      throw new Error(
        `Vector search failed: ${searchError instanceof Error ? searchError.message : "Unknown error"}`,
        { cause: searchError },
      );
    }

    interface SearchHit {
      _source: {
        text: string;
        source: string;
        page_numbers?: number[];
      };
      _score: number;
    }

    interface SearchResponse {
      hits: {
        hits: SearchHit[];
      };
    }

    const results = searchResults as unknown as SearchResponse;

    // Extract chunks from search results
    const chunks = results.hits.hits.map((hit) => ({
      text: hit._source.text,
      score: hit._score,
      source: hit._source.source,
      page_numbers: hit._source.page_numbers,
    }));

    req.log.info({ chunkCount: chunks.length }, "Found relevant chunks");

    // Build context from chunks
    const context = chunks.map((chunk) => chunk.text).join("\n\n");

    // Create prompt
    const prompt = `You are a helpful assistant. Use the following context to answer the question. Do not specifically mention the context, but do not answer if the information is not contained.

Context:
${context}

Question: ${query}`;

    req.log.info({ model: "granite4:3b" }, "Calling Ollama");

    interface OllamaChatResponse {
      message: {
        role: string;
        content: string;
      };
      model: string;
      created_at: Date;
      done: boolean;
    }

    let chatResponse: OllamaChatResponse;
    try {
      // Set a timeout for the Ollama call (60 seconds)
      const ollamaPromise = ollama.chat({
        model: "granite4:3b",
        messages: [
          ...history,
          {
            role: "user",
            content: prompt,
          },
        ],
        stream: false,
        think: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new Error("Ollama request timed out after 60 seconds"));
        }, 60000);
      });

      chatResponse = (await Promise.race([
        ollamaPromise,
        timeoutPromise,
      ])) as OllamaChatResponse;
      req.log.info("Ollama response received successfully");
    } catch (ollamaError) {
      req.log.error({ err: ollamaError }, "Ollama call failed");
      throw new Error(
        `Ollama chat failed: ${ollamaError instanceof Error ? ollamaError.message : "Unknown error"}`,
        { cause: ollamaError },
      );
    }

    req.log.info("Sending response to client");
    res.json({
      answer: chatResponse.message.content,
      chunks: chunks,
    });
  } catch (error) {
    req.log.error(
      { err: error, stack: error instanceof Error ? error.stack : undefined },
      "Error in chat endpoint",
    );
    res.status(500).json({
      error: "Failed to process chat request",
      message: error instanceof Error ? error.message : "Unknown error",
      details: error instanceof Error ? error.stack : undefined,
    });
  }
});

// Error handling middleware
app.use((err: Error, req: Request, res: Response) => {
  req.log.error({ err }, "Unhandled error");
  res.status(500).json({
    error: "Internal server error",
    message: err.message,
  });
});

// Server instance for testing
let server: ReturnType<typeof app.listen> | null = null;

// Server startup
async function startServer() {
  try {
    // Initialize models first
    await initializeModels();

    // Start the server
    server = app.listen(port, () => {
      logger.info(`Server is running on http://localhost:${String(port)}`);
      logger.info("Available endpoints:");
      logger.info("  GET    /api/health           - Health check");
      logger.info("  POST   /api/parse/markdown   - Parse PDF to markdown");
      logger.info("  POST   /api/parse/chunks     - Parse PDF to chunks");
      logger.info("  POST   /api/files            - Upload and process file");
      logger.info("  GET    /api/files            - List all files");
      logger.info("  GET    /api/files/:id/chunks - Get chunks for a file");
      logger.info("  DELETE /api/files/:id        - Delete file and chunks");
      logger.info("  POST   /api/chat             - RAG chat endpoint");
    });
    return server;
  } catch (error) {
    logger.error({ err: error }, "Failed to start server");
    process.exit(1);
  }
}

// Close server for testing
async function closeServer() {
  if (server) {
    return new Promise<void>((resolve, reject) => {
      server!.close((err) => {
        if (err) {
          logger.error({ err }, "Error closing server");
          reject(err);
        } else {
          logger.info("Server closed successfully");
          server = null;
          resolve();
        }
      });
    });
  }
}

// Export app and initialization for testing
export { app, initializeModels, closeServer };

// Start the server only if this is the main module
if (import.meta.url === `file://${process.argv[1]}`) {
  void startServer();
}

// Made with Bob
