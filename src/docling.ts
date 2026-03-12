import { doclingConfig } from "./config.ts";

const { host, port } = doclingConfig;

export class DoclingAPIError extends Error {}

// TypeScript interfaces for type safety
interface HealthResponse {
  status: string;
}

interface VersionResponse {
  version: string;
}

interface ErrorItem {
  component_type: string;
  module_name: string;
  error_message: string;
}

interface ConversionResponse {
  document: unknown;
  status?: string;
  errors?: ErrorItem[];
  processing_time?: number;
}

interface TaskResponse {
  task_id: string;
  task_status?: string;
  error_message?: string;
}

interface ChunkingResponse {
  chunks: unknown[];
  documents?: unknown[];
  processing_time?: number;
}

type ConvertOptions = Record<string, unknown>;

interface ChunkingOptions {
  chunker?: string;
  [key: string]: unknown;
}

class Docling {
  doclingUrl: URL;
  constructor(host: string, port: string) {
    this.doclingUrl = new URL(`http://${host}:${port}`);
  }

  /**
   * Helper method to handle API responses
   * @param response - Fetch response object
   * @param url - Request URL
   * @returns Parsed JSON response
   */
  private async handleResponse<T>(response: Response, url: URL): Promise<T> {
    if (!response.ok) {
      const errorBody = await response.text();
      throw new DoclingAPIError(
        `Failed to fetch ${String(url)}: ${String(response.status)} ${response.statusText}${errorBody ? ` - ${errorBody}` : ""}`,
      );
    }
    return (await response.json()) as T;
  }

  /**
   * Helper method to append values to FormData
   * @param form - FormData object to append to
   * @param key - Key name
   * @param value - Value to append
   * @param prefix - Optional prefix for nested keys
   */
  private appendFormDataValue(
    form: FormData,
    key: string,
    value: unknown,
    prefix?: string,
  ): void {
    const fullKey = prefix ? `${prefix}_${key}` : key;
    if (Array.isArray(value)) {
      value.forEach((item) => {
        form.append(fullKey, String(item));
      });
    } else if (typeof value === "boolean" || typeof value === "number") {
      form.append(fullKey, String(value));
    } else if (typeof value === "object" && value !== null) {
      form.append(fullKey, JSON.stringify(value));
    } else if (value !== undefined && value !== null) {
      form.append(fullKey, value as string);
    }
  }

  /**
   * Helper method to create source request body
   * @param source - URL of the document
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Optional chunking options
   * @returns Request body object
   */
  private createSourceBody(
    source: string,
    convertOptions: ConvertOptions,
    chunkingOptions?: ChunkingOptions,
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      sources: [{ url: source, kind: "http" }],
    };

    if (chunkingOptions) {
      body.convert_options = convertOptions;
      body.chunking_options = chunkingOptions;
    } else {
      body.options = convertOptions;
    }

    return body;
  }

  async get<T = unknown>(
    path: string,
    params?: Record<string, string | number>,
  ): Promise<T> {
    const url = new URL(path, this.doclingUrl);
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.append(key, String(value));
      });
    }
    const response = await fetch(url);
    return await this.handleResponse<T>(response, url);
  }

  async postForm<T = unknown>(path: string, body: FormData): Promise<T> {
    const url = new URL(path, this.doclingUrl);
    const response = await fetch(url, {
      method: "POST",
      body,
    });
    return await this.handleResponse<T>(response, url);
  }

  async postJson<T = unknown>(
    path: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const url = new URL(path, this.doclingUrl);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return await this.handleResponse<T>(response, url);
  }

  /**
   * Check the health status of the Docling API
   * @returns Health status response
   */
  async health(): Promise<HealthResponse> {
    return await this.get<HealthResponse>("/health");
  }

  /**
   * Get version information of the Docling API
   * @returns Version information
   */
  async version(): Promise<VersionResponse> {
    return await this.get<VersionResponse>("/version");
  }

  /**
   * Convert a document from a URL source
   * @param source - URL of the document to convert
   * @param options - Conversion options
   * @returns Conversion result
   */
  async convertSource(
    source: string,
    options: ConvertOptions,
  ): Promise<ConversionResponse> {
    const body = this.createSourceBody(source, options);
    return await this.postJson<ConversionResponse>("/v1/convert/source", body);
  }

  /**
   * Convert a document from a file
   * @param source - File to convert
   * @param options - Conversion options
   * @returns Conversion result
   */
  async convertFile(
    source: File,
    options: ConvertOptions,
  ): Promise<ConversionResponse> {
    const form = new FormData();
    // The API expects "files" as an array, so we append with the same field name
    // This creates an array in the multipart form data
    form.append("files", source, source.name);
    Object.entries(options).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value);
    });
    return await this.postForm<ConversionResponse>("/v1/convert/file", form);
  }

  /**
   * Convert a document from a URL source asynchronously
   * @param source - URL of the document to convert
   * @param options - Conversion options
   * @returns Task status response with task_id
   */
  async convertSourceAsync(
    source: string,
    options: ConvertOptions,
  ): Promise<TaskResponse> {
    const body = this.createSourceBody(source, options);
    return await this.postJson<TaskResponse>("/v1/convert/source/async", body);
  }

  /**
   * Convert a document from a file asynchronously
   * @param source - File to convert
   * @param options - Conversion options
   * @returns Task status response with task_id
   */
  async convertFileAsync(
    source: File,
    options: ConvertOptions,
  ): Promise<TaskResponse> {
    const form = new FormData();
    form.append("files", source, source.name);
    Object.entries(options).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value);
    });
    return await this.postForm<TaskResponse>("/v1/convert/file/async", form);
  }

  /**
   * Chunk documents from URL sources using HybridChunker
   * @param source - URL of the document to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Chunking result
   */
  async chunkHybridSource(
    source: string,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<ChunkingResponse> {
    const body = this.createSourceBody(source, convertOptions, {
      chunker: "hybrid",
      ...chunkingOptions,
    });
    return await this.postJson<ChunkingResponse>(
      "/v1/chunk/hybrid/source",
      body,
    );
  }

  /**
   * Chunk documents from files using HybridChunker
   * @param source - File to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Chunking result
   */
  async chunkHybridFile(
    source: File,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<ChunkingResponse> {
    const form = new FormData();
    form.append("files", source, source.name);

    // Add convert options
    Object.entries(convertOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "convert");
    });

    // Add chunking options
    Object.entries(chunkingOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "chunking");
    });

    return await this.postForm<ChunkingResponse>("/v1/chunk/hybrid/file", form);
  }

  /**
   * Convert a file using async API with polling
   * @param source - File to convert
   * @param options - Conversion options
   * @param pollInterval - Polling interval in milliseconds (default: 2000)
   * @param maxWaitTime - Maximum wait time in milliseconds (default: 600000 = 10 minutes)
   * @returns Conversion response
   */
  async convertFileWithPolling(
    source: File,
    options: ConvertOptions,
    pollInterval = 2000,
    maxWaitTime = 600000,
  ): Promise<ConversionResponse> {
    // Start async conversion
    const taskResponse = await this.convertFileAsync(source, options);
    const taskId = taskResponse.task_id;

    const startTime = Date.now();

    // Poll for completion
    for (;;) {
      // Check if we've exceeded max wait time
      if (Date.now() - startTime > maxWaitTime) {
        throw new DoclingAPIError(
          `Task ${taskId} exceeded maximum wait time of ${String(maxWaitTime)}ms`,
        );
      }

      // Poll task status with long polling (wait up to 30 seconds for status change)
      const status = await this.pollTaskStatus(taskId, 30);

      if (status.task_status === "success") {
        // Task completed successfully, get the result
        const result = await this.getTaskResult(taskId);
        return result as ConversionResponse;
      } else if (status.task_status === "failure") {
        const errorMsg = status.error_message ?? "Unknown error";
        throw new DoclingAPIError(`Task ${taskId} failed: ${errorMsg}`);
      }

      // Task still pending or started, wait before polling again
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }
  }

  /**
   * Chunk documents from URL sources using HybridChunker asynchronously
   * @param source - URL of the document to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Task status response with task_id
   */
  async chunkHybridSourceAsync(
    source: string,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<TaskResponse> {
    const body = this.createSourceBody(source, convertOptions, {
      chunker: "hybrid",
      ...chunkingOptions,
    });
    return await this.postJson<TaskResponse>(
      "/v1/chunk/hybrid/source/async",
      body,
    );
  }

  /**
   * Chunk documents from files using HybridChunker asynchronously
   * @param source - File to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Task status response with task_id
   */
  async chunkHybridFileAsync(
    source: File,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<TaskResponse> {
    const form = new FormData();
    form.append("files", source, source.name);

    // Add convert options
    Object.entries(convertOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "convert");
    });

    // Add chunking options
    Object.entries(chunkingOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "chunking");
    });

    return await this.postForm<TaskResponse>(
      "/v1/chunk/hybrid/file/async",
      form,
    );
  }

  /**
   * Chunk documents from URL sources using HierarchicalChunker
   * @param source - URL of the document to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Chunking result
   */
  async chunkHierarchicalSource(
    source: string,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<ChunkingResponse> {
    const body = this.createSourceBody(source, convertOptions, {
      chunker: "hierarchical",
      ...chunkingOptions,
    });
    return await this.postJson<ChunkingResponse>(
      "/v1/chunk/hierarchical/source",
      body,
    );
  }

  /**
   * Chunk documents from files using HierarchicalChunker
   * @param source - File to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Chunking result
   */
  async chunkHierarchicalFile(
    source: File,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<ChunkingResponse> {
    const form = new FormData();
    form.append("files", source, source.name);

    // Add convert options
    Object.entries(convertOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "convert");
    });

    // Add chunking options
    Object.entries(chunkingOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "chunking");
    });

    return await this.postForm<ChunkingResponse>(
      "/v1/chunk/hierarchical/file",
      form,
    );
  }

  /**
   * Chunk documents from URL sources using HierarchicalChunker asynchronously
   * @param source - URL of the document to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Task status response with task_id
   */
  async chunkHierarchicalSourceAsync(
    source: string,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<TaskResponse> {
    const body = this.createSourceBody(source, convertOptions, {
      chunker: "hierarchical",
      ...chunkingOptions,
    });
    return await this.postJson<TaskResponse>(
      "/v1/chunk/hierarchical/source/async",
      body,
    );
  }

  /**
   * Chunk documents from files using HierarchicalChunker asynchronously
   * @param source - File to chunk
   * @param convertOptions - Conversion options
   * @param chunkingOptions - Chunking options
   * @returns Task status response with task_id
   */
  async chunkHierarchicalFileAsync(
    source: File,
    convertOptions: ConvertOptions,
    chunkingOptions: ChunkingOptions = {},
  ): Promise<TaskResponse> {
    const form = new FormData();
    form.append("files", source, source.name);

    // Add convert options
    Object.entries(convertOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "convert");
    });

    // Add chunking options
    Object.entries(chunkingOptions).forEach(([key, value]) => {
      this.appendFormDataValue(form, key, value, "chunking");
    });

    return await this.postForm<TaskResponse>(
      "/v1/chunk/hierarchical/file/async",
      form,
    );
  }

  /**
   * Poll the status of an async task
   * @param taskId - ID of the task to poll
   * @param wait - Number of seconds to wait for a completed status (default: 0)
   * @returns Task status response
   */
  async pollTaskStatus(taskId: string, wait = 0): Promise<TaskResponse> {
    return await this.get<TaskResponse>(`/v1/status/poll/${taskId}`, { wait });
  }

  /**
   * Get the result of a completed async task
   * @param taskId - ID of the task to get results for
   * @returns Task result (conversion or chunking result)
   */
  async getTaskResult(
    taskId: string,
  ): Promise<ConversionResponse | ChunkingResponse> {
    return await this.get<ConversionResponse | ChunkingResponse>(
      `/v1/result/${taskId}`,
    );
  }

  /**
   * Clear all converters from memory
   * @returns Clear response
   */
  async clearConverters(): Promise<unknown> {
    return await this.get("/v1/clear/converters");
  }

  /**
   * Clear results older than specified time
   * @param olderThan - Clear results older than this many seconds (default: 3600)
   * @returns Clear response
   */
  async clearResults(olderThan = 3600): Promise<unknown> {
    return await this.get("/v1/clear/results", { older_then: olderThan });
  }

  /**
   * Get memory statistics
   * @returns Memory statistics
   */
  async memoryStats(): Promise<unknown> {
    return await this.get("/v1/memory/stats");
  }

  /**
   * Get memory object counts
   * @returns Memory object counts
   */
  async memoryCounts(): Promise<unknown> {
    return await this.get("/v1/memory/counts");
  }
}

export const docling = new Docling(host, port);

// Made with Bob
