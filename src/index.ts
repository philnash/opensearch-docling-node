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

// Initialize Express app
const app = express();

// Configure pino logger
const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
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
      if (!req.file) {
        req.log.warn("No file uploaded in markdown parse request");
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      req.log.info(
        { filename: req.file.originalname, mimetype: req.file.mimetype },
        "Starting markdown parsing",
      );

      // Create a File object from the buffer
      const uint8Array = new Uint8Array(req.file.buffer);
      const blob = new Blob([uint8Array], { type: req.file.mimetype });
      const file = new File([blob], req.file.originalname, {
        type: req.file.mimetype,
      });

      // Convert file to markdown using docling
      const result = await docling.convertFile(file, {
        to: "markdown",
      });

      // Extract the markdown content from the document response
      const markdownContent =
        typeof result.document === "object" &&
        result.document !== null &&
        "md_content" in result.document
          ? (result.document as { md_content?: string }).md_content
          : "";

      req.log.info(
        { filename: req.file.originalname },
        "Markdown parsing completed successfully",
      );

      res.json({
        markdown: markdownContent ?? "",
        filename: req.file.originalname,
      });
    } catch (error) {
      req.log.error({ err: error }, "Markdown parsing error");
      res.status(500).json({
        error: "Failed to parse file",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  },
);

/**
 * POST /api/parse/chunks - Upload PDF, parse with docling, return chunks
 */
app.post(
  "/api/parse/chunks",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        req.log.warn("No file uploaded in chunks parse request");
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      req.log.info(
        { filename: req.file.originalname, mimetype: req.file.mimetype },
        "Starting file chunking",
      );

      // Create a File object from the buffer
      const uint8Array = new Uint8Array(req.file.buffer);
      const blob = new Blob([uint8Array], { type: req.file.mimetype });
      const file = new File([blob], req.file.originalname, {
        type: req.file.mimetype,
      });

      // Chunk file using docling
      const result = await docling.chunkHybridFile(file, {
        to: "markdown",
      });

      req.log.info(
        { filename: req.file.originalname, chunkCount: result.chunks.length },
        "File chunking completed successfully",
      );

      res.json({
        chunks: result.chunks,
        count: result.chunks.length,
        filename: req.file.originalname,
      });
    } catch (error) {
      req.log.error({ err: error }, "Chunking error");
      res.status(500).json({
        error: "Failed to chunk file",
        message: error instanceof Error ? error.message : "Unknown error",
      });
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
      if (!req.file) {
        req.log.warn("No file uploaded in file upload request");
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      const uploadedFile = req.file;

      req.log.info(
        {
          filename: uploadedFile.originalname,
          mimetype: uploadedFile.mimetype,
        },
        "Starting file processing and storage",
      );

      // Create a File object from the buffer
      const uint8Array = new Uint8Array(uploadedFile.buffer);
      const blob = new Blob([uint8Array], {
        type: uploadedFile.mimetype,
      });
      const file = new File([blob], uploadedFile.originalname, {
        type: uploadedFile.mimetype,
      });

      // Parse and chunk the file using docling
      const result = await docling.chunkHybridFile(file, {
        to: "markdown",
      });

      req.log.info(
        {
          filename: uploadedFile.originalname,
          chunkCount: result.chunks.length,
        },
        "File chunked successfully",
      );

      // Store file metadata in OpenSearch
      const fileDoc = await fileModel.add({
        name: uploadedFile.originalname,
        source: uploadedFile.originalname,
        mimetype: uploadedFile.mimetype,
      });

      const fileId = fileDoc.body._id;

      req.log.info(
        { fileId, filename: uploadedFile.originalname },
        "File metadata stored",
      );

      // Process each chunk: generate embedding and store
      interface ChunkData {
        text?: string;
        [key: string]: unknown;
      }

      const chunkPromises = result.chunks.map(async (chunk: unknown) => {
        const chunkData = chunk as ChunkData;
        const chunkText =
          typeof chunk === "string" ? chunk : (chunkData.text ?? "");
        const vector = await embed(chunkText);

        return await chunkModel.add({
          text: chunkText,
          source: uploadedFile.originalname,
          mimetype: uploadedFile.mimetype,
          file: fileId,
          vector,
        });
      });

      await Promise.all(chunkPromises);

      req.log.info(
        {
          fileId,
          chunkCount: result.chunks.length,
          filename: uploadedFile.originalname,
        },
        "File processed and stored successfully",
      );

      res.json({
        fileId,
        chunkCount: result.chunks.length,
        filename: uploadedFile.originalname,
        message: "File processed and stored successfully",
      });
    } catch (error) {
      req.log.error({ err: error }, "File upload error");
      res.status(500).json({
        error: "Failed to process and store file",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  },
);

/**
 * GET /api/files - List all files from OpenSearch
 */
app.get("/api/files", async (req: Request, res: Response) => {
  try {
    req.log.info("Fetching file list");
    const result = await fileModel.find("*", "*", 0, 1000); // Get up to 1000 files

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
    req.log.error({ err: error }, "File listing error");
    res.status(500).json({
      error: "Failed to list files",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

/**
 * DELETE /api/files/:id - Delete file and all its chunks
 */
app.delete("/api/files/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id || Array.isArray(id)) {
      req.log.warn({ id }, "Invalid file ID provided for deletion");
      res.status(400).json({ error: "Valid file ID is required" });
      return;
    }

    req.log.info({ fileId: id }, "Starting file deletion");

    interface OpenSearchHit {
      _id: string;
    }

    // Delete all chunks associated with this file
    const result = await chunkModel.find("file", id, 0, 10000); // Get up to 10000 chunks for deletion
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
      { fileId: id, chunksDeleted: chunks.length },
      "File and chunks deleted successfully",
    );

    res.json({
      message: "File and associated chunks deleted successfully",
      fileId: id,
      chunksDeleted: chunks.length,
    });
  } catch (error) {
    req.log.error({ err: error }, "File deletion error");
    res.status(500).json({
      error: "Failed to delete file",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

/**
 * GET /api/files/:id/chunks - Get all chunks for a specific file with pagination
 * Query params: from (default: 0), size (default: 10)
 */
app.get("/api/files/:id/chunks", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const from = parseInt(req.query.from as string) || 0;
    const size = parseInt(req.query.size as string) || 10;

    if (!id || Array.isArray(id)) {
      req.log.warn({ id }, "Invalid file ID provided for chunks retrieval");
      res.status(400).json({ error: "Valid file ID is required" });
      return;
    }

    req.log.info({ fileId: id, from, size }, "Fetching chunks for file");

    interface OpenSearchHit {
      _id: string;
      _source: Record<string, unknown>;
    }

    // Get chunks associated with this file with pagination
    const response = await chunkModel.find("file", id, from, size);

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
    const { query, history = [] } = body;

    req.log.info({ query }, "Query received");

    if (!query || typeof query !== "string") {
      req.log.warn("Invalid query - missing or not a string");
      res.status(400).json({ error: "Query is required and must be a string" });
      return;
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
    }));

    req.log.info({ chunkCount: chunks.length }, "Found relevant chunks");

    // Build context from chunks
    const context = chunks.map((chunk) => chunk.text).join("\n\n");

    // Build conversation history string
    const historyText = history
      .map((msg) => `${msg.role}: ${msg.content}`)
      .join("\n");

    // Create prompt
    const prompt = `You are a helpful assistant. Use the following context to answer the question. If the context doesn't contain the answer, say you don't know.

Context:
${context}

Conversation history:
${historyText}

Question: ${query}

Answer:`;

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

// Server startup
async function startServer() {
  try {
    // Initialize models first
    await initializeModels();

    // Start the server
    app.listen(port, () => {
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
  } catch (error) {
    logger.error({ err: error }, "Failed to start server");
    process.exit(1);
  }
}

// Start the server
void startServer();

// Made with Bob
