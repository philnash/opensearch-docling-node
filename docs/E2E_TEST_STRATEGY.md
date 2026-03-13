### 5.1 Document Processing Pipeline Tests

#### Test Suite: Happy Path - Complete Upload Flow

**Objective:** Verify the entire document processing pipeline from upload to storage.

**Test Steps:**

1. Upload file via POST `/api/files`
2. Poll task status via GET `/api/task/:taskId/status`
3. Store chunks via POST `/api/task/:taskId/store`
4. Verify file in database via GET `/api/files`
5. Verify chunks in database via GET `/api/files/:id/chunks`
6. Cleanup via DELETE `/api/files/:id`

**Expected Results:**

- Task ID returned immediately
- Task completes with 'success' status
- File stored with correct metadata
- Chunks generated with embeddings
- Cascade deletion removes all related data

**Sample Test Code:**

```typescript
// src/tests/e2e/document-processing.test.ts
import { describe, test, before, after } from "node:test";
import assert from "node:assert";
import request from "supertest";
import { readFileSync } from "fs";

describe("Document Processing Pipeline - Happy Path", () => {
  let app, testDb, taskId, fileId;

  before(async () => {
    testDb = await setupTestDatabase();
    app = await createTestApp(testDb);
  });

  after(async () => {
    await teardownTestDatabase(testDb);
  });

  test("Should complete full upload and storage workflow", async () => {
    // Step 1: Upload
    const fileBuffer = readFileSync("src/tests/fixtures/documents/small.pdf");
    const uploadRes = await request(app)
      .post("/api/files")
      .attach("file", fileBuffer, "small.pdf")
      .expect(200);

    assert.ok(uploadRes.body.task_id);
    taskId = uploadRes.body.task_id;

    // Step 2: Wait for completion
    await waitForTaskCompletion(app, taskId);

    // Step 3: Store chunks
    const storeRes = await request(app)
      .post(`/api/task/${taskId}/store`)
      .send({ filename: "small.pdf", mimetype: "application/pdf" })
      .expect(200);

    assert.ok(storeRes.body.fileId);
    assert.ok(storeRes.body.chunkCount > 0);
    fileId = storeRes.body.fileId;

    // Step 4: Verify file exists
    const filesRes = await request(app).get("/api/files").expect(200);

    const file = filesRes.body.files.find((f) => f.id === fileId);
    assert.ok(file);

    // Step 5: Verify chunks exist
    const chunksRes = await request(app)
      .get(`/api/files/${fileId}/chunks`)
      .expect(200);

    assert.ok(chunksRes.body.chunks.length > 0);

    // Step 6: Cleanup
    await request(app).delete(`/api/files/${fileId}`).expect(200);
  });
});
```

#### Test Suite: Error Scenarios

**Test Cases:**

1. **No File Uploaded**
   - Input: POST `/api/files` without file
   - Expected: 400 Bad Request, error message

2. **Invalid File Format**
   - Input: Upload .txt file
   - Expected: 500 Internal Server Error or rejection

3. **Docling Service Unavailable**
   - Input: Upload with Docling down
   - Expected: 500 Internal Server Error, connection error

4. **Task Processing Failure**
   - Input: Corrupted PDF
   - Expected: Task status 'failure', error details

5. **OpenSearch Connection Failure**
   - Input: Store chunks with OpenSearch down
   - Expected: 500 Internal Server Error

6. **Ollama Embedding Failure**
   - Input: Store chunks with Ollama down
   - Expected: 500 Internal Server Error

#### Test Suite: Edge Cases

**Test Cases:**

1. **Large File (5MB+)**
   - Verify: Handles large files without timeout
   - Timeout: 3 minutes

2. **Special Characters in Filename**
   - Input: `test file (2024) [v1.0] #special.pdf`
   - Verify: Filename preserved correctly

3. **Concurrent Uploads**
   - Input: 5 simultaneous uploads
   - Verify: All complete successfully

4. **Empty PDF**
   - Input: PDF with no content
   - Verify: Completes with 0 chunks

5. **Very Long Document (100+ pages)**
   - Verify: Processes completely, generates many chunks

### 5.2 RAG Chat Workflow Tests

#### Test Suite: Happy Path - Question Answering

**Objective:** Verify RAG chat can answer questions based on uploaded documents.

**Prerequisites:** At least one document uploaded and stored.

**Test Cases:**

1. **Basic Question Answering**

   ```typescript
   test("Should answer question based on document", async () => {
     const response = await request(app)
       .post("/api/chat")
       .send({ query: "What is the main topic?" })
       .expect(200);

     assert.ok(response.body.answer);
     assert.ok(response.body.chunks.length > 0);
     assert.ok(response.body.chunks[0].score);
   });
   ```

2. **Conversation History**

   ```typescript
   test("Should maintain conversation context", async () => {
     const firstRes = await request(app)
       .post("/api/chat")
       .send({ query: "What is machine learning?" })
       .expect(200);

     const history = [
       { role: "user", content: "What is machine learning?" },
       { role: "assistant", content: firstRes.body.answer },
     ];

     const secondRes = await request(app)
       .post("/api/chat")
       .send({
         query: "Can you explain that in simpler terms?",
         history,
       })
       .expect(200);

     assert.ok(secondRes.body.answer);
   });
   ```

3. **Relevance Scoring**
   - Verify: Chunks ordered by descending score
   - Verify: Scores between 0 and 1

4. **Source Attribution**
   - Verify: Each chunk includes source filename
   - Verify: Page numbers included when available

#### Test Suite: Error Scenarios

1. **Empty Query**
   - Expected: 400 Bad Request

2. **Query Without Documents**
   - Expected: 200 OK, answer indicates no information

3. **Ollama Timeout**
   - Expected: 500 Internal Server Error after 60s

4. **Vector Search Failure**
   - Expected: 500 Internal Server Error

### 5.3 File Management Tests

#### Test Suite: List and View Operations

**Test Cases:**

1. **List All Files**

   ```typescript
   test("Should list all uploaded files", async () => {
     const response = await request(app).get("/api/files").expect(200);

     assert.ok(Array.isArray(response.body.files));
     assert.ok(response.body.count >= 0);
   });
   ```

2. **Get File Chunks with Pagination**

   ```typescript
   test("Should paginate chunks correctly", async () => {
     const page1 = await request(app)
       .get(`/api/files/${fileId}/chunks`)
       .query({ from: 0, size: 2 })
       .expect(200);

     const page2 = await request(app)
       .get(`/api/files/${fileId}/chunks`)
       .query({ from: 2, size: 2 })
       .expect(200);

     assert.strictEqual(page1.body.chunks.length, 2);
     assert.strictEqual(page2.body.from, 2);

     // Verify no overlap
     const page1Ids = page1.body.chunks.map((c) => c.id);
     const page2Ids = page2.body.chunks.map((c) => c.id);
     const overlap = page1Ids.filter((id) => page2Ids.includes(id));
     assert.strictEqual(overlap.length, 0);
   });
   ```

#### Test Suite: Delete Operations

**Test Cases:**

1. **Delete File with Cascade**
   - Verify: File deleted from files index
   - Verify: All chunks deleted from chunks index
   - Verify: Returns count of deleted chunks

2. **Delete Non-existent File**
   - Expected: 500 Internal Server Error

3. **Delete with Invalid ID**
   - Expected: 400 Bad Request

### 5.4 Alternative Parsing Mode Tests

#### Test Suite: Parse to Markdown

**Test Cases:**

1. **Convert PDF to Markdown**

   ```typescript
   test("Should convert PDF to markdown", async () => {
     const fileBuffer = readFileSync("src/tests/fixtures/documents/small.pdf");

     const uploadRes = await request(app)
       .post("/api/parse/markdown")
       .attach("file", fileBuffer, "small.pdf")
       .expect(200);

     const taskId = uploadRes.body.task_id;
     await waitForTaskCompletion(app, taskId);

     const resultRes = await request(app)
       .get(`/api/task/${taskId}/result`)
       .expect(200);

     assert.ok(resultRes.body.markdown);
     assert.ok(resultRes.body.markdown.length > 0);
   });
   ```

2. **Convert with Custom Options**
   - Test OCR options
   - Test force_ocr flag

#### Test Suite: Parse to Chunks (Preview)

**Test Cases:**

1. **Hybrid Chunking**

   ```typescript
   test("Should chunk with hybrid chunker", async () => {
     const fileBuffer = readFileSync("src/tests/fixtures/documents/small.pdf");

     const uploadRes = await request(app)
       .post("/api/parse/chunks")
       .attach("file", fileBuffer, "small.pdf")
       .expect(200);

     assert.strictEqual(uploadRes.body.chunker_type, "hybrid");

     const taskId = uploadRes.body.task_id;
     await waitForTaskCompletion(app, taskId);

     const resultRes = await request(app)
       .get(`/api/task/${taskId}/result`)
       .expect(200);

     assert.ok(Array.isArray(resultRes.body.chunks));
     assert.ok(resultRes.body.chunks.length > 0);
   });
   ```

2. **Hierarchical Chunking**
   - Test with chunker: 'hierarchical'
   - Verify chunker_type in response

3. **Custom Chunking Options**
   - Test max_tokens parameter
   - Test overlap parameter

### 5.5 Performance and Load Tests

#### Test Suite: Concurrent Operations

**Test Cases:**

1. **Concurrent Chat Requests**

   ```typescript
   test("Should handle 10 concurrent chat requests", async () => {
     const queries = Array.from({ length: 10 }, (_, i) => ({
       query: `Test query ${i}`,
     }));

     const startTime = Date.now();
     const responses = await Promise.all(
       queries.map((query) => request(app).post("/api/chat").send(query)),
     );
     const duration = Date.now() - startTime;

     responses.forEach((res) => {
       assert.strictEqual(res.status, 200);
       assert.ok(res.body.answer);
     });

     assert.ok(duration < 60000, `Took ${duration}ms`);
   });
   ```

2. **Concurrent File Uploads**
   - Test 5 simultaneous uploads
   - Verify all complete successfully

#### Test Suite: Large Data Handling

**Test Cases:**

1. **Large Document Processing**
   - Input: 100+ page PDF
   - Timeout: 3 minutes
   - Verify: Generates 50+ chunks

2. **Pagination of Many Chunks**
   - Input: File with 1000+ chunks
   - Verify: Pagination works correctly

---

## 6. Test Structure and Organization

### 6.1 Directory Structure

```
src/tests/
├── e2e/                          # End-to-end tests
│   ├── document-processing.test.ts
│   ├── rag-chat.test.ts
│   ├── file-management.test.ts
│   ├── parsing-modes.test.ts
│   └── performance.test.ts
├── integration/                  # Integration tests
│   ├── docling-api.test.ts
│   ├── opensearch.test.ts
│   └── ollama.test.ts
├── unit/                         # Unit tests
│   ├── helpers.test.ts
│   ├── models.test.ts
│   └── config.test.ts
├── fixtures/                     # Test data
│   ├── documents/
│   │   ├── small.pdf
│   │   ├── medium.pdf
│   │   ├── large.pdf
│   │   ├── sample.docx
│   │   ├── invalid.txt
│   │   ├── corrupted.pdf
│   │   └── empty.pdf
│   ├── expected-outputs/
│   │   ├── small-markdown.md
│   │   └── small-chunks.json
│   └── mock-responses/
│       ├── docling-responses.json
│       ├── ollama-responses.json
│       └── opensearch-responses.json
├── helpers/                      # Test utilities
│   ├── test-app.ts
│   ├── test-data-generator.ts
│   ├── cleanup.ts
│   ├── assertions.ts
│   └── wait.ts
├── setup/                        # Test setup
│   ├── database.ts
│   ├── mocks.ts
│   └── global-setup.ts
└── ui/                          # UI E2E tests (Playwright)
    ├── upload-flow.spec.ts
    ├── chat-interface.spec.ts
    └── file-management.spec.ts
```

### 6.2 Naming Conventions

**Test Files:**

- Pattern: `<feature>.test.ts` or `<feature>.spec.ts`
- Examples: `document-processing.test.ts`, `rag-chat.test.ts`

**Test Suites:**

```typescript
describe("Feature Name - Context", () => {
  test("Should <expected behavior> when <condition>", async () => {
    // Arrange
    // Act
    // Assert
  });
});
```

**Examples:**

```typescript
describe("Document Processing Pipeline - Happy Path", () => {
  test("Should upload file and receive task_id", async () => {});
  test("Should poll task status until completion", async () => {});
});

describe("RAG Chat Workflow - Error Scenarios", () => {
  test("Should reject invalid query", async () => {});
  test("Should handle Ollama timeout gracefully", async () => {});
});
```

### 6.3 Test Helper Functions

```typescript
// src/tests/helpers/test-app.ts
export async function createTestApp(testDb?) {
  if (!testDb) {
    testDb = await setupTestDatabase();
  }
  const app = express();
  // Configure with test database
  return app;
}

// src/tests/helpers/wait.ts
export async function waitForTaskCompletion(
  app: Express.Application,
  taskId: string,
  maxAttempts = 30,
  delayMs = 1000,
): Promise<void> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await request(app).get(`/api/task/${taskId}/status`);

    if (response.body.task_status === "success") return;
    if (response.body.task_status === "failure") {
      throw new Error(`Task failed: ${response.body.error_message}`);
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error(`Task ${taskId} did not complete`);
}

// src/tests/helpers/assertions.ts
export function assertValidChunk(chunk: any) {
  assert.ok(chunk.text, "Chunk should have text");
  assert.ok(chunk.vector, "Chunk should have vector");
  assert.ok(Array.isArray(chunk.vector), "Vector should be array");
  assert.strictEqual(chunk.vector.length, 1024, "Vector dimension");
  assert.ok(chunk.file, "Chunk should reference file");
}

export function assertValidFile(file: any) {
  assert.ok(file.id, "File should have id");
  assert.ok(file.name, "File should have name");
  assert.ok(file.source, "File should have source");
  assert.ok(file.mimetype, "File should have mimetype");
}
```

---

## 7. Assertions and Validation

### 7.1 HTTP Response Assertions

```typescript
// Status codes
assert.strictEqual(response.status, 200, "Should return 200 OK");
assert.strictEqual(response.status, 400, "Should return 400 Bad Request");
assert.strictEqual(
  response.status,
  500,
  "Should return 500 Internal Server Error",
);

// Response structure
assert.ok(response.body, "Should have response body");
assert.ok(response.body.task_id, "Should return task_id");
assert.strictEqual(typeof response.body.task_id, "string");

// Error responses
assert.ok(response.body.error, "Should return error message");
assert.ok(response.body.message, "Should return detailed message");
```

### 7.2 Database State Assertions

```typescript
// Verify document exists
const fileResponse = await client.get({
  index: "files",
  id: fileId,
});
assert.ok(fileResponse.body.found, "File should exist");
assert.strictEqual(fileResponse.body._source.name, "test.pdf");

// Verify chunks exist
const chunksResponse = await client.search({
  index: "chunks",
  body: { query: { term: { file: fileId } } },
});
assert.ok(chunksResponse.body.hits.total.value > 0, "Should have chunks");

// Verify cascade deletion
const deletedChunks = await client.search({
  index: "chunks",
  body: { query: { term: { file: deletedFileId } } },
});
assert.strictEqual(deletedChunks.body.hits.total.value, 0, "Chunks deleted");
```

### 7.3 Vector Search Assertions

```typescript
const searchResults = response.body.chunks;

// Should return results
assert.ok(searchResults.length > 0, "Should return results");

// Should have relevance scores
searchResults.forEach((chunk) => {
  assert.ok(chunk.score, "Chunk should have score");
  assert.ok(chunk.score >= 0 && chunk.score <= 1, "Score in range");
});

// Should be ordered by relevance
for (let i = 1; i < searchResults.length; i++) {
  assert.ok(
    searchResults[i - 1].score >= searchResults[i].score,
    "Ordered by relevance",
  );
}

// Should include source information
searchResults.forEach((chunk) => {
  assert.ok(chunk.source, "Chunk should have source");
  assert.ok(chunk.text, "Chunk should have text");
});
```

### 7.4 LLM Response Assertions

```typescript
const chatResponse = response.body;

// Should have answer
assert.ok(chatResponse.answer, "Should return answer");
assert.ok(typeof chatResponse.answer === "string", "Answer is string");
assert.ok(chatResponse.answer.length > 0, "Answer not empty");

// Should include context chunks
assert.ok(chatResponse.chunks, "Should return chunks");
assert.ok(Array.isArray(chatResponse.chunks), "Chunks is array");

// Answer quality checks
assert.ok(chatResponse.answer.length > 20, "Answer should be substantive");
```

---

## 8. Mock Strategies

### 8.1 When to Mock vs Use Real Services

**Use Real Services (Recommended for E2E):**

- Document processing pipeline tests
- RAG chat workflow tests
- Integration tests
- Performance tests

**Use Mocks:**

- Unit tests
- Error scenario testing (service failures)
- CI/CD pipeline (faster execution)
- Development without external services

### 8.2 Mocking External APIs with Nock

```typescript
// src/tests/setup/mocks.ts
import nock from "nock";

export function mockDoclingSuccess() {
  nock("http://localhost:5001")
    .post("/v1/chunk/hybrid/file/async")
    .reply(200, { task_id: "mock-task-123" });

  nock("http://localhost:5001")
    .get("/v1/status/poll/mock-task-123")
    .query(true)
    .reply(200, { task_status: "success" });

  nock("http://localhost:5001")
    .get("/v1/result/mock-task-123")
    .reply(200, {
      chunks: [
        { text: "Mock chunk 1", page_numbers: [1] },
        { text: "Mock chunk 2", page_numbers: [1] },
      ],
    });
}

export function mockDoclingFailure() {
  nock("http://localhost:5001")
    .post("/v1/chunk/hybrid/file/async")
    .reply(500, { error: "Service unavailable" });
}

export function mockOllamaEmbedding() {
  nock("http://localhost:11434")
    .post("/api/embed")
    .reply(200, {
      embeddings: [Array.from({ length: 1024 }, () => Math.random())],
    });
}

export function mockOllamaChat() {
  nock("http://localhost:11434")
    .post("/api/chat")
    .reply(200, {
      message: {
        role: "assistant",
        content: "Mock answer based on context",
      },
      done: true,
    });
}
```

### 8.3 Using Mocks in Tests

```typescript
import { mockDoclingSuccess, mockOllamaEmbedding } from "../setup/mocks";

describe("Document Processing - Mocked", () => {
  test("Should process document with mocked services", async () => {
    mockDoclingSuccess();
    mockOllamaEmbedding();

    const fileBuffer = readFileSync("src/tests/fixtures/documents/small.pdf");

    const response = await request(app)
      .post("/api/files")
      .attach("file", fileBuffer, "small.pdf")
      .expect(200);

    assert.ok(response.body.task_id);
  });
});
```

### 8.4 Conditional Mocking

```typescript
// src/tests/helpers/conditional-mocks.ts
export function setupMocksIfNeeded() {
  if (process.env.USE_MOCKS === "true") {
    mockDoclingSuccess();
    mockOllamaEmbedding();
    mockOllamaChat();
  }
}
```

---

## 9. Performance Considerations

### 9.1 Test Execution Time

**Target Times:**

- Unit tests: < 5 seconds total
- Integration tests: < 30 seconds total
- E2E tests: < 5 minutes total
- Full suite: < 10 minutes

### 9.2 Parallel vs Sequential Execution

**Parallel Execution (Default):**

```bash
# node:test runs tests in parallel by default
npm test
```

**Sequential Execution (When Needed):**

```bash
# Use --test-concurrency=1 for sequential
node --test --test-concurrency=1 src/tests/**/*.test.ts
```

**When to Use Sequential:**

- Tests that modify shared state
- Tests that use same test database
- Performance/load tests

### 9.3 Resource Cleanup

```typescript
// Always cleanup in after/afterEach hooks
after(async () => {
  await teardownTestDatabase(testDb);
  await cleanup.cleanup();
});

// Use try-finally for critical cleanup
test("Should cleanup even on failure", async () => {
  let fileId;
  try {
    fileId = await uploadTestFile();
    // ... test logic
  } finally {
    if (fileId) {
      await deleteFile(fileId);
    }
  }
});
```

### 9.4 Test Isolation

**Best Practices:**

- Each test should be independent
- Use unique test data (timestamps, UUIDs)
- Clean up after each test
- Don't rely on test execution order

```typescript
// Good: Unique test data
const testFileName = `test-${Date.now()}.pdf`;

// Good: Cleanup after test
after(async () => {
  await deleteTestFile(fileId);
});

// Bad: Shared state between tests
let sharedFileId; // Don't do this
```

### 9.5 Timeout Configuration

```typescript
// Set appropriate timeouts for different operations
test("Should process large file", { timeout: 180000 }, async () => {
  // 3 minute timeout for large file
});

test("Should handle quick operation", { timeout: 5000 }, async () => {
  // 5 second timeout for fast operations
});
```

---

## 10. CI/CD Integration

### 10.1 GitHub Actions Workflow

```yaml
# .github/workflows/test.yml
name: E2E Tests

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest

    services:
      opensearch:
        image: opensearchproject/opensearch:2.11.0
        env:
          discovery.type: single-node
          OPENSEARCH_INITIAL_ADMIN_PASSWORD: TestPassword123!
        ports:
          - 9200:9200
        options: >-
          --health-cmd "curl -k https://localhost:9200"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 10

    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: "24"
          cache: "npm"

      - name: Install dependencies
        run: npm ci

      - name: Setup Ollama
        run: |
          curl -fsSL https://ollama.com/install.sh | sh
          ollama serve &
          sleep 5
          ollama pull qwen3-embedding:0.6b
          ollama pull granite4:3b

      - name: Setup Docling
        run: |
          # Start Docling service in background
          docker run -d -p 5001:5001 docling/docling-api:latest
          sleep 10

      - name: Run tests
        env:
          OS_PASSWORD: TestPassword123!
          OS_PORT: 9200
          DOCLING_PORT: 5001
        run: npm test

      - name: Upload coverage
        uses: codecov/codecov-action@v3
        with:
          files: ./coverage/coverage-final.json
```

### 10.2 Pre-commit Hooks

```json
// package.json
{
  "husky": {
    "hooks": {
      "pre-commit": "npm run typecheck && npm run lint",
      "pre-push": "npm test"
    }
  }
}
```

### 10.3 Test Reports

```bash
# Generate HTML coverage report
npm run test:coverage

# Generate test report
npm test -- --test-reporter=tap > test-results.tap
```

---

## 11. Implementation Roadmap

### Phase 1: Foundation (Week 1)

**Tasks:**

- [ ] Set up test environment configuration
- [ ] Create test database setup/teardown utilities
- [ ] Implement test data generator
- [ ] Create test fixtures (sample PDFs)
- [ ] Set up basic test structure

**Deliverables:**

- Test environment working
- Sample test documents ready
- Helper functions implemented

### Phase 2: Core E2E Tests (Week 2-3)

**Tasks:**

- [ ] Implement document processing pipeline tests
- [ ] Implement RAG chat workflow tests
- [ ] Implement file management tests
- [ ] Implement alternative parsing mode tests

**Deliverables:**

- All happy path tests passing
- Error scenario tests implemented
- Edge case tests implemented

### Phase 3: Advanced Testing (Week 4)

**Tasks:**

- [ ] Implement performance tests
- [ ] Implement load tests
- [ ] Implement UI E2E tests with Playwright
- [ ] Set up mock strategies

**Deliverables:**

- Performance benchmarks established
- UI tests automated
- Mock infrastructure ready

### Phase 4: CI/CD Integration (Week 5)

**Tasks:**

- [ ] Set up GitHub Actions workflow
- [ ] Configure test reporting
- [ ] Set up code coverage tracking
- [ ] Implement pre-commit hooks

**Deliverables:**

- Automated testing in CI/CD
- Coverage reports generated
- Quality gates enforced

### Phase 5: Documentation and Maintenance (Ongoing)

**Tasks:**

- [ ] Document test patterns
- [ ] Create troubleshooting guide
- [ ] Maintain test fixtures
- [ ] Update tests for new features

**Deliverables:**

- Comprehensive test documentation
- Maintenance procedures established

---

## 12. Success Metrics

### 12.1 Coverage Targets

- **Line Coverage:** > 80%
- **Branch Coverage:** > 75%
- **Function Coverage:** > 85%
- **Critical Path Coverage:** 100%

### 12.2 Quality Metrics

- **Test Pass Rate:** > 95%
- **Flaky Test Rate:** < 2%
- **Test Execution Time:** < 10 minutes
- **Bug Detection Rate:** > 90% caught by tests

### 12.3 Monitoring

- Track test execution times
- Monitor flaky tests
- Review coverage trends
- Analyze failure patterns

---

## 13. Troubleshooting Guide

### Common Issues

**Issue: Tests timeout**

- Solution: Increase timeout values, check service availability

**Issue: Flaky tests**

- Solution: Add proper waits, improve test isolation

**Issue: Database conflicts**

- Solution: Use unique index names, improve cleanup

**Issue: Mock not working**

- Solution: Verify nock configuration, check URL patterns

---

## 14. Appendix

### A. Sample Test Data

See `src/tests/fixtures/` directory for:

- Sample PDF documents
- Expected outputs
- Mock responses

### B. Helper Function Reference

See `src/tests/helpers/` directory for:

- Test app creation
- Data generators
- Assertion helpers
- Wait utilities

### C. Configuration Templates

See `.env.test.example` for test environment configuration.

---

## Document Revision History

| Version | Date       | Author             | Changes                        |
| ------- | ---------- | ------------------ | ------------------------------ |
| 1.0     | 2026-03-13 | Test Strategy Team | Initial comprehensive strategy |

---

**End of Document**
