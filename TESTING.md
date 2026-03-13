# Testing Guide

> 🚀 **Quick Start:** Get tests running in 5 minutes with the [Quick Start](#-quick-start) section below.

This guide helps you run and understand the test suite for the OpenSearch Docling RAG Application. For detailed technical documentation, see [src/tests/README.md](src/tests/README.md).

## Table of Contents

- [🚀 Quick Start](#-quick-start)
- [📋 Test Suite Overview](#-test-suite-overview)
- [⚙️ Prerequisites Setup](#️-prerequisites-setup)
- [▶️ Running Tests](#️-running-tests)
- [📊 Understanding Test Results](#-understanding-test-results)
- [🧪 Test Data](#-test-data)
- [🔧 Troubleshooting](#-troubleshooting)
- [🤖 CI/CD Integration](#-cicd-integration)
- [✍️ Contributing](#️-contributing)
- [📚 Additional Resources](#-additional-resources)

---

## 🚀 Quick Start

### Prerequisites Check

Ensure these services are running:

```bash
# Check OpenSearch (should return cluster info)
curl http://localhost:9200

# Check Docling API (should return 200 OK)
curl http://localhost:5001/health

# Check Ollama (should list installed models)
ollama list
```

### Run Tests

```bash
# Install dependencies (first time only)
npm install

# Run all E2E tests
npm run test:e2e
```

**Expected output:**

```
✔ E2E: Full Workflow - Complete RAG workflow (45s)
✔ E2E: Document Processing - Upload and store document (30s)
✔ E2E: RAG Chat - Answer questions from documents (25s)
✔ E2E: File Management - List and delete files (10s)

✔ 4 tests passed (110s)
```

> **⚠️ First Run:** Tests may take longer on first run while models load (~2-3 minutes).

---

## 📋 Test Suite Overview

### What's Being Tested

The test suite validates the complete RAG (Retrieval-Augmented Generation) pipeline:

1. **Document Processing** - Upload, parse, chunk, and embed documents
2. **Vector Search** - Store and retrieve document chunks using k-NN search
3. **RAG Chat** - Answer questions using retrieved context and LLM
4. **File Management** - List, view, and delete files and chunks

### Test Coverage

| Test Suite          | Tests        | Coverage                          |
| ------------------- | ------------ | --------------------------------- |
| Full Workflow       | 4 tests      | End-to-end RAG pipeline           |
| Document Processing | 8 tests      | Upload, parsing, chunking         |
| RAG Chat            | 6 tests      | Question answering, conversations |
| File Management     | 5 tests      | CRUD operations                   |
| **Total**           | **23 tests** | **Complete application**          |

### Test Strategy

For detailed test strategy and planning, see [docs/E2E_TEST_STRATEGY.md](docs/E2E_TEST_STRATEGY.md).

---

## ⚙️ Prerequisites Setup

### Required Services

The test suite requires three services to be running:

#### 1. OpenSearch (with k-NN plugin)

**Using Docker (Recommended):**

```bash
docker run -d \
  --name opensearch \
  -p 9200:9200 \
  -e "discovery.type=single-node" \
  -e "OPENSEARCH_INITIAL_ADMIN_PASSWORD=Admin123!" \
  -e "plugins.security.ssl.http.enabled=false" \
  opensearchproject/opensearch:2.11.0
```

**Verify:**

```bash
curl http://localhost:9200
# Should return cluster information
```

> **Note:** OpenSearch includes the k-NN plugin by default. No additional setup needed.

#### 2. Docling API

**Using Docker:**

```bash
docker run -d \
  --name docling \
  -p 5001:5001 \
  ds4sd/docling-serve:latest
```

**Verify:**

```bash
curl http://localhost:5001/health
# Should return: {"status":"healthy"}
```

> **⚠️ Important:** Docling API may take 30-60 seconds to start. Wait for health check to pass.

#### 3. Ollama (with required models)

**Install Ollama:**

```bash
# macOS/Linux
curl -fsSL https://ollama.com/install.sh | sh

# Or download from https://ollama.com
```

**Pull required models:**

```bash
# Embedding model (required for vector search)
ollama pull qwen3-embedding:0.6b

# Chat model (required for RAG responses)
ollama pull granite4:3b
```

**Verify:**

```bash
ollama list
# Should show both models:
# qwen3-embedding:0.6b
# granite4:3b
```

> **💡 Tip:** Models are ~400MB each. First pull may take a few minutes.

### Environment Configuration

Tests use `.env.test` for configuration (separate from development):

```bash
# Test environment (port 3001, test indices)
PORT=3001
OS_HOST=localhost
OS_PORT=9200
OS_USERNAME=admin
OS_PASSWORD=admin
DOCLING_HOST=localhost
DOCLING_PORT=5001
```

> **Note:** Test indices (`files_test`, `chunks_test`) are automatically created and cleaned up.

### Quick Setup Script

For detailed setup instructions, see [SETUP.md](SETUP.md).

---

## ▶️ Running Tests

### All Test Commands

```bash
# Run all E2E tests (recommended)
npm run test:e2e

# Run all tests (unit + E2E)
npm run test:all

# Run only unit tests
npm run test:unit

# Run tests in watch mode (auto-rerun on changes)
npm run test:e2e:watch
```

### Run Specific Test Suites

```bash
# Full RAG workflow (most critical, ~60s)
npm run test:e2e:full

# Document processing tests (~45s)
npm run test:e2e:docs

# RAG chat tests (~40s)
npm run test:e2e:chat

# File management tests (~15s)
npm run test:e2e:files
```

### Run Individual Test Files

```bash
# Run a specific test file
node --env-file=.env.test --test-reporter=spec --test src/tests/e2e/full-workflow.test.ts

# Run with specific test name pattern
node --env-file=.env.test --test-reporter=spec --test --test-name-pattern="Complete RAG workflow" src/tests/e2e/full-workflow.test.ts
```

### Watch Mode Usage

Watch mode automatically reruns tests when files change:

```bash
npm run test:e2e:watch
```

**Tips:**

- Press `Ctrl+C` to exit watch mode
- Only modified test files are re-run
- Great for TDD (Test-Driven Development)

---

## 📊 Understanding Test Results

### Successful Test Output

```
✔ E2E: Full Workflow - Complete RAG workflow (45.2s)
  ✔ should upload, process, query, and delete document
  ✔ should answer specific questions about document
  ✔ should maintain conversation history
  ✔ should include source attribution

✔ 4 tests passed (45.2s)
```

### Failed Test Output

```
✖ E2E: Full Workflow - Complete RAG workflow (5.3s)
  ✖ should upload, process, query, and delete document
    AssertionError: Expected status 200, got 500
    at uploadProcessAndStore (src/tests/helpers.ts:45)

✖ 1 test failed (5.3s)
```

### Performance Expectations

| Test Suite          | Expected Duration | Timeout |
| ------------------- | ----------------- | ------- |
| Full Workflow       | 45-60s            | 180s    |
| Document Processing | 30-45s            | 60s     |
| RAG Chat            | 25-40s            | 60s     |
| File Management     | 10-15s            | 30s     |

> **⚠️ Slow Tests:** If tests consistently exceed expected duration, check service performance.

### Common Test Failures

#### Connection Errors

```
Error: connect ECONNREFUSED 127.0.0.1:9200
```

**Solution:** Ensure OpenSearch is running on port 9200.

#### Timeout Errors

```
Error: Test timeout exceeded (60000ms)
```

**Solution:** Check Docling API and Ollama performance. May need to increase timeouts.

#### Model Not Found

```
Error: Model 'qwen3-embedding:0.6b' not found
```

**Solution:** Pull required Ollama models (see [Prerequisites](#️-prerequisites-setup)).

---

## 🧪 Test Data

### Test Files

Test documents are located in `data/`:

- `data/test.pdf` - Sample PDF document for testing

### Test Fixtures

Test fixtures are defined in `src/tests/fixtures.ts`:

- Sample queries and expected responses
- Mock data generators
- Validation helpers

### Test Indices

Tests use separate OpenSearch indices:

- `files_test` - Test file metadata
- `chunks_test` - Test document chunks

> **✅ Automatic Cleanup:** Test indices are automatically deleted after test runs.

### Manual Cleanup

If tests fail to clean up:

```bash
# Delete test indices
curl -X DELETE http://localhost:9200/files_test
curl -X DELETE http://localhost:9200/chunks_test

# Verify deletion
curl http://localhost:9200/_cat/indices
```

---

## 🔧 Troubleshooting

### Service Connection Issues

#### OpenSearch Not Responding

**Symptoms:**

```
Error: connect ECONNREFUSED 127.0.0.1:9200
```

**Solutions:**

1. Check if OpenSearch is running:

   ```bash
   docker ps | grep opensearch
   ```

2. Restart OpenSearch:

   ```bash
   docker restart opensearch
   ```

3. Check OpenSearch logs:
   ```bash
   docker logs opensearch
   ```

#### Docling API Not Responding

**Symptoms:**

```
Error: connect ECONNREFUSED 127.0.0.1:5001
```

**Solutions:**

1. Check if Docling is running:

   ```bash
   docker ps | grep docling
   ```

2. Wait for Docling to start (may take 30-60s):

   ```bash
   # Watch health endpoint
   watch -n 2 curl http://localhost:5001/health
   ```

3. Check Docling logs:
   ```bash
   docker logs docling
   ```

#### Ollama Not Responding

**Symptoms:**

```
Error: Failed to generate embeddings
```

**Solutions:**

1. Check if Ollama is running:

   ```bash
   ollama list
   ```

2. Verify models are installed:

   ```bash
   ollama list | grep -E "qwen3-embedding|granite4"
   ```

3. Pull missing models:
   ```bash
   ollama pull qwen3-embedding:0.6b
   ollama pull granite4:3b
   ```

### Test Timeout Issues

**Symptoms:**

```
Error: Test timeout exceeded (60000ms)
```

**Common Causes:**

1. **First run** - Models loading for first time (normal, wait 2-3 minutes)
2. **Slow services** - Docling or Ollama performance issues
3. **Resource constraints** - Insufficient RAM/CPU

**Solutions:**

1. Increase timeout in test file:

   ```typescript
   test("My test", { timeout: 120000 }, async () => {
     // Test code
   });
   ```

2. Check system resources:

   ```bash
   # macOS
   top -l 1 | grep -E "CPU|PhysMem"

   # Linux
   free -h && top -bn1 | head -20
   ```

3. Restart services to free resources:
   ```bash
   docker restart opensearch docling
   ```

### Test Isolation Issues

**Symptoms:**

- Tests pass individually but fail when run together
- Inconsistent test results

**Solutions:**

1. Ensure proper cleanup in test hooks:

   ```typescript
   after(async () => {
     await cleanupTestData();
   });
   ```

2. Run tests sequentially (not in parallel):

   ```bash
   npm run test:e2e
   ```

3. Manually clean test indices between runs:
   ```bash
   curl -X DELETE http://localhost:9200/files_test
   curl -X DELETE http://localhost:9200/chunks_test
   ```

### Port Conflicts

**Symptoms:**

```
Error: Port 3001 is already in use
```

**Solutions:**

1. Find process using port:

   ```bash
   # macOS/Linux
   lsof -i :3001

   # Kill process
   kill -9 <PID>
   ```

2. Change test port in `.env.test`:
   ```bash
   PORT=3002
   ```

---

## 🤖 CI/CD Integration

### GitHub Actions Example

```yaml
name: E2E Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest

    services:
      opensearch:
        image: opensearchproject/opensearch:2.11.0
        env:
          discovery.type: single-node
          OPENSEARCH_INITIAL_ADMIN_PASSWORD: Admin123!
          plugins.security.ssl.http.enabled: false
        ports:
          - 9200:9200

    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: "24"

      - name: Install dependencies
        run: npm ci

      - name: Start Docling
        run: |
          docker run -d -p 5001:5001 ds4sd/docling-serve:latest
          # Wait for Docling to be ready
          timeout 60 bash -c 'until curl -f http://localhost:5001/health; do sleep 2; done'

      - name: Setup Ollama
        run: |
          curl -fsSL https://ollama.com/install.sh | sh
          ollama serve &
          sleep 5
          ollama pull qwen3-embedding:0.6b
          ollama pull granite4:3b

      - name: Run E2E tests
        run: npm run test:e2e
        env:
          OS_PASSWORD: Admin123!
```

### Required Environment Variables

For CI/CD environments, ensure these variables are set:

```bash
PORT=3001
OS_HOST=localhost
OS_PORT=9200
OS_USERNAME=admin
OS_PASSWORD=Admin123!  # Use secrets in production
DOCLING_HOST=localhost
DOCLING_PORT=5001
```

### Service Setup in CI

**Key considerations:**

1. **OpenSearch** - Use service containers or Docker
2. **Docling** - Wait for health check before running tests
3. **Ollama** - Pre-pull models to avoid timeout issues
4. **Timeouts** - Increase timeouts for CI environments (slower than local)

---

## ✍️ Contributing

### Adding New Tests

1. **Choose the right test suite:**
   - `full-workflow.test.ts` - End-to-end scenarios
   - `document-processing.test.ts` - Upload/parsing tests
   - `rag-chat.test.ts` - Chat/query tests
   - `file-management.test.ts` - CRUD operations

2. **Use test helpers:**

   ```typescript
   import { uploadProcessAndStore, sendChatQuery } from "../helpers.js";

   test("My new test", async () => {
     const result = await uploadProcessAndStore(app, fileBuffer, "test.pdf");
     // Test assertions
   });
   ```

3. **Follow naming conventions:**

   ```typescript
   // Good
   test("E2E: Feature - should do something specific", async () => {});

   // Bad
   test("test1", async () => {});
   ```

4. **Add proper cleanup:**
   ```typescript
   after(async () => {
     await deleteFile(app, fileId);
   });
   ```

### Test Development Best Practices

1. **Test Isolation** - Each test should be independent
2. **Clear Assertions** - Use descriptive assertion messages
3. **Appropriate Timeouts** - Set realistic timeouts for operations
4. **Error Testing** - Test both success and failure scenarios
5. **Documentation** - Add comments for complex test logic

### Running Tests During Development

```bash
# Watch mode for rapid feedback
npm run test:e2e:watch

# Run specific test file you're working on
npm run test:e2e:docs
```

---

## 📚 Additional Resources

### Documentation

- **[src/tests/README.md](src/tests/README.md)** - Detailed technical test documentation
- **[docs/E2E_TEST_STRATEGY.md](docs/E2E_TEST_STRATEGY.md)** - Comprehensive test strategy and planning
- **[SETUP.md](SETUP.md)** - Application setup instructions

### API Documentation

- **[docs/docling-openapi.json](docs/docling-openapi.json)** - Docling API specification

### Service Documentation

- **[OpenSearch](https://opensearch.org/docs/latest/)** - OpenSearch documentation
- **[Ollama](https://ollama.com/docs)** - Ollama documentation
- **[Docling](https://github.com/DS4SD/docling)** - Docling documentation

### Test Framework

- **[Node.js Test Runner](https://nodejs.org/api/test.html)** - Built-in Node.js test runner
- **[SuperTest](https://github.com/ladjs/supertest)** - HTTP assertion library

---

## 📝 Summary

### Quick Reference

```bash
# Prerequisites check
curl http://localhost:9200 && curl http://localhost:5001/health && ollama list

# Run all E2E tests
npm run test:e2e

# Run specific suite
npm run test:e2e:full

# Watch mode
npm run test:e2e:watch

# Cleanup test indices
curl -X DELETE http://localhost:9200/files_test
curl -X DELETE http://localhost:9200/chunks_test
```

### Getting Help

- **Test failures?** Check [Troubleshooting](#-troubleshooting)
- **Setup issues?** See [SETUP.md](SETUP.md)
- **Technical details?** Read [src/tests/README.md](src/tests/README.md)
- **Strategy questions?** Review [docs/E2E_TEST_STRATEGY.md](docs/E2E_TEST_STRATEGY.md)

---

**Happy Testing! 🎉**
