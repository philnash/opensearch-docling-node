# Setup Guide

This guide provides detailed instructions for setting up all the required components for the OpenSearch Docling RAG Application.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Installing Node.js](#installing-nodejs)
3. [Installing and Running OpenSearch](#installing-and-running-opensearch)
4. [Installing and Running Ollama](#installing-and-running-ollama)
5. [Installing and Running Docling API](#installing-and-running-docling-api)
6. [Setting Up the Application](#setting-up-the-application)
7. [Verification](#verification)
8. [Troubleshooting](#troubleshooting)

## Prerequisites

Before you begin, ensure you have:

- A Unix-based system (macOS, Linux) or Windows with WSL2
- At least 8GB of RAM (16GB recommended)
- At least 10GB of free disk space
- Internet connection for downloading dependencies
- Basic familiarity with the command line

## Installing Node.js

This application requires Node.js version 24.x or higher.

### Using NVM (Recommended)

1. **Install NVM** (Node Version Manager):

   ```bash
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
   ```

2. **Restart your terminal** or run:

   ```bash
   source ~/.bashrc  # or ~/.zshrc for zsh
   ```

3. **Install Node.js 24**:

   ```bash
   nvm install 24
   nvm use 24
   ```

4. **Verify installation**:
   ```bash
   node --version  # Should show v24.x.x
   npm --version
   ```

### Using Package Manager

#### macOS (Homebrew)

```bash
brew install node@24
```

#### Ubuntu/Debian

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
```

#### Windows

Download and install from [nodejs.org](https://nodejs.org/)

## Installing and Running OpenSearch

OpenSearch is used for vector storage and k-NN search capabilities.

### Option 1: Using Docker (Recommended)

1. **Install Docker**:
   - macOS: [Docker Desktop for Mac](https://docs.docker.com/desktop/install/mac-install/)
   - Linux: [Docker Engine](https://docs.docker.com/engine/install/)
   - Windows: [Docker Desktop for Windows](https://docs.docker.com/desktop/install/windows-install/)

2. **Create a docker-compose.yml file**:

   ```yaml
   version: "3"
   services:
     opensearch:
       image: opensearchproject/opensearch:2.11.0
       container_name: opensearch
       environment:
         - discovery.type=single-node
         - OPENSEARCH_INITIAL_ADMIN_PASSWORD=Admin123!
         - plugins.security.ssl.http.enabled=false
         - "OPENSEARCH_JAVA_OPTS=-Xms512m -Xmx512m"
       ports:
         - "9200:9200"
         - "9600:9600"
       volumes:
         - opensearch-data:/usr/share/opensearch/data
       networks:
         - opensearch-net

   volumes:
     opensearch-data:

   networks:
     opensearch-net:
   ```

3. **Start OpenSearch**:

   ```bash
   docker-compose up -d
   ```

4. **Verify OpenSearch is running**:

   ```bash
   curl -X GET "http://localhost:9200" -u admin:Admin123!
   ```

5. **Update your .env file**:
   ```env
   OS_PASSWORD=Admin123!
   ```

### Option 2: Local Installation

#### macOS (Homebrew)

1. **Install OpenSearch**:

   ```bash
   brew tap opensearch-project/opensearch
   brew install opensearch
   ```

2. **Configure OpenSearch**:
   Edit `/usr/local/etc/opensearch/opensearch.yml`:

   ```yaml
   plugins.security.ssl.http.enabled: false
   discovery.type: single-node
   ```

3. **Start OpenSearch**:
   ```bash
   brew services start opensearch
   ```

#### Linux

1. **Download OpenSearch**:

   ```bash
   wget https://artifacts.opensearch.org/releases/bundle/opensearch/2.11.0/opensearch-2.11.0-linux-x64.tar.gz
   tar -xzf opensearch-2.11.0-linux-x64.tar.gz
   cd opensearch-2.11.0
   ```

2. **Configure OpenSearch**:
   Edit `config/opensearch.yml`:

   ```yaml
   plugins.security.ssl.http.enabled: false
   discovery.type: single-node
   ```

3. **Set initial admin password**:

   ```bash
   export OPENSEARCH_INITIAL_ADMIN_PASSWORD=Admin123!
   ```

4. **Start OpenSearch**:
   ```bash
   ./bin/opensearch
   ```

### Verifying k-NN Plugin

The k-NN plugin is required for vector search. Verify it's installed:

```bash
curl -X GET "http://localhost:9200/_cat/plugins" -u admin:Admin123!
```

You should see `opensearch-knn` in the output.

## Installing and Running Ollama

Ollama is used for generating embeddings and chat completions.

### Installation

#### macOS

```bash
curl -fsSL https://ollama.ai/install.sh | sh
```

Or download from [ollama.ai](https://ollama.ai/download)

#### Linux

```bash
curl -fsSL https://ollama.ai/install.sh | sh
```

#### Windows

Download the installer from [ollama.ai](https://ollama.ai/download)

### Starting Ollama

Ollama typically starts automatically. If not:

```bash
ollama serve
```

### Installing Required Models

This application requires two specific models:

1. **Install the embedding model** (qwen3-embedding:0.6b):

   ```bash
   ollama pull qwen3-embedding:0.6b
   ```

   This model is approximately 600MB and is used for generating vector embeddings.

2. **Install the chat model** (qwen2.5:4b):

   ```bash
   ollama pull qwen2.5:4b
   ```

   This model is approximately 4GB and is used for generating chat responses.

### Verifying Ollama Installation

1. **Check Ollama is running**:

   ```bash
   curl http://localhost:11434/api/tags
   ```

2. **List installed models**:

   ```bash
   ollama list
   ```

   You should see both `qwen3-embedding:0.6b` and `qwen2.5:4b` in the list.

3. **Test the embedding model**:

   ```bash
   ollama run qwen3-embedding:0.6b "test"
   ```

4. **Test the chat model**:
   ```bash
   ollama run qwen2.5:4b "Hello, how are you?"
   ```

## Installing and Running Docling API

Docling is used for parsing and chunking PDF and DOCX documents.

### Option 1: Using Docker (Recommended)

1. **Pull the Docling image**:

   ```bash
   docker pull ds4sd/docling-serve:latest
   ```

2. **Run Docling**:

   ```bash
   docker run -d \
     --name docling \
     -p 5001:5001 \
     ds4sd/docling-serve:latest
   ```

3. **Verify Docling is running**:

   ```bash
   curl http://localhost:5001/health
   ```

   You should see: `{"status":"ok"}`

### Option 2: Using Python (Local Installation)

1. **Install Python 3.9 or higher**:

   ```bash
   python3 --version
   ```

2. **Install Docling**:

   ```bash
   pip install docling-serve
   ```

3. **Start Docling API**:

   ```bash
   docling-serve --port 5001
   ```

4. **Verify Docling is running**:
   ```bash
   curl http://localhost:5001/health
   ```

### Verifying Docling API

1. **Check version**:

   ```bash
   curl http://localhost:5001/version
   ```

2. **Check available endpoints**:
   ```bash
   curl http://localhost:5001/docs
   ```

## Setting Up the Application

Now that all dependencies are installed, set up the Node.js application.

### 1. Clone and Install

```bash
# Clone the repository (if not already done)
git clone <repository-url>
cd opensearch-docling-node

# Install Node.js dependencies
npm install
```

### 2. Configure Environment

```bash
# Copy the example environment file
cp .env.example .env

# Edit the .env file with your settings
nano .env  # or use your preferred editor
```

Update the `.env` file with your configuration:

```env
PORT=3000
OS_HOST=localhost
OS_PROTOCOL=http
OS_PORT=9200
OS_USERNAME=admin
OS_PASSWORD=Admin123!
DOCLING_HOST=localhost
DOCLING_PORT=5001
```

**Important**: Make sure `OS_PASSWORD` matches the password you set for OpenSearch.

### 3. Start the Application

```bash
npm start
```

You should see output like:

```
✓ Models initialized successfully

🚀 Server is running on http://localhost:3000

Available endpoints:
  GET    /api/health           - Health check
  POST   /api/parse/markdown   - Parse PDF to markdown
  POST   /api/parse/chunks     - Parse PDF to chunks
  POST   /api/files            - Upload and process file
  GET    /api/files            - List all files
  DELETE /api/files/:id        - Delete file and chunks
  POST   /api/chat             - RAG chat endpoint
```

## Verification

Verify that everything is working correctly:

### 1. Check All Services

```bash
# OpenSearch
curl -X GET "http://localhost:9200" -u admin:Admin123!

# Ollama
curl http://localhost:11434/api/tags

# Docling
curl http://localhost:5001/health

# Application
curl http://localhost:3000/api/health
```

### 2. Test the Web Interface

1. Open your browser and navigate to `http://localhost:3000`
2. You should see the Document Processing & RAG Chat interface

### 3. Test Document Upload

1. Go to the "Upload & Store File" tab
2. Upload a test PDF file (you can use `data/test.pdf` if available)
3. Wait for processing to complete
4. Check the "File Management" tab to see your uploaded file

### 4. Test RAG Chat

1. After uploading a document, go to the "RAG Chat" tab
2. Ask a question about your document
3. You should receive an AI-generated answer based on the document content

## Troubleshooting

### OpenSearch Issues

**Problem**: OpenSearch fails to start

**Solutions**:

- Check if port 9200 is already in use: `lsof -i :9200`
- Increase Docker memory allocation (Docker Desktop → Settings → Resources)
- Check OpenSearch logs: `docker logs opensearch`

**Problem**: "security_exception" errors

**Solutions**:

- Verify your password is correct in `.env`
- Reset the admin password:
  ```bash
  docker exec -it opensearch /usr/share/opensearch/plugins/opensearch-security/tools/hash.sh -p NewPassword123!
  ```

### Ollama Issues

**Problem**: Models fail to download

**Solutions**:

- Check your internet connection
- Ensure you have enough disk space (at least 5GB free)
- Try downloading one model at a time
- Check Ollama logs: `journalctl -u ollama -f` (Linux)

**Problem**: "model not found" errors

**Solutions**:

- Verify models are installed: `ollama list`
- Pull models again:
  ```bash
  ollama pull qwen3-embedding:0.6b
  ollama pull qwen2.5:4b
  ```

### Docling Issues

**Problem**: Docling container won't start

**Solutions**:

- Check if port 5001 is in use: `lsof -i :5001`
- Check Docker logs: `docker logs docling`
- Try pulling the latest image: `docker pull ds4sd/docling-serve:latest`

**Problem**: Document parsing fails

**Solutions**:

- Verify the document is a valid PDF or DOCX
- Check Docling logs for specific errors
- Try with a simpler document first
- Ensure the document isn't password-protected

### Application Issues

**Problem**: "OS_PASSWORD is required" error

**Solutions**:

- Ensure `.env` file exists in the project root
- Verify `OS_PASSWORD` is set in `.env`
- Check for typos in the environment variable name

**Problem**: Cannot connect to services

**Solutions**:

- Verify all services are running (see Verification section)
- Check firewall settings
- Ensure correct ports in `.env` file
- Try restarting all services

**Problem**: Out of memory errors

**Solutions**:

- Increase Node.js memory: `NODE_OPTIONS=--max-old-space-size=4096 npm start`
- Process smaller documents
- Restart services to free up memory

## Next Steps

Once everything is set up and verified:

1. Read the [README.md](README.md) for API documentation
2. Try uploading different types of documents
3. Experiment with the RAG chat feature
4. Explore the API endpoints programmatically

## Additional Resources

- [OpenSearch Documentation](https://opensearch.org/docs/latest/)
- [Ollama Documentation](https://github.com/ollama/ollama)
- [Docling Documentation](https://github.com/DS4SD/docling)
- [Node.js Documentation](https://nodejs.org/docs/)

## Getting Help

If you encounter issues not covered in this guide:

1. Check the application logs for error messages
2. Review the troubleshooting section
3. Check service-specific documentation
4. Open an issue on the project repository

## System Requirements Summary

| Component  | Minimum | Recommended  |
| ---------- | ------- | ------------ |
| RAM        | 8GB     | 16GB         |
| Disk Space | 10GB    | 20GB         |
| CPU        | 2 cores | 4+ cores     |
| Node.js    | v24.x   | Latest v24.x |
| OpenSearch | 2.x     | 2.11.0+      |
| Ollama     | Latest  | Latest       |
| Docker     | 20.x    | Latest       |

## Port Usage Summary

| Service     | Default Port | Configurable       |
| ----------- | ------------ | ------------------ |
| Application | 3000         | Yes (PORT)         |
| OpenSearch  | 9200         | Yes (OS_PORT)      |
| Docling     | 5001         | Yes (DOCLING_PORT) |
| Ollama      | 11434        | No                 |

---

**Note**: This setup guide assumes a development environment. For production deployments, additional security measures, SSL/TLS configuration, and proper authentication should be implemented.
