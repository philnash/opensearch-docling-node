# OpenSearch Docling RAG Application

A powerful Retrieval-Augmented Generation (RAG) application that combines document processing, vector search, and AI chat capabilities. Built with Node.js, OpenSearch, Docling, and Ollama.

## 🌟 Features

- **Document Processing**: Parse PDF and DOCX files into markdown or structured chunks using Docling
- **Vector Embeddings**: Generate embeddings using Ollama's qwen3-embedding model
- **Vector Search**: Store and search documents using OpenSearch with k-NN capabilities
- **RAG Chat**: Interactive chat interface that answers questions based on your uploaded documents
- **File Management**: Upload, list, and delete documents with automatic chunk management
- **Web UI**: Beautiful, responsive web interface for all operations
- **REST API**: Complete API for programmatic access to all features

## 📋 Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js**: Version 24.x or higher (see `.nvmrc`)
- **OpenSearch**: Version 2.x or higher with k-NN plugin enabled
- **Ollama**: Latest version with the following models:
  - `qwen3-embedding:0.6b` (for embeddings)
  - `qwen2.5:4b` (for chat)
- **Docling API**: Running instance of the Docling document processing service

## 🚀 Installation

1. **Clone the repository**:

   ```bash
   git clone <repository-url>
   cd opensearch-docling-node
   ```

2. **Install dependencies**:

   ```bash
   npm install
   ```

3. **Configure environment variables**:

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set your configuration (see [Configuration](#-configuration) section).
   T

4. **Ensure all services are running**:
   - OpenSearch should be running on `http://localhost:9200`
   - Ollama should be running with required models installed
   - Docling API should be running on `http://localhost:5001`

   See [SETUP.md](SETUP.md) for detailed setup instructions.

## ⚙️ Configuration

The application is configured using environment variables. Copy `.env.example` to `.env` and adjust the values:

### Server Configuration

- `PORT` (default: `3000`): Port for the Express server

### OpenSearch Configuration

- `OS_HOST` (default: `localhost`): OpenSearch host
- `OS_PROTOCOL` (default: `http`): Protocol (http or https)
- `OS_PORT` (default: `9200`): OpenSearch port
- `OS_USERNAME` (default: `admin`): OpenSearch username
- `OS_PASSWORD` (**required**): OpenSearch password

### Docling Configuration

- `DOCLING_HOST` (default: `localhost`): Docling API host
- `DOCLING_PORT` (default: `5001`): Docling API port

### Example Configuration

```env
PORT=3000
OS_HOST=localhost
OS_PROTOCOL=http
OS_PORT=9200
OS_USERNAME=admin
OS_PASSWORD=your_secure_password_here
DOCLING_HOST=localhost
DOCLING_PORT=5001
```

## 🏃 Running the Application

### Development Mode

```bash
npm start
```

The server will start on `http://localhost:3000` (or your configured PORT).

### Type Checking

```bash
npm run typecheck
```

### Linting

```bash
npm run lint
```

### Formatting

```bash
npm run format
```

### Run All Checks

```bash
npm run check
```

### Testing

```bash
npm test
```

## 📡 API Endpoints

### Health Check

```http
GET /api/health
```

Returns the health status of the application.

**Response:**

```json
{
  "status": "ok",
  "timestamp": "2024-03-10T06:00:00.000Z"
}
```

### Parse Document to Markdown

```http
POST /api/parse/markdown
Content-Type: multipart/form-data
```

Upload a PDF or DOCX file and convert it to markdown.

**Parameters:**

- `file`: The document file (PDF or DOCX)

**Response:**

```json
{
  "markdown": "# Document Title\n\nContent...",
  "filename": "document.pdf"
}
```

### Parse Document to Chunks

```http
POST /api/parse/chunks
Content-Type: multipart/form-data
```

Upload a PDF or DOCX file and split it into semantic chunks.

**Parameters:**

- `file`: The document file (PDF or DOCX)

**Response:**

```json
{
  "chunks": [
    {
      "text": "Chunk content...",
      "page": 1
    }
  ],
  "count": 10,
  "filename": "document.pdf"
}
```

### Upload and Store File

```http
POST /api/files
Content-Type: multipart/form-data
```

Upload a document, process it, generate embeddings, and store in OpenSearch.

**Parameters:**

- `file`: The document file (PDF or DOCX)

**Response:**

```json
{
  "fileId": "abc123",
  "chunkCount": 15,
  "filename": "document.pdf",
  "message": "File processed and stored successfully"
}
```

### List All Files

```http
GET /api/files
```

Retrieve a list of all uploaded files.

**Response:**

```json
{
  "files": [
    {
      "id": "abc123",
      "name": "document.pdf",
      "source": "document.pdf",
      "mimetype": "application/pdf"
    }
  ],
  "count": 1
}
```

### Delete File

```http
DELETE /api/files/:id
```

Delete a file and all its associated chunks from OpenSearch.

**Response:**

```json
{
  "message": "File and associated chunks deleted successfully",
  "fileId": "abc123",
  "chunksDeleted": 15
}
```

### RAG Chat

```http
POST /api/chat
Content-Type: application/json
```

Ask questions about your uploaded documents using RAG.

**Request Body:**

```json
{
  "query": "What is the main topic of the document?",
  "history": [
    {
      "role": "user",
      "content": "Previous question"
    },
    {
      "role": "assistant",
      "content": "Previous answer"
    }
  ]
}
```

**Response:**

```json
{
  "answer": "The main topic is...",
  "chunks": [
    {
      "text": "Relevant chunk content...",
      "score": 0.95,
      "source": "document.pdf"
    }
  ]
}
```

## 🖥️ Using the Web Interface

The application includes a beautiful web interface accessible at `http://localhost:3000`.

### Features

1. **Parse to Markdown**: Upload a document and view it as markdown
2. **Parse to Chunks**: Upload a document and see how it's split into chunks
3. **Upload & Store File**: Upload documents to the vector database
4. **File Management**: View and delete uploaded files
5. **RAG Chat**: Interactive chat interface to ask questions about your documents

### Usage Guide

#### Uploading Documents

1. Navigate to the "Upload & Store File" tab
2. Click "Select Document" and choose a PDF or DOCX file
3. Click "Upload & Store"
4. Wait for processing to complete (parsing, chunking, embedding)
5. You'll see a success message with the file ID and chunk count

#### Chatting with Documents

1. First, upload some documents using the "Upload & Store File" tab
2. Navigate to the "RAG Chat" tab
3. Type your question in the input field
4. Press Enter or click "Send"
5. The AI will search your documents and provide an answer
6. Click "View Context" to see which document chunks were used
7. Use "New Chat" to clear the conversation history

#### Managing Files

1. Navigate to the "File Management" tab
2. Click "Refresh Files" to see all uploaded documents
3. Click "Delete" next to any file to remove it and its chunks

## 🔧 Troubleshooting

### OpenSearch Connection Issues

**Problem**: Cannot connect to OpenSearch

**Solutions**:

- Verify OpenSearch is running: `curl http://localhost:9200`
- Check your `OS_PASSWORD` in `.env` is correct
- Ensure the k-NN plugin is installed: `curl http://localhost:9200/_cat/plugins`
- Check OpenSearch logs for errors

### Docling API Issues

**Problem**: Document parsing fails

**Solutions**:

- Verify Docling API is running: `curl http://localhost:5001/health`
- Check Docling logs for errors
- Ensure the document format is supported (PDF, DOCX)
- Try with a smaller document first

### Ollama Issues

**Problem**: Embedding or chat generation fails

**Solutions**:

- Verify Ollama is running: `ollama list`
- Ensure required models are installed:
  ```bash
  ollama pull qwen3-embedding:0.6b
  ollama pull qwen2.5:4b
  ```
- Check Ollama logs: `ollama logs`
- Restart Ollama service if needed

### Memory Issues

**Problem**: Application crashes with out-of-memory errors

**Solutions**:

- Process smaller documents
- Increase Node.js memory limit: `NODE_OPTIONS=--max-old-space-size=4096 npm start`
- Clear Docling converters: `curl http://localhost:5001/v1/clear/converters`

### Port Already in Use

**Problem**: Port 3000 is already in use

**Solutions**:

- Change the `PORT` in your `.env` file
- Kill the process using port 3000: `lsof -ti:3000 | xargs kill -9`

### Vector Search Returns No Results

**Problem**: Chat doesn't find relevant documents

**Solutions**:

- Verify documents are uploaded: Check "File Management" tab
- Ensure embeddings were generated successfully
- Try more specific questions
- Check OpenSearch index: `curl http://localhost:9200/chunks/_search`

## 🏗️ Architecture

### Components

- **Express Server**: REST API and static file serving
- **Docling**: Document parsing and chunking
- **Ollama**: Embedding generation and chat completion
- **OpenSearch**: Vector storage and k-NN search
- **Web UI**: Interactive frontend for all operations

### Data Flow

1. **Document Upload**: User uploads PDF/DOCX → Docling parses → Chunks created
2. **Embedding**: Each chunk → Ollama generates embedding → Stored in OpenSearch
3. **Search**: User query → Ollama generates query embedding → OpenSearch k-NN search
4. **Chat**: Top chunks retrieved → Combined with query → Ollama generates answer

### OpenSearch Indices

- `files`: Stores file metadata (name, source, mimetype)
- `chunks`: Stores document chunks with embeddings (text, vector, file reference)

## 📝 License

MIT License - see [LICENSE](LICENSE) file for details.

## 👤 Author

Phil Nash <philnash@gmail.com> (https://philna.sh/)

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

## 📚 Additional Resources

- [OpenSearch Documentation](https://opensearch.org/docs/latest/)
- [Docling Documentation](https://github.com/DS4SD/docling)
- [Ollama Documentation](https://ollama.ai/docs)
- [Setup Guide](SETUP.md)

## 🔗 Related Projects

- [OpenSearch](https://opensearch.org/)
- [Docling](https://github.com/DS4SD/docling)
- [Ollama](https://ollama.ai/)
