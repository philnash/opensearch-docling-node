// Global state
let chatHistory = [];
let contextCounter = 0;
let currentDisplayedFileId = null;

// Tab switching
function switchTab(tabId) {
  // Hide all tabs
  document.querySelectorAll(".tab-content").forEach((content) => {
    content.classList.remove("active");
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.remove("active");
  });

  // Show selected tab
  document.getElementById(tabId).classList.add("active");
  event.target.classList.add("active");

  // Load files when switching to file management
  if (tabId === "file-management") {
    loadFiles();
  }
}

// Toggle advanced options visibility
function toggleAdvancedOptions() {
  const advancedOptions = document.getElementById("advanced-options");
  const toggleText = document.getElementById("advanced-toggle-text");

  if (advancedOptions.style.display === "none") {
    advancedOptions.style.display = "block";
    toggleText.textContent = "⚙️ Hide Advanced Options";
  } else {
    advancedOptions.style.display = "none";
    toggleText.textContent = "⚙️ Show Advanced Options";
  }
}

// Toggle chunking options based on output type
function toggleChunkingOptions() {
  const outputType = document.getElementById("output-type").value;
  const chunkingOptions = document.getElementById("chunking-options");
  const advancedChunkingOptions = document.getElementById(
    "advanced-chunking-options",
  );

  if (outputType === "chunks" || outputType === "store") {
    chunkingOptions.style.display = "block";
    if (document.getElementById("advanced-options").style.display === "block") {
      advancedChunkingOptions.style.display = "block";
    }
  } else {
    chunkingOptions.style.display = "none";
    advancedChunkingOptions.style.display = "none";
  }
}

// Toggle chunker-specific options
function toggleChunkerSpecificOptions() {
  const chunkerType = document.getElementById("chunker-type").value;
  const hybridOptions = document.getElementById("hybrid-options");

  if (chunkerType === "hybrid") {
    hybridOptions.style.display = "block";
  } else {
    hybridOptions.style.display = "none";
  }
}

// Collect parsing options from the form
function collectParsingOptions() {
  const options = {};

  // Essential options
  options.do_ocr = document.getElementById("do-ocr").checked;
  options.table_mode = document.getElementById("table-mode").value;

  // Advanced options (only if advanced section is visible)
  if (document.getElementById("advanced-options").style.display === "block") {
    options.pdf_backend = document.getElementById("pdf-backend").value;
    options.pipeline = document.getElementById("pipeline").value;
    options.force_ocr = document.getElementById("force-ocr").checked;
    options.ocr_engine = document.getElementById("ocr-engine").value;

    const ocrLang = document.getElementById("ocr-lang").value.trim();
    if (ocrLang) {
      options.ocr_lang = ocrLang.split(",").map((lang) => lang.trim());
    }

    options.do_table_structure =
      document.getElementById("do-table-structure").checked;
    options.table_cell_matching = document.getElementById(
      "table-cell-matching",
    ).checked;
    options.include_images = document.getElementById("include-images").checked;
    options.images_scale = parseFloat(
      document.getElementById("images-scale").value,
    );
    options.image_export_mode =
      document.getElementById("image-export-mode").value;
    options.do_code_enrichment =
      document.getElementById("do-code-enrichment").checked;
    options.do_formula_enrichment = document.getElementById(
      "do-formula-enrichment",
    ).checked;
    options.do_picture_description = document.getElementById(
      "do-picture-description",
    ).checked;
    options.do_chart_extraction = document.getElementById(
      "do-chart-extraction",
    ).checked;
    options.do_picture_classification = document.getElementById(
      "do-picture-classification",
    ).checked;

    const mdPageBreak = document.getElementById("md-page-break").value.trim();
    if (mdPageBreak) {
      options.md_page_break_placeholder = mdPageBreak;
    }
  }

  return options;
}

// Collect chunking options from the form
function collectChunkingOptions() {
  const outputType = document.getElementById("output-type").value;
  if (outputType !== "chunks" && outputType !== "store") {
    return null;
  }

  const options = {};
  options.chunker = document.getElementById("chunker-type").value;

  // Advanced chunking options (only if advanced section is visible)
  if (document.getElementById("advanced-options").style.display === "block") {
    options.use_markdown_tables = document.getElementById(
      "use-markdown-tables",
    ).checked;
    options.include_raw_text =
      document.getElementById("include-raw-text").checked;

    // Hybrid-specific options
    if (options.chunker === "hybrid") {
      const maxTokens = document.getElementById("max-tokens").value.trim();
      if (maxTokens) {
        options.max_tokens = parseInt(maxTokens);
      }

      const tokenizer = document.getElementById("tokenizer").value.trim();
      if (tokenizer) {
        options.tokenizer = tokenizer;
      }

      options.merge_peers = document.getElementById("merge-peers").checked;
    }
  }

  return options;
}

// Poll for task completion
async function pollTaskCompletion(taskId, onStatusUpdate) {
  const maxAttempts = 300; // 10 minutes with 2-second intervals
  let attempts = 0;

  while (attempts < maxAttempts) {
    try {
      const response = await fetch(`/api/task/${taskId}/status`);
      const status = await response.json();

      if (!response.ok) {
        throw new Error(status.error || "Failed to get task status");
      }

      // Call status update callback
      if (onStatusUpdate) {
        onStatusUpdate(status);
      }

      if (status.task_status === "success") {
        // Task completed, get the result
        const resultResponse = await fetch(`/api/task/${taskId}/result`);
        const result = await resultResponse.json();

        if (!resultResponse.ok) {
          // Server returned an error (e.g., conversion failed)
          throw new Error(result.error || "Failed to get task result");
        }

        // Check if result has errors even with 200 status (partial success)
        if (result.errors && result.errors.length > 0) {
          console.warn("Task completed with errors:", result.errors);
        }

        return result;
      } else if (status.task_status === "failure") {
        throw new Error(status.error_message || "Task failed");
      }

      // Task still pending or started, wait before polling again
      await new Promise((resolve) => setTimeout(resolve, 2000));
      attempts++;
    } catch (error) {
      console.error("Polling error:", error);
      throw error;
    }
  }

  throw new Error("Task timed out after 10 minutes");
}

// Unified Process Document
async function processDocument() {
  const fileInput = document.getElementById("document-file");
  const outputType = document.getElementById("output-type").value;
  const outputDiv = document.getElementById("process-output");
  const successDiv = document.getElementById("process-success");
  const errorDiv = document.getElementById("process-error");
  const btnText = document.getElementById("process-btn-text");

  if (!fileInput.files[0]) {
    showError(errorDiv, "Please select a file");
    return;
  }

  const formData = new FormData();
  formData.append("file", fileInput.files[0]);

  // Collect parsing options
  const parsingOptions = collectParsingOptions();
  formData.append("options", JSON.stringify(parsingOptions));

  // Collect chunking options if applicable
  const chunkingOptions = collectChunkingOptions();
  if (chunkingOptions) {
    formData.append("chunkingOptions", JSON.stringify(chunkingOptions));
  }

  btnText.innerHTML = 'Processing... <span class="loading"></span>';
  errorDiv.innerHTML = "";
  successDiv.innerHTML = "";
  outputDiv.style.display = "none";
  outputDiv.innerHTML = "";

  try {
    let response, data;

    switch (outputType) {
      case "markdown":
        // Start async conversion
        response = await fetch("/api/parse/markdown", {
          method: "POST",
          body: formData,
        });
        data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to parse document");
        }

        // Poll for completion
        const taskId = data.task_id;
        btnText.innerHTML = `Processing... <span class="loading"></span><br><small>Task ID: ${taskId}</small>`;

        const result = await pollTaskCompletion(taskId, (status) => {
          // Update UI with status
          if (status.task_status === "started") {
            btnText.innerHTML = `Converting document... <span class="loading"></span><br><small>Task ID: ${taskId}</small>`;
          }
        });

        // Display markdown with error warnings if present
        const markdownContent = result.markdown || result;
        let output = `<pre>${escapeHtml(
          typeof markdownContent === "string"
            ? markdownContent
            : JSON.stringify(markdownContent, null, 2),
        )}</pre>`;

        // Show warnings if there were errors during conversion
        if (result.errors && result.errors.length > 0) {
          const errorList = result.errors
            .map(
              (e) =>
                `<li><strong>${e.module_name}</strong>: ${e.error_message}</li>`,
            )
            .join("");
          output = `
            <div class="warning-message" style="background: #fff3cd; border: 1px solid #ffc107; padding: 10px; margin-bottom: 10px; border-radius: 4px;">
              <strong>⚠️ Conversion completed with warnings:</strong>
              <ul style="margin: 5px 0 0 20px;">${errorList}</ul>
              <small>Processing time: ${result.processing_time?.toFixed(2)}s</small>
            </div>
            ${output}
          `;
        }

        outputDiv.innerHTML = output;
        outputDiv.style.display = "block";
        break;

      case "chunks":
        // Start async chunking
        response = await fetch("/api/parse/chunks", {
          method: "POST",
          body: formData,
        });
        data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to parse document");
        }

        // Poll for completion
        const chunkTaskId = data.task_id;
        btnText.innerHTML = `Chunking document... <span class="loading"></span><br><small>Task ID: ${chunkTaskId}</small>`;

        const chunkResult = await pollTaskCompletion(chunkTaskId, (status) => {
          // Update UI with status
          if (status.task_status === "started") {
            btnText.innerHTML = `Processing chunks... <span class="loading"></span><br><small>Task ID: ${chunkTaskId}</small>`;
          }
        });

        // Display chunks
        displayChunks(outputDiv, chunkResult.chunks, data.filename);
        outputDiv.style.display = "block";
        break;

      case "store":
        // Submit file for async processing
        response = await fetch("/api/files", {
          method: "POST",
          body: formData,
        });
        data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Failed to upload file");
        }

        const storeTaskId = data.task_id;
        btnText.innerHTML = `Processing file... <span class="loading"></span><br><small>Task ID: ${storeTaskId}</small>`;

        // Poll for task completion
        await pollTaskCompletion(storeTaskId, (status) => {
          if (status.task_status === "started") {
            btnText.innerHTML = `Processing and storing file... <span class="loading"></span><br><small>Task ID: ${storeTaskId}</small>`;
          }
        });

        // Store the chunks in OpenSearch
        btnText.innerHTML = `Storing chunks... <span class="loading"></span>`;
        const storeResponse = await fetch(`/api/task/${storeTaskId}/store`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            filename: data.filename,
            mimetype: fileInput.files[0].type,
          }),
        });

        const storeData = await storeResponse.json();

        if (!storeResponse.ok) {
          throw new Error(storeData.error || "Failed to store file");
        }

        // Display success message
        successDiv.innerHTML = `
          <div class="success-message">
            <h3>✅ File Uploaded Successfully!</h3>
            <p><strong>File ID:</strong> ${storeData.fileId}</p>
            <p><strong>Chunks Created:</strong> ${storeData.chunkCount}</p>
          </div>
        `;
        fileInput.value = "";
        break;
    }
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "Process Document";
  }
}

// Helper function to format page numbers
function formatPageNumbers(pageNumbers) {
  if (!pageNumbers || !Array.isArray(pageNumbers) || pageNumbers.length === 0) {
    return "N/A";
  }
  return pageNumbers.join(", ");
}

// Helper function to create chunk card HTML
function createChunkCardHTML(chunk, index, fileName = null) {
  return `
    <div class="chunk-card">
      <p><strong>Document:</strong> ${escapeHtml(chunk.source || fileName || "N/A")} | <strong>Page:</strong> ${formatPageNumbers(chunk.page_numbers)}</p>
      <p>${escapeHtml(chunk.text || "No text available")}</p>
    </div>
  `;
}

// Display chunks in a container
function displayChunks(container, chunks, fileName = null) {
  container.innerHTML = "";
  chunks.forEach((chunk, index) => {
    container.innerHTML += createChunkCardHTML(chunk, index, fileName);
  });
}

// Load Files
async function loadFiles() {
  const listDiv = document.getElementById("files-list");
  const errorDiv = document.getElementById("files-error");
  const btnText = document.getElementById("refresh-btn-text");

  btnText.innerHTML = '🔄 Loading... <span class="loading"></span>';
  errorDiv.innerHTML = "";
  currentDisplayedFileId = null; // Reset when refreshing file list

  try {
    const response = await fetch("/api/files", {
      cache: "no-cache",
      headers: {
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to load files");
    }

    displayFiles(listDiv, data.files);
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "🔄 Refresh Files";
  }
}

// Display Files
function displayFiles(container, files) {
  if (!files || files.length === 0) {
    container.innerHTML = `
            <div class="empty-state">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                </svg>
                <p>No files uploaded yet</p>
            </div>
        `;
    return;
  }

  container.innerHTML = '<ul class="file-list"></ul>';
  const list = container.querySelector(".file-list");

  files.forEach((file) => {
    const li = document.createElement("li");
    li.className = "file-item-wrapper";
    li.innerHTML = `
            <div class="file-item">
                <div class="file-info" onclick="loadFileChunks('${file.id}', '${escapeHtml(file.name)}')" style="cursor: pointer;">
                    <strong>${escapeHtml(file.name)}</strong>
                    <small>ID: ${file.id}</small>
                </div>
                <button class="danger" onclick="deleteFile('${file.id}')">Delete</button>
            </div>
            <div id="chunks-${file.id}" class="file-chunks-container" style="display: none;"></div>
        `;
    list.appendChild(li);
  });
}

// Load and display chunks for a specific file
async function loadFileChunks(fileId, fileName, append = false) {
  const chunksContainer = document.getElementById(`chunks-${fileId}`);
  const errorDiv = document.getElementById("files-error");

  if (!chunksContainer) return;

  // Check if chunks are already loaded
  const hasContent = chunksContainer.children.length > 0;

  // If clicking the same file and not appending, toggle visibility
  if (currentDisplayedFileId === fileId && !append) {
    chunksContainer.style.display = "none";
    currentDisplayedFileId = null;
    return;
  }

  // Hide all other file chunks
  if (!append) {
    document.querySelectorAll(".file-chunks-container").forEach((container) => {
      container.style.display = "none";
    });
  }

  // If already loaded and not appending, just show it
  if (hasContent && !append) {
    chunksContainer.style.display = "block";
    currentDisplayedFileId = fileId;
    return;
  }

  // Calculate offset for pagination
  const from = append
    ? chunksContainer.querySelectorAll(".chunk-card").length
    : 0;
  const size = 10;

  // Otherwise, fetch from server
  if (!append) {
    chunksContainer.style.display = "block";
    chunksContainer.innerHTML =
      'Loading chunks... <span class="loading"></span>';
    errorDiv.innerHTML = "";
    currentDisplayedFileId = fileId;
  } else {
    // Show loading indicator for "Load More"
    const loadMoreBtn = chunksContainer.querySelector(".load-more-btn");
    if (loadMoreBtn) {
      loadMoreBtn.innerHTML = 'Loading... <span class="loading"></span>';
      loadMoreBtn.disabled = true;
    }
  }

  try {
    const response = await fetch(
      `/api/files/${fileId}/chunks?from=${from}&size=${size}`,
    );
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to load chunks");
    }

    if (!data.chunks || data.chunks.length === 0) {
      if (!append) {
        chunksContainer.innerHTML = `
          <div class="chunks-section">
            <h3>Chunks for: ${fileName}</h3>
            <p>No chunks found for this file.</p>
          </div>
        `;
      }
      return;
    }

    if (append) {
      // Append new chunks to existing container
      const chunksDiv = chunksContainer.querySelector(".chunks-container");
      const loadMoreBtn = chunksContainer.querySelector(".load-more-btn");

      data.chunks.forEach((chunk, index) => {
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = createChunkCardHTML(chunk, from + index, fileName);
        chunksDiv.insertBefore(tempDiv.firstElementChild, loadMoreBtn);
      });

      // Update or remove "Load More" button
      const loadedCount =
        chunksContainer.querySelectorAll(".chunk-card").length;
      if (loadedCount >= data.total) {
        loadMoreBtn.remove();
      } else {
        loadMoreBtn.innerHTML = `Load More (${loadedCount} of ${data.total})`;
        loadMoreBtn.disabled = false;
      }

      // Update total count
      const countP = chunksContainer.querySelector(".chunk-count");
      if (countP) {
        countP.textContent = `Showing ${loadedCount} of ${data.total} chunks`;
      }
    } else {
      // Initial load
      const hasMore = data.count < data.total;
      chunksContainer.innerHTML = `
        <div class="chunks-section">
          <h3>Chunks for: ${fileName}</h3>
          <p class="chunk-count">Showing ${data.count} of ${data.total} chunks</p>
          <div class="chunks-container">
            ${data.chunks.map((chunk, index) => createChunkCardHTML(chunk, index, fileName)).join("")}
            ${hasMore ? `<button class="load-more-btn" onclick="loadFileChunks('${fileId}', '${escapeHtml(fileName)}', true)">Load More (${data.count} of ${data.total})</button>` : ""}
          </div>
        </div>
      `;
    }
  } catch (error) {
    showError(errorDiv, error.message);
    if (!append) {
      chunksContainer.innerHTML = "";
      chunksContainer.style.display = "none";
      currentDisplayedFileId = null;
    }
  }
}

// Delete File
async function deleteFile(fileId) {
  if (!confirm("Are you sure you want to delete this file?")) {
    return;
  }

  const errorDiv = document.getElementById("files-error");
  errorDiv.innerHTML = "";

  // Find and immediately remove the file item from DOM for instant feedback
  const fileItem = document
    .querySelector(`[onclick*="loadFileChunks('${fileId}'"]`)
    ?.closest(".file-item-wrapper");
  if (fileItem) {
    fileItem.style.opacity = "0.5";
    fileItem.style.pointerEvents = "none";
  }

  try {
    const response = await fetch(`/api/files/${fileId}`, {
      method: "DELETE",
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to delete file");
    }

    // Remove the file item from DOM immediately
    if (fileItem) {
      fileItem.remove();
    }

    // Also refresh the list to ensure consistency
    await loadFiles();
  } catch (error) {
    // Restore the file item if deletion failed
    if (fileItem) {
      fileItem.style.opacity = "1";
      fileItem.style.pointerEvents = "auto";
    }
    showError(errorDiv, error.message);
  }
}

// Send Chat Message
async function sendMessage() {
  const input = document.getElementById("chat-input");
  const messagesDiv = document.getElementById("chat-messages");
  const errorDiv = document.getElementById("chat-error");
  const btnText = document.getElementById("send-btn-text");
  const message = input.value.trim();

  if (!message) return;

  // Clear empty state
  const emptyState = messagesDiv.querySelector(".empty-state");
  if (emptyState) {
    emptyState.remove();
  }

  // Add user message
  addMessage("user", message);
  chatHistory.push({ role: "user", content: message });
  input.value = "";
  errorDiv.innerHTML = "";

  btnText.innerHTML = 'Sending... <span class="loading"></span>';
  input.disabled = true;

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: message,
        history: chatHistory.slice(0, -1), // Don't include the message we just added
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to get response");
    }

    // Add bot message with context
    addMessage("bot", data.answer, data.chunks);
    chatHistory.push({ role: "assistant", content: data.answer });

    // Scroll to bottom
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  } catch (error) {
    showError(errorDiv, error.message);
  } finally {
    btnText.textContent = "Send";
    input.disabled = false;
    input.focus();
  }
}

// Add Message to Chat
function addMessage(role, content, context = null) {
  const messagesDiv = document.getElementById("chat-messages");
  const messageDiv = document.createElement("div");
  messageDiv.className = `message ${role}`;

  let html = `<div class="message-content">${escapeHtml(content)}</div>`;

  if (context && context.length > 0) {
    const contextId = `context-${contextCounter++}`;
    html += `
            <div class="context-section">
                <button class="context-toggle" onclick="toggleContext('${contextId}')">
                    📚 View Context (${context.length} chunks)
                </button>
                <div id="${contextId}" class="context-content">
                    ${context.map((chunk, i) => createChunkCardHTML(chunk, i)).join("")}
                </div>
            </div>
        `;
  }

  messageDiv.innerHTML = html;
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// Toggle Context Visibility
function toggleContext(contextId) {
  const contextDiv = document.getElementById(contextId);
  contextDiv.classList.toggle("show");
}

// Clear Chat
function clearChat() {
  if (
    chatHistory.length > 0 &&
    !confirm("Are you sure you want to clear the chat history?")
  ) {
    return;
  }

  chatHistory = [];
  const messagesDiv = document.getElementById("chat-messages");
  messagesDiv.innerHTML = `
        <div class="empty-state">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path>
            </svg>
            <p>Start a conversation by typing a message below</p>
        </div>
    `;
}

// Handle Enter Key in Chat
function handleChatKeyPress(event) {
  if (event.key === "Enter") {
    sendMessage();
  }
}

// Utility Functions
function showError(container, message) {
  container.innerHTML = `
        <div class="error-message">
            <strong>❌ Error:</strong> ${escapeHtml(message)}
        </div>
    `;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  // Load files on initial load if on file management tab
  if (document.getElementById("file-management").classList.contains("active")) {
    loadFiles();
  }
});

// Made with Bob
